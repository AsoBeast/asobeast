import { assertSignupSmtpConfiguration } from './signup-smtp-config';
import { validateEnv } from './env';

const MAIN = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_FROM: 'asobeast <alerts@example.com>',
};

const SIGNUP = {
  SIGNUP_SMTP_HOST: 'signup.example.com',
  SIGNUP_SMTP_FROM: 'asobeast <hello@example.com>',
};

const UNSET = {
  SMTP_HOST: undefined,
  SMTP_FROM: undefined,
  SIGNUP_SMTP_HOST: undefined,
  SIGNUP_SMTP_FROM: undefined,
};

const check = (over: Partial<Record<keyof typeof UNSET, string>>) => () =>
  assertSignupSmtpConfiguration({ ...UNSET, ...over });

describe('sign up mail account configuration', () => {
  it('accepts nothing set', () => {
    expect(check({})).not.toThrow();
    expect(check(MAIN)).not.toThrow();
  });

  it('accepts a host and a sender beside the main account', () => {
    expect(check({ ...MAIN, ...SIGNUP })).not.toThrow();
  });

  it.each([
    ['SIGNUP_SMTP_FROM', { ...MAIN, ...SIGNUP, SIGNUP_SMTP_FROM: undefined }],
    ['SIGNUP_SMTP_HOST', { ...MAIN, ...SIGNUP, SIGNUP_SMTP_HOST: undefined }],
    ['SMTP_HOST, SMTP_FROM', SIGNUP],
    ['SMTP_FROM', { ...MAIN, ...SIGNUP, SMTP_FROM: undefined }],
  ])('refuses to boot without %s', (missing, env) => {
    expect(check(env)).toThrow(
      `The sign up mail account is partly configured. Set ${missing} or remove every SIGNUP_SMTP_ variable.`,
    );
  });

  it('reads six empty settings as no sign up account', () => {
    const env = validateEnv({
      AUTH_SECRET: 'a'.repeat(32),
      SIGNUP_SMTP_HOST: '',
      SIGNUP_SMTP_PORT: '',
      SIGNUP_SMTP_SECURE: '',
      SIGNUP_SMTP_USER: '',
      SIGNUP_SMTP_PASSWORD: ' ',
      SIGNUP_SMTP_FROM: '',
    });

    expect(env).toMatchObject({
      SIGNUP_SMTP_PORT: 587,
      SIGNUP_SMTP_SECURE: false,
    });
    expect(env.SIGNUP_SMTP_HOST).toBeUndefined();
    expect(env.SIGNUP_SMTP_FROM).toBeUndefined();
    expect(env.SIGNUP_SMTP_USER).toBeUndefined();
    expect(env.SIGNUP_SMTP_PASSWORD).toBeUndefined();
  });
});
