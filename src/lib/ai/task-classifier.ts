import type { TaskType } from './providers';

export interface ClassificationResult {
  taskType: TaskType;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

const IMAGE_PATTERN = /\b(image|photo|picture|screenshot|diagram|ocr|vision|jpg|jpeg|png|webp)\b/i;
const PRIVATE_PATTERN = /\b(private|offline|local only|confidential|sensitive|internal|no cloud|airgapped)\b/i;
const CODING_PATTERN = /\b(code|debug|bug|error|stack trace|typescript|javascript|python|java|c\+\+|rust|sql|react|next\.js|api|function|class|compile|refactor|regex|dockerfile|git)\b/i;
const REASONING_PATTERN = /\b(prove|proof|theorem|logic|puzzle|paradox|deduce|step by step|strategy|probability|math|equation|optimize|algorithmic|complexity)\b/i;
const RESEARCH_PATTERN = /\b(research|latest|news|trend|compare|comparison|market|survey|literature|cite|sources|state of the art|2025|2026)\b/i;

/**
 * Deterministic, zero-LLM-cost classifier for incoming user requests.
 */
export function classifyTask(
  message: string,
  options?: { hasImageAttachment?: boolean }
): ClassificationResult {
  const text = message.trim();

  if (options?.hasImageAttachment || IMAGE_PATTERN.test(text)) {
    return { taskType: 'image', confidence: 'high', reason: 'Image or visual understanding requested' };
  }

  if (PRIVATE_PATTERN.test(text)) {
    return { taskType: 'private', confidence: 'high', reason: 'Private or offline execution requested' };
  }

  if (CODING_PATTERN.test(text)) {
    return { taskType: 'coding', confidence: 'high', reason: 'Programming or debugging keywords detected' };
  }

  if (REASONING_PATTERN.test(text)) {
    return { taskType: 'reasoning', confidence: 'medium', reason: 'Multi-step reasoning or math keywords detected' };
  }

  if (RESEARCH_PATTERN.test(text)) {
    return { taskType: 'research', confidence: 'medium', reason: 'Research or comparison keywords detected' };
  }

  return { taskType: 'general', confidence: 'low', reason: 'Default general conversation' };
}

