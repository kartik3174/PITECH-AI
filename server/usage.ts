import crypto from 'node:crypto';
import { getApps } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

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
  if (!getApps().length) return;
  try {
    const db = getFirestore();
    const requestId = crypto.randomUUID();
    await db.collection('usage_logs').doc(requestId).set({
      ...entry,
      requestId,
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error('[PITECH AI Usage Log Error]', err instanceof Error ? err.message : 'unknown');
  }
}
