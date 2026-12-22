import { ConfigService } from '@nestjs/config';
import type { EntryStep } from '@asobeast/shared';
import { Env } from '../config/env';
import { RedisUnavailableError } from '../redis/redis.errors';
import type { AccountUser } from './auth.types';
import type { EmailVerificationService } from './email-verification.service';
import type { EntrySteps } from './entry-steps';
import { RequestThrottledError } from './rate-limit/rate-limit.errors';
import type { SignupRepeatLimiter } from './rate-limit/signup-repeat.limiter';
import { SignupGate } from './signup-gate';
import type { SignupWatch } from './signup-watch';

const VISITOR = 'ip:203.0.113.7';

describe('SignupGate admitting a visitor', () => {
  const giveBack = jest.fn<Promise<void>, []>();
  const limitRefused = jest.fn<Promise<void>, []>();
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
      {} as EntrySteps,
      { claimSignup } as unknown as SignupRepeatLimiter,
      { limitRefused } as unknown as SignupWatch,
    );
  };

  beforeEach(() => {
    giveBack.mockReset().mockResolvedValue(undefined);
    limitRefused.mockReset().mockResolvedValue(undefined);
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

  it('tells the operator nothing about an outage', async () => {
    claimSignup.mockRejectedValue(new RedisUnavailableError(5));

    await expect(build().admit(VISITOR)).rejects.toBeInstanceOf(
      RedisUnavailableError,
    );
    expect(limitRefused).not.toHaveBeenCalled();
  });

  it('tells the operator about a refusal and passes it on', async () => {
    const refusal = new RequestThrottledError(60);
    claimSignup.mockRejectedValue(refusal);

    await expect(build().admit(VISITOR)).rejects.toBe(refusal);
    expect(limitRefused).toHaveBeenCalledTimes(1);
  });
});

describe('SignupGate resending a confirmation link', () => {
  const USER = { id: 'usr_1' } as AccountUser;
  const resend = jest.fn<Promise<void>, [AccountUser]>();
  const stepFor = jest.fn<EntryStep | undefined, [AccountUser]>();
  const assertConfirmationLeft = jest.fn<Promise<void>, [string]>();
  const recordConfirmation = jest.fn<Promise<void>, [string]>();

  const gate = new SignupGate(
    {} as ConfigService<Env, true>,
    { resend } as unknown as EmailVerificationService,
    { stepFor } as unknown as EntrySteps,
    {
      assertConfirmationLeft,
      recordConfirmation,
    } as unknown as SignupRepeatLimiter,
    {} as SignupWatch,
  );

  beforeEach(() => {
    resend.mockReset().mockResolvedValue(undefined);
    stepFor.mockReset().mockReturnValue('confirm-email');
    assertConfirmationLeft.mockReset().mockResolvedValue(undefined);
    recordConfirmation.mockReset().mockResolvedValue(undefined);
  });

  it('counts a link once it left', async () => {
    await gate.resendConfirmation(USER);

    expect(resend).toHaveBeenCalledWith(USER);
    expect(recordConfirmation.mock.calls).toEqual([['usr_1']]);
    expect(resend.mock.invocationCallOrder[0]).toBeLessThan(
      recordConfirmation.mock.invocationCallOrder[0],
    );
  });

  it('never counts a link the provider refused', async () => {
    resend.mockRejectedValue(new Error('450 the allowance is spent'));

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await expect(gate.resendConfirmation(USER)).rejects.toThrow('450');
    }

    expect(recordConfirmation).not.toHaveBeenCalled();
  });

  it('sends nothing once the account spent its links', async () => {
    const refusal = new RequestThrottledError(60);
    assertConfirmationLeft.mockRejectedValue(refusal);

    await expect(gate.resendConfirmation(USER)).rejects.toBe(refusal);
    expect(resend).not.toHaveBeenCalled();
  });

  it.each(['choose-plan', undefined] as const)(
    'never limits an account whose step is %s',
    async (step) => {
      stepFor.mockReturnValue(step);

      await gate.resendConfirmation(USER);

      expect(resend).toHaveBeenCalledTimes(1);
      expect(assertConfirmationLeft).not.toHaveBeenCalled();
      expect(recordConfirmation).not.toHaveBeenCalled();
    },
  );
});
