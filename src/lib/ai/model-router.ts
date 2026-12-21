import { PROVIDER_CONFIGS, ROUTING_POLICY, type AIProviderId, type ModelSelectionMode, type TaskType } from './providers';
import { isProviderEnabled, verifyProviderCapabilities } from './provider-registry';
import { classifyTask } from './task-classifier';

export interface RouteDecision {
  provider: AIProviderId;
  model: string;
  taskType: TaskType;
  mode: ModelSelectionMode;
  reason: string;
}

export function resolveModelRoute(params: {
  message: string;
  requestedSelection?: ModelSelectionMode;
  hasImageAttachment?: boolean;
}): RouteDecision {
  const mode: ModelSelectionMode = params.requestedSelection || 'auto';
  const classification = classifyTask(params.message, {
    hasImageAttachment: params.hasImageAttachment,
  });

  if (mode !== 'auto') {
    const cap = verifyProviderCapabilities(mode, classification.taskType);
    if (!cap.ok) {
      const err = new Error(cap.reason || `Provider ${mode} is unavailable.`);
      (err as Error & { statusCode?: number; code?: string }).statusCode = 503;
      (err as Error & { statusCode?: number; code?: string }).code = 'PROVIDER_UNAVAILABLE';
      throw err;
    }
    return {
      provider: mode,
      model: PROVIDER_CONFIGS[mode].defaultModel,
      taskType: classification.taskType,
      mode,
      reason: `Manual selection: ${PROVIDER_CONFIGS[mode].label}`,
    };
  }

  const preferredOrder = ROUTING_POLICY[classification.taskType] || ROUTING_POLICY.general;
  for (const candidate of preferredOrder) {
    if (isProviderEnabled(candidate)) {
      return {
        provider: candidate,
        model: PROVIDER_CONFIGS[candidate].defaultModel,
        taskType: classification.taskType,
        mode: 'auto',
        reason: `Auto-routed (${classification.taskType}): ${classification.reason}`,
      };
    }
  }

  const err = new Error('No AI providers are configured. Set GEMINI_API_KEY, XAI_API_KEY, DEEPSEEK_API_KEY, or OLLAMA_BASE_URL.');
  (err as Error & { statusCode?: number; code?: string }).statusCode = 503;
  (err as Error & { statusCode?: number; code?: string }).code = 'NO_PROVIDERS_CONFIGURED';
  throw err;
}

