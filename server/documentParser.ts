import mammoth from 'mammoth';
import type { VerifiedFileType } from './validation.ts';

export const MAX_EXTRACTED_CHARS = 55000;

export interface ParsedDocumentResult {
  text: string;
  pageCount?: number;
  truncated: boolean;
  characterCount: number;
}

export async function parseDocumentBuffer(
  buffer: Buffer,
  fileType: VerifiedFileType
): Promise<ParsedDocumentResult> {
  let rawText = '';
  let pageCount: number | undefined;

  if (fileType === 'pdf') {
    if (typeof (globalThis as Record<string, unknown>).DOMMatrix === 'undefined') {
      (globalThis as Record<string, unknown>).DOMMatrix = class DOMMatrix {};
    }
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const result = await parser.getText();
      rawText = result.text || '';
      pageCount = Array.isArray(result.pages) ? result.pages.length : undefined;
    } finally {
      await parser.destroy().catch(() => {});
    }
  } else if (fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || '';
  } else if (fileType === 'txt' || fileType === 'md' || fileType === 'csv' || fileType === 'json') {
    rawText = buffer.toString('utf-8');
  } else {
    rawText = `[Attached ${fileType.toUpperCase()} file (${buffer.length} bytes)]`;
  }

  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();

  if (!normalized) {
    throw new Error('No readable text content could be extracted from this file.');
  }

  const truncated = normalized.length > MAX_EXTRACTED_CHARS;
  const finalText = truncated ? normalized.slice(0, MAX_EXTRACTED_CHARS) : normalized;

  return {
    text: finalText,
    pageCount,
    truncated,
    characterCount: finalText.length,
  };
}
