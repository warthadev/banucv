// src/react/config/agentrouting.ts
export const isLocalAgentModel = (model: string): boolean => {
  const normalized = model.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === "ai-local") return true;
  return normalized.endsWith(".gguf");
};

export const shouldRetryWithNextAgentModel = (
  model: string,
  isRetryableFailure: boolean,
  modelIndex: number,
  modelCount: number,
): boolean => !isLocalAgentModel(model) && isRetryableFailure && modelIndex < modelCount - 1;

export const isRetryableAgentAvailabilityError = (error: unknown): boolean => {
  const message = typeof error === "string"
    ? error
    : error instanceof Error
      ? error.message
      : "";
  return /Provider rate limit \(429\)/i.test(message) ||
    /Agent runtime rate limit \(429\)/i.test(message) ||
    /Agent runtime temporarily unavailable \(503\)/i.test(message);
};

export const resolveAgentModelRoute = (
  model: string,
  cloudApiBase: string,
): { apiBase: string; model: string } => ({ apiBase: cloudApiBase, model });
