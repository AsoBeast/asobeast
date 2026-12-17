export interface AiStatus {
  configured: boolean;
  model: string | null;
}

export const AI_PROVIDERS = ['openai', 'compatible'] as const;

export type AiProvider = (typeof AI_PROVIDERS)[number];

export const AI_ANSWER_TIMEOUT_MS = 90_000;
