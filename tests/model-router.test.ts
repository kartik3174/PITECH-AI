import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { classifyTask } from '../src/lib/ai/task-classifier';
import { resolveModelRoute } from '../src/lib/ai/model-router';
import { getFallbackCandidates } from '../src/lib/ai/fallback-manager';

describe('Intelligent Auto Model Router', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.XAI_API_KEY = 'test-xai-key';
    process.env.DEEPSEEK_API_KEY = 'test-deepseek-key';
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434/v1';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('routes general questions to Gemini', () => {
    const c = classifyTask('Hello, how are you today?');
    expect(c.taskType).toBe('general');
    const route = resolveModelRoute({ message: 'Hello, how are you today?', requestedSelection: 'auto' });
    expect(route.provider).toBe('gemini');
  });

  it('routes coding questions to DeepSeek', () => {
    const c = classifyTask('Debug this TypeScript function with a stack trace');
    expect(c.taskType).toBe('coding');
    const route = resolveModelRoute({ message: 'Debug this TypeScript function', requestedSelection: 'auto' });
    expect(route.provider).toBe('deepseek');
  });

  it('routes complex reasoning to DeepSeek', () => {
    const c = classifyTask('Prove this theorem step by step using probability');
    expect(c.taskType).toBe('reasoning');
    const route = resolveModelRoute({ message: 'Prove this theorem step by step', requestedSelection: 'auto' });
    expect(route.provider).toBe('deepseek');
  });

  it('routes research requests to Grok', () => {
    const c = classifyTask('Research the latest 2026 AI trends and compare sources');
    expect(c.taskType).toBe('research');
    const route = resolveModelRoute({ message: 'Research the latest 2026 AI trends', requestedSelection: 'auto' });
    expect(route.provider).toBe('grok');
  });

  it('routes image requests to Gemini', () => {
    const c = classifyTask('Analyze this screenshot', { hasImageAttachment: true });
    expect(c.taskType).toBe('image');
    const route = resolveModelRoute({
      message: 'Analyze this',
      requestedSelection: 'auto',
      hasImageAttachment: true,
    });
    expect(route.provider).toBe('gemini');
  });

  it('routes private/offline requests to Ollama', () => {
    const c = classifyTask('Run this confidential analysis offline only');
    expect(c.taskType).toBe('private');
    const route = resolveModelRoute({ message: 'Run this confidential analysis offline', requestedSelection: 'auto' });
    expect(route.provider).toBe('ollama');
  });

  it('respects manual provider selection', () => {
    const route = resolveModelRoute({ message: 'Debug this Python code', requestedSelection: 'grok' });
    expect(route.provider).toBe('grok');
    expect(route.mode).toBe('grok');
  });

  it('throws when manually selected provider is unavailable', () => {
    delete process.env.DEEPSEEK_API_KEY;
    expect(() =>
      resolveModelRoute({ message: 'Hello', requestedSelection: 'deepseek' })
    ).toThrow(/not configured/i);
  });

  it('returns ordered fallback candidates when auto-routing', () => {
    const fallbacks = getFallbackCandidates('deepseek', 'coding', true);
    expect(fallbacks.map((f) => f.provider)).toEqual(['gemini', 'grok', 'ollama']);
    expect(getFallbackCandidates('deepseek', 'coding', false)).toEqual([]);
  });
});

