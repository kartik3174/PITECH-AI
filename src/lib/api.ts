import { auth } from './firebase';
import type { ChatMode, UploadedDocument } from '@/src/types';

async function getBearerHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

export interface StreamChatParams {
  conversationId?: string;
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  documents: UploadedDocument[];
  model?: string;
  systemPrompt?: string;
  mode?: ChatMode;
  signal?: AbortSignal;
  onMeta?: (meta: { model: string; startedAt: number }) => void;
  onDelta: (text: string) => void;
}

export interface StreamChatDone {
  model: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  tokenCount: number;
}

export async function streamChatCompletion(params: StreamChatParams): Promise<StreamChatDone> {
  const authHeader = await getBearerHeader();
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
    },
    signal: params.signal,
    body: JSON.stringify({
      conversationId: params.conversationId,
      message: params.message,
      history: params.history,
      documents: params.documents.map((d) => ({
        fileId: d.fileId,
        fileName: d.fileName,
        fileType: d.fileType,
        extractedText: d.extractedText,
      })),
      model: params.model,
      systemPrompt: params.systemPrompt,
      mode: params.mode ?? 'chat',
    }),
  });

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const errBody = (await response.json()) as { error?: string };
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }

  if (!response.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let donePayload: StreamChatDone | null = null;

  const processBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLine += line.slice(5).trim();
      }
    }
    if (!dataLine) return;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(dataLine) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventName === 'meta' && params.onMeta) {
      params.onMeta({
        model: String(parsed.model ?? 'gemini-helium'),
        startedAt: Number(parsed.startedAt ?? Date.now()),
      });
    } else if (eventName === 'delta' && typeof parsed.text === 'string') {
      params.onDelta(parsed.text);
    } else if (eventName === 'error') {
      throw new Error(String(parsed.error ?? 'Gemini streaming error occurred.'));
    } else if (eventName === 'done') {
      donePayload = {
        model: String(parsed.model ?? 'gemini-helium'),
        latencyMs: Number(parsed.latencyMs ?? 0),
        promptTokens: Number(parsed.promptTokens ?? 0),
        completionTokens: Number(parsed.completionTokens ?? 0),
        tokenCount: Number(parsed.tokenCount ?? 0),
      };
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      if (part.trim()) {
        processBlock(part);
      }
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }

  return (
    donePayload ?? {
      model: params.model ?? 'gemini-helium',
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      tokenCount: 0,
    }
  );
}

export async function generateConversationTitle(
  message: string,
  model?: string
): Promise<string | null> {
  try {
    const authHeader = await getBearerHeader();
    const res = await fetch('/api/title', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeader,
      },
      body: JSON.stringify({ message, model }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string };
    return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
  } catch {
    return null;
  }
}

export async function uploadAndParseDocument(file: File): Promise<UploadedDocument> {
  const authHeader = await getBearerHeader();
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch('/api/documents', {
    method: 'POST',
    headers: {
      ...authHeader,
    },
    body: formData,
  });

  const data = (await res.json().catch(() => ({}))) as Partial<UploadedDocument> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Document upload failed (${res.status}).`);
  }

  return data as UploadedDocument;
}
