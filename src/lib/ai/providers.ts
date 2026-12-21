export type AIProviderId = 'gemini' | 'grok' | 'deepseek' | 'ollama';
export type ModelSelectionMode = 'auto' | AIProviderId;
export type TaskType = 'general' | 'coding' | 'reasoning' | 'research' | 'image' | 'private';

export interface ProviderConfig {
  id: AIProviderId;
  label: string;
  defaultModel: string;
  supportedTasks: TaskType[];
  supportsStreaming: boolean;
  supportsVision: boolean;
  timeoutMs: number;
}

export const PROVIDER_CONFIGS: Record<AIProviderId, ProviderConfig> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    supportedTasks: ['general', 'image', 'coding', 'reasoning', 'research'],
    supportsStreaming: true,
    supportsVision: true,
    timeoutMs: 30000,
  },
  grok: {
    id: 'grok',
    label: 'xAI Grok',
    defaultModel: process.env.XAI_MODEL?.trim() || 'grok-3-fast',
    supportedTasks: ['research', 'general', 'coding', 'reasoning'],
    supportsStreaming: true,
    supportsVision: false,
    timeoutMs: 30000,
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    defaultModel: process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat',
    supportedTasks: ['coding', 'reasoning', 'general'],
    supportsStreaming: true,
    supportsVision: false,
    timeoutMs: 35000,
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama (Local)',
    defaultModel: process.env.OLLAMA_MODEL?.trim() || 'llama3.2',
    supportedTasks: ['private', 'general', 'coding'],
    supportsStreaming: true,
    supportsVision: false,
    timeoutMs: 45000,
  },
};

/** Central routing policy mapping each task type to ordered provider preferences. */
export const ROUTING_POLICY: Record<TaskType, AIProviderId[]> = {
  general: ['gemini', 'grok', 'deepseek', 'ollama'],
  coding: ['deepseek', 'gemini', 'grok', 'ollama'],
  reasoning: ['deepseek', 'gemini', 'grok', 'ollama'],
  research: ['grok', 'gemini', 'deepseek', 'ollama'],
  image: ['gemini', 'grok', 'deepseek', 'ollama'],
  private: ['ollama', 'gemini', 'deepseek', 'grok'],
};

