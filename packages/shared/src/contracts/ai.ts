export interface AiStatus {
  configured: boolean;
  model: string | null;
}

export const AI_PROVIDERS = ['openai', 'compatible'] as const;

export type AiProvider = (typeof AI_PROVIDERS)[number];

export const AI_ANSWER_TIMEOUT_MS = 90_000;

export interface AiSettingsState {
  provider: AiProvider;
  apiKeySet: boolean;
  baseUrl: string | null;
  model: string | null;
  configured: boolean;
  lockedByEnv: boolean;
  encryptionAvailable: boolean;
  updatedAt: string | null;
}

export interface UpdateAiSettingsRequest {
  provider?: AiProvider;
  apiKey?: string | null;
  baseUrl?: string | null;
  model?: string | null;
}

export interface AiSettingsTestResult {
  ok: boolean;
  provider: AiProvider | null;
  model: string | null;
  error: string | null;
}
