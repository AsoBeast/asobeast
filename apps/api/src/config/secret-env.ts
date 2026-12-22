import type { Env } from './env';

export const SECRET_ENV_KEYS = [
  'AUTH_SECRET',
  'OPENAI_API_KEY',
  'SMTP_PASSWORD',
  'SIGNUP_SMTP_PASSWORD',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'PROXY_API_KEY',
  'PROXY_PASSWORD',
  'PROXY_RESIDENTIAL_PASSWORD',
  'APPLE_ADS_CLIENT_ID',
  'APPLE_ADS_KEY_ID',
  'STORE_CONNECT_ENCRYPTION_KEY',
  'STORE_CONNECT_ENCRYPTION_KEY_PREVIOUS',
  'GOOGLE_PLAY_OAUTH_CLIENT_SECRET',
] as const satisfies readonly (keyof Env)[];

export type SecretEnvKey = (typeof SECRET_ENV_KEYS)[number];

export function secretLiteralsFrom(
  read: (key: SecretEnvKey) => unknown,
): string[] {
  return SECRET_ENV_KEYS.map(read).filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
}
