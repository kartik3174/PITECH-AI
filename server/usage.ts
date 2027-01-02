import crypto from 'node:crypto';
import { getSupabaseAdminClient } from './supabase';

export interface ServerUsageRecord {
  uid: string;
  provider: 'groq';
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: 'success' | 'error' | 'cancelled';
  usageSource: 'provider' | 'estimated';
  errorCode?: string;
}

export async function recordServerUsage(entry: ServerUsageRecord): Promise<void> {
  try {
    const { error } = await getSupabaseAdminClient().from('usage_logs').insert({
      id: crypto.randomUUID(),
      uid: entry.uid,
      provider: entry.provider,
      model: entry.model,
      prompt_tokens: entry.promptTokens,
      completion_tokens: entry.completionTokens,
      token_count: entry.totalTokens,
      latency_ms: entry.latencyMs,
      status: entry.status,
      usage_source: entry.usageSource,
      error_code: entry.errorCode ?? null,
      timestamp: new Date().toISOString(),
    });
    if (error) throw error;
  } catch (error) {
    console.error('[PITECH AI Usage Log Error]', error instanceof Error ? error.message : 'unknown');
  }
}
