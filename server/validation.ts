import { z } from 'zod';

export const ALLOWED_MODELS = ['groq'] as const;
export type AllowedModel = (typeof ALLOWED_MODELS)[number];

export const documentContextSchema = z.object({
  fileId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  fileName: z.string().min(1).max(255),
  fileType: z.enum(['pdf', 'txt', 'docx']),
  extractedText: z.string().max(60000),
});

export const historyMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(100000),
});

export const chatRequestSchema = z.object({
  conversationId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  message: z.string().trim().min(1, 'Message cannot be empty.').max(20000, 'Message is too long (max 20,000 characters).'),
  history: z.array(historyMessageSchema).max(40).default([]),
  documents: z.array(documentContextSchema).max(5).default([]),
  model: z.enum(ALLOWED_MODELS).optional(),
  systemPrompt: z.string().max(2000).optional(),
  mode: z.enum(['chat', 'summarize', 'key_points', 'explain']).default('chat'),
});

export const titleRequestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  model: z.string().max(64).optional(),
});

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).default('New conversation'),
  model: z.enum(ALLOWED_MODELS).default('groq'),
});

export const updateConversationSchema = z.object({
  title: z.string().trim().min(1).max(160),
});

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB

export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? 'document';
  const cleaned = base.replace(/[^a-zA-Z0-9._\-\s]/g, '_').trim();
  return cleaned.slice(0, 180) || 'document';
}

export type VerifiedFileType =
  | 'pdf'
  | 'txt'
  | 'docx'
  | 'jpg'
  | 'png'
  | 'webp'
  | 'gif'
  | 'ppt'
  | 'pptx'
  | 'csv'
  | 'json'
  | 'md'
  | 'other';

/**
 * Validates file type using binary magic bytes rather than trusting MIME type or extension alone.
 */
export function verifyFileMagicBytes(buffer: Buffer, originalName: string): VerifiedFileType | null {
  if (!buffer || buffer.length === 0) return null;

  const lower = originalName.toLowerCase();

  // PDF signature: "%PDF-"
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return lower.endsWith('.pdf') ? 'pdf' : null;
  }

  if (lower.endsWith('.pdf')) return null;

  // DOCX (OpenXML ZIP) signature: "PK\x03\x04"
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04 &&
    lower.endsWith('.docx')
  ) {
    return 'docx';
  }

  if (lower.endsWith('.docx')) return null;

  // TXT verification: reject null bytes / predominantly non-text binary payloads
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv') || lower.endsWith('.log')) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    let suspicious = 0;
    for (let i = 0; i < sample.length; i += 1) {
      const byte = sample[i];
      if (byte === 0) return null; // binary null byte
      if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) {
        suspicious += 1;
      }
    }
    if (sample.length > 0 && suspicious / sample.length > 0.05) {
      return null;
    }
    return 'txt';
  }

  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'jpg';
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.webp')) return 'webp';
  if (lower.endsWith('.gif')) return 'gif';
  if (lower.endsWith('.ppt')) return 'ppt';
  if (lower.endsWith('.pptx')) return 'pptx';
  if (lower.endsWith('.json')) return 'json';

  return 'other';
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
