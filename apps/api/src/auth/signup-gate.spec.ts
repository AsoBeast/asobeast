import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import type { EmailVerificationService } from './email-verification.service';
import { RequestThrottledError } from './rate-limit/rate-limit.errors';
import type { SignupRepeatLimiter } from './rate-limit/signup-repeat.limiter';
import { SignupGate } from './signup-gate';

const VISITOR = 'ip:203.0.113.7';

describe('SignupGate admitting a visitor', () => {
  const giveBack = jest.fn<Promise<void>, []>();
  const claimSignup = jest.fn<Promise<() => Promise<void>>, [string, number]>();

  const build = (over: Partial<Env> = {}, required = true): SignupGate => {
    const settings = {
      SIGNUPS_PER_VISITOR_PER_HOUR: 10,
      TRUST_PROXY: 1,
      ...over,
    };
    return new SignupGate(
      {
        get: (name: keyof typeof settings) => settings[name],
      } as unknown as ConfigService<Env, true>,
      { required } as unknown as EmailVerificationService,
      { claimSignup } as unknown as SignupRepeatLimiter,
    );
  };

  beforeEach(() => {
    giveBack.mockReset().mockResolvedValue(undefined);
    claimSignup.mockReset().mockResolvedValue(giveBack);
  });

  it('counts the visitor and hands back the way to undo it', async () => {
    await expect(build().admit(VISITOR)).resolves.toBe(giveBack);

    expect(claimSignup).toHaveBeenCalledWith(VISITOR, 10);
  });

  it.each([
    ['no confirmation email is sent', build({}, false), VISITOR],
    [
      'the limit is turned off',
      build({ SIGNUPS_PER_VISITOR_PER_HOUR: 0 }),
      VISITOR,
    ],
    ['no proxy is trusted', build({ TRUST_PROXY: 0 }), VISITOR],
    ['the visitor is not known', build(), null],
  ])('counts nobody when %s', async (_case, gate, visitor) => {
    const undo = await gate.admit(visitor);

    await expect(undo()).resolves.toBeUndefined();
    expect(claimSignup).not.toHaveBeenCalled();
  });

  it('passes a refusal on', async () => {
    const refusal = new RequestThrottledError(60);
    claimSignup.mockRejectedValue(refusal);

    await expect(build().admit(VISITOR)).rejects.toBe(refusal);
  });
});
