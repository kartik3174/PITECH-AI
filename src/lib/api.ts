import { getSupabaseClient } from './supabase';
import type { ChatMode, UploadedDocument } from '@/src/types';

async function getBearerHeader(): Promise<Record<string, string>> {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in to continue.');
  return { Authorization: 'Bearer ' + token };
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const authHeaders = await getBearerHeader();
  for (const [name, value] of Object.entries(authHeaders)) headers.set(name, value);
  if (init.body && !headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, { ...init, headers });
  const payload = await response.json().catch(() => ({})) as { error?: string } & T;
  if (!response.ok) throw new Error(payload.error || 'Request failed (' + response.status + ').');
  return payload;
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
    headers: { 'Content-Type': 'application/json', ...authHeader },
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
    let message = 'Request failed (' + response.status + ').';
    try {
      const errBody = (await response.json()) as { error?: string };
      if (errBody?.error) message = errBody.error;
    } catch {
      // Ignore non-JSON error bodies.
    }
    throw new Error(message);
  }

  if (!response.body) throw new Error('Streaming response body is unavailable.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let donePayload: StreamChatDone | null = null;

  const processBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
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
        model: String(parsed.model ?? 'groq'),
        startedAt: Number(parsed.startedAt ?? Date.now()),
      });
    } else if (eventName === 'delta' && typeof parsed.text === 'string') {
      params.onDelta(parsed.text);
    } else if (eventName === 'error') {
      throw new Error(String(parsed.error ?? 'AI streaming error occurred.'));
    } else if (eventName === 'done') {
      donePayload = {
        model: String(parsed.model ?? 'groq'),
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
    for (const part of parts) if (part.trim()) processBlock(part);
  }
  if (buffer.trim()) processBlock(buffer);

  return donePayload ?? {
    model: params.model ?? 'groq',
    latencyMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    tokenCount: 0,
  };
}

export async function generateConversationTitle(message: string, model?: string): Promise<string | null> {
  try {
    const data = await apiRequest<{ title?: string }>('/api/title', {
      method: 'POST',
      body: JSON.stringify({ message, model }),
    });
    return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
  } catch {
    return null;
  }
}

export async function uploadAndParseDocument(file: File): Promise<UploadedDocument> {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest<UploadedDocument>('/api/documents', { method: 'POST', body: formData });
}
