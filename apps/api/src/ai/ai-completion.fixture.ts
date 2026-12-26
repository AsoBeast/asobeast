import type { AiCompletion, AiTokenUsage } from './openai.client';

export const aiCompletion = (
  output: unknown,
  usage: AiTokenUsage | null = null,
  model = 'gpt-5.6-luna',
): AiCompletion => ({ output, usage, model });
