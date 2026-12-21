import { PROVIDER_CONFIGS, ROUTING_POLICY, type AIProviderId, type TaskType } from './providers';
import { isProviderEnabled } from './provider-registry';

export interface FallbackCandidate {
  provider: AIProviderId;
  model: string;
}

/**
 * Returns ordered fallback candidates for a task, excluding the already-failed primary provider.
 */
export function getFallbackCandidates(
  primaryProvider: AIProviderId,
  taskType: TaskType,
  allowFallback: boolean
): FallbackCandidate[] {
  if (!allowFallback) return [];
  const order = ROUTING_POLICY[taskType] || ROUTING_POLICY.general;
  return order
    .filter((id) => id !== primaryProvider && isProviderEnabled(id))
    .map((id) => ({
      provider: id,
      model: PROVIDER_CONFIGS[id].defaultModel,
    }));
}

