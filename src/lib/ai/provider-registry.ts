import { PROVIDER_CONFIGS, type AIProviderId, type ProviderConfig, type TaskType } from './providers';

export function isProviderEnabled(provider: AIProviderId): boolean {
  switch (provider) {
    case 'gemini':
      return Boolean(process.env.GEMINI_API_KEY?.trim());
    case 'grok':
      return Boolean(process.env.XAI_API_KEY?.trim());
    case 'deepseek':
      return Boolean(process.env.DEEPSEEK_API_KEY?.trim());
    case 'ollama':
      return Boolean(process.env.OLLAMA_BASE_URL?.trim() || process.env.OLLAMA_ENABLED === 'true');
  }
}

export function getEnabledProviders(): ProviderConfig[] {
  return (Object.keys(PROVIDER_CONFIGS) as AIProviderId[])
    .filter((id) => isProviderEnabled(id))
    .map((id) => PROVIDER_CONFIGS[id]);
}

export function verifyProviderCapabilities(
  provider: AIProviderId,
  taskType: TaskType
): { ok: boolean; reason?: string } {
  const config = PROVIDER_CONFIGS[provider];
  if (!isProviderEnabled(provider)) {
    return { ok: false, reason: `${config.label} is not configured (missing server credentials).` };
  }
  if (taskType === 'image' && !config.supportsVision) {
    return { ok: false, reason: `${config.label} does not support image understanding.` };
  }
  return { ok: true };
}

