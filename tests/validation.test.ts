import { describe, expect, it } from 'vitest';
import {
  chatRequestSchema,
  estimateTokens,
  sanitizeFileName,
  verifyFileMagicBytes,
} from '../server/validation';
import {
  conversationTitleSchema,
  loginFormSchema,
  registerFormSchema,
  validateUploadFile,
} from '../src/lib/validation';
import {
  deriveFallbackTitle,
  formatBytes,
  isValidSafeUrl,
  truncateText,
} from '../src/lib/utils';
import { stripMarkdownForSpeech } from '../src/hooks/useVoice';

describe('Server Validation & File Security', () => {
  it('accepts valid chat request payload', () => {
    const res = chatRequestSchema.safeParse({
      conversationId: 'conv_abc123',
      message: 'Explain Zod validation',
      history: [{ role: 'user', content: 'Hi' }],
      documents: [],
      model: 'gemini-helium',
      mode: 'chat',
    });
    expect(res.success).toBe(true);
  });

  it('rejects empty message and invalid model', () => {
    expect(chatRequestSchema.safeParse({ message: '   ' }).success).toBe(false);
    expect(
      chatRequestSchema.safeParse({ message: 'Hello', model: 'deprecated-model' }).success
    ).toBe(false);
  });

  it('rejects invalid conversationId characters (path poisoning guard)', () => {
    expect(
      chatRequestSchema.safeParse({ message: 'Hi', conversationId: '../etc/passwd' }).success
    ).toBe(false);
  });

  it('sanitizes filenames against directory traversal and special characters', () => {
    expect(sanitizeFileName('../../secret/report?.pdf')).toBe('report_.pdf');
    expect(sanitizeFileName('notes/final\\qa report.txt')).toBe('qa report.txt');
  });

  it('verifies PDF magic bytes and rejects disguised binaries', () => {
    const realPdf = Buffer.from('%PDF-1.7\n1 0 obj', 'utf-8');
    expect(verifyFileMagicBytes(realPdf, 'report.pdf')).toBe('pdf');

    const fakePdf = Buffer.from('MZ\x90\x00not a pdf', 'binary');
    expect(verifyFileMagicBytes(fakePdf, 'malware.pdf')).toBeNull();
  });

  it('verifies DOCX zip header and rejects non-zip DOCX', () => {
    const realDocx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(verifyFileMagicBytes(realDocx, 'spec.docx')).toBe('docx');

    const fakeDocx = Buffer.from('plain text masquerading as docx', 'utf-8');
    expect(verifyFileMagicBytes(fakeDocx, 'spec.docx')).toBeNull();
  });

  it('accepts clean UTF-8 text and rejects binary null bytes', () => {
    expect(verifyFileMagicBytes(Buffer.from('Hello QA team', 'utf-8'), 'notes.txt')).toBe('txt');
    expect(verifyFileMagicBytes(Buffer.from([0x41, 0x00, 0x42]), 'evil.txt')).toBeNull();
  });

  it('estimates tokens deterministically', () => {
    expect(estimateTokens('12345678')).toBe(2);
    expect(estimateTokens('')).toBe(1);
  });
});

describe('Client Form Validation & Utilities', () => {
  it('validates login and registration schemas', () => {
    expect(loginFormSchema.safeParse({ email: 'bad', password: '123' }).success).toBe(false);
    expect(
      loginFormSchema.safeParse({ email: 'qa@pitech.dev', password: 'secret' }).success
    ).toBe(true);

    expect(
      registerFormSchema.safeParse({
        displayName: 'Alex QA',
        email: 'alex@pitech.dev',
        password: 'password123',
        confirmPassword: 'differentpassword',
      }).success
    ).toBe(false);

    expect(
      registerFormSchema.safeParse({
        displayName: 'Alex QA',
        email: 'alex@pitech.dev',
        password: 'password123',
        confirmPassword: 'password123',
      }).success
    ).toBe(true);
  });

  it('validates conversation titles', () => {
    expect(conversationTitleSchema.safeParse('').success).toBe(false);
    expect(conversationTitleSchema.safeParse('Regression Suite Plan').success).toBe(true);
    expect(conversationTitleSchema.safeParse('a'.repeat(161)).success).toBe(false);
  });

  it('validates upload files by extension and size', () => {
    const valid = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    expect(validateUploadFile(valid)).toBeNull();

    const empty = new File([], 'empty.txt', { type: 'text/plain' });
    expect(validateUploadFile(empty)).toMatch(/empty/i);

    const badExt = new File(['#!/bin/sh'], 'script.sh', { type: 'text/plain' });
    expect(validateUploadFile(badExt)).toMatch(/PDF, TXT, and DOCX/i);
  });

  it('blocks javascript: and data: URLs', () => {
    expect(isValidSafeUrl('https://pitechpedia.com')).toBe(true);
    expect(isValidSafeUrl('http://localhost:3000')).toBe(true);
    expect(isValidSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isValidSafeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
  });

  it('formats bytes, truncates text, derives titles, and strips markdown for TTS', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(truncateText('hello world testing string', 12)).toBe('hello world…');
    expect(deriveFallbackTitle('How to write Playwright tests for Firebase login')).toBe(
      'How to write Playwright tests for'
    );
    expect(stripMarkdownForSpeech('**Hello** `code` ```js\nconst x=1;\n```')).toContain(
      'code block omitted'
    );
  });
});
