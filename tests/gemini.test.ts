import { describe, expect, it } from 'vitest';
import {
  buildInteractionInput,
  buildModePrompt,
  mapGeminiError,
} from '../server/gemini';

describe('Gemini Service Helpers', () => {
  it('builds single-turn string prompt when history is empty', () => {
    const out = buildInteractionInput([], 'What is regression testing?', [], 'chat');
    expect(out).toBe('What is regression testing?');
  });

  it('includes document context block ahead of user prompt', () => {
    const out = buildInteractionInput(
      [],
      'List all risks',
      [{ fileName: 'qa_spec.txt', fileType: 'txt', extractedText: 'Risk 1: Latency spike.' }],
      'chat'
    );
    expect(typeof out).toBe('string');
    expect(out).toContain('qa_spec.txt');
    expect(out).toContain('Risk 1: Latency spike.');
    expect(out).toContain('List all risks');
  });

  it('replays multi-turn history using typed interaction steps', () => {
    const out = buildInteractionInput(
      [
        { role: 'user', content: 'My name is Priya.' },
        { role: 'assistant', content: 'Hello Priya!' },
      ],
      'What is my name?',
      [],
      'chat'
    );
    expect(Array.isArray(out)).toBe(true);
    if (Array.isArray(out)) {
      expect(out).toHaveLength(3);
      expect(out[0].type).toBe('user_input');
      expect(out[1].type).toBe('model_output');
      expect(out[2].type).toBe('user_input');
    }
  });

  it('formats document analysis modes cleanly', () => {
    expect(buildModePrompt('summarize', 'Go ahead')).toMatch(/executive summary/i);
    expect(buildModePrompt('key_points', 'Go ahead')).toMatch(/key points/i);
    expect(buildModePrompt('explain', 'Go ahead')).toMatch(/plain language/i);
  });

  it('maps Gemini upstream errors accurately without exposing secrets', () => {
    const missing = Object.assign(new Error('missing'), { code: 'GEMINI_KEY_MISSING' });
    expect(mapGeminiError(missing).status).toBe(503);

    const quota = Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 });
    expect(mapGeminiError(quota).status).toBe(429);

    const authErr = Object.assign(new Error('PERMISSION_DENIED'), { status: 403 });
    expect(mapGeminiError(authErr).status).toBe(403);

    const generic = new Error('network timeout');
    expect(mapGeminiError(generic).status).toBe(502);
  });
});
