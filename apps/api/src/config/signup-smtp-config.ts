import type { Env } from './env';

const REQUIRED_TOGETHER = [
  'SIGNUP_SMTP_HOST',
  'SIGNUP_SMTP_FROM',
  'SMTP_HOST',
  'SMTP_FROM',
] as const;

type SignupSmtpSettings = Pick<Env, (typeof REQUIRED_TOGETHER)[number]>;

export function assertSignupSmtpConfiguration(env: SignupSmtpSettings): void {
  if (!env.SIGNUP_SMTP_HOST && !env.SIGNUP_SMTP_FROM) return;
  const missing = REQUIRED_TOGETHER.filter((name) => !env[name]);
  if (missing.length === 0) return;
  throw new Error(
    `The sign up mail account is partly configured. Set ${missing.join(', ')} or remove every SIGNUP_SMTP_ variable.`,
  );
}
