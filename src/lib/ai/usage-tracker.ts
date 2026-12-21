import type { AIProviderId, TaskType } from './providers';

export interface UsageRecord {
  provider: AIProviderId;
  model: string;
  taskType: TaskType;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  fallbackUsed: boolean;
  timestamp: string;
}

const recentUsage: UsageRecord[] = [];
const MAX_RECORDS = 500;

export function recordUsage(entry: UsageRecord): UsageRecord {
  recentUsage.push(entry);
  if (recentUsage.length > MAX_RECORDS) {
    recentUsage.shift();
  }
  return entry;
}

export function getRecentUsage(): UsageRecord[] {
  return [...recentUsage];
}

