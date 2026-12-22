import type { Redis } from 'ioredis';
import { FailFastRedis } from '../../redis/fail-fast-redis';
import { RedisUnavailableError } from '../../redis/redis.errors';
import { RequestThrottledError } from './rate-limit.errors';
import {
  CONFIRMATIONS_PER_ACCOUNT_PER_DAY,
  SignupRepeatLimiter,
} from './signup-repeat.limiter';

const NOW = new Date('2026-08-20T10:30:00Z');
const NEXT_HOUR = new Date('2026-08-20T11:00:00Z');
const VISITOR = 'ip:203.0.113.7';
const LIMIT = 10;

class CounterRedis {
  readonly counts = new Map<string, number>();
  readonly expiries = new Map<string, number>();

  incr = (key: string): Promise<number> => {
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return Promise.resolve(count);
  };

  expire = (key: string, seconds: number): Promise<number> => {
    this.expiries.set(key, seconds);
    return Promise.resolve(1);
  };

  get = (key: string): Promise<string | null> => {
    const count = this.counts.get(key);
    return Promise.resolve(count === undefined ? null : String(count));
  };

  eval = (_script: string, _keys: number, key: string): Promise<number> => {
    const count = this.counts.get(key);
    if (count === undefined) return Promise.resolve(0);
    this.counts.set(key, count - 1);
    return Promise.resolve(count - 1);
  };
}

const limiterOver = (client: unknown): SignupRepeatLimiter =>
  new SignupRepeatLimiter(new FailFastRedis(client as Redis));

describe('SignupRepeatLimiter counting sign ups', () => {
  let redis: CounterRedis;
  let limiter: SignupRepeatLimiter;

  const claim = (visitor = VISITOR, now = NOW) =>
    limiter.claimSignup(visitor, LIMIT, now);

  const spend = async (times: number): Promise<void> => {
    for (let spent = 0; spent < times; spent += 1) await claim();
  };

  beforeEach(() => {
    redis = new CounterRedis();
    limiter = limiterOver(redis);
  });

  it('refuses the eleventh sign up of one visitor in an hour', async () => {
    await spend(LIMIT);

    const refusal = claim();

    await expect(refusal).rejects.toBeInstanceOf(RequestThrottledError);
    await expect(refusal).rejects.toMatchObject({
      message: 'Too many sign ups from your network. Try again in 30 minutes.',
      retryAfterSeconds: 1_800,
    });
  });

  it('never lets one visitor spend the count of another', async () => {
    await spend(LIMIT);

    await expect(claim('ip:198.51.100.4')).resolves.toBeDefined();
  });

  it('leaves the count at the limit after a refusal', async () => {
    await spend(LIMIT);
    await claim().catch(() => undefined);
    await claim().catch(() => undefined);

    expect([...redis.counts.values()]).toEqual([LIMIT]);
  });

  it('forgets a sign up that was given back', async () => {
    for (let attempt = 0; attempt < LIMIT; attempt += 1) {
      const giveBack = await claim();
      await giveBack();
    }

    await expect(claim()).resolves.toBeDefined();
  });

  it('starts again in the next hour', async () => {
    await spend(LIMIT);

    await expect(claim(VISITOR, NEXT_HOUR)).resolves.toBeDefined();
  });

  it('gives back only in the hour the sign up was counted in', async () => {
    const giveBack = await claim();
    await claim(VISITOR, NEXT_HOUR);

    await giveBack();

    expect([...redis.counts.values()]).toEqual([0, 1]);
  });

  it('expires the count with the hour it opened', async () => {
    await spend(2);

    expect([...redis.expiries.values()]).toEqual([3_600]);
  });

  it('resolves a give back that cannot reach redis', async () => {
    const giveBack = await claim();
    redis.eval = () => Promise.reject(new Error('Command timed out'));

    await expect(giveBack()).resolves.toBeUndefined();
  });

  it('refuses a sign up it cannot count', async () => {
    redis.incr = () => Promise.reject(new Error('Command timed out'));

    await expect(claim()).rejects.toBeInstanceOf(RedisUnavailableError);
  });
});

describe('SignupRepeatLimiter counting confirmation links', () => {
  let redis: CounterRedis;
  let limiter: SignupRepeatLimiter;

  beforeEach(() => {
    redis = new CounterRedis();
    limiter = limiterOver(redis);
  });

  const deliver = async (times: number): Promise<void> => {
    for (let sent = 0; sent < times; sent += 1) {
      await limiter.recordConfirmation('usr_1', NOW);
    }
  };

  it('stops one account after five links, until the next day in utc', async () => {
    await deliver(CONFIRMATIONS_PER_ACCOUNT_PER_DAY);

    const refusal = limiter.assertConfirmationLeft('usr_1', NOW);

    await expect(refusal).rejects.toBeInstanceOf(RequestThrottledError);
    await expect(refusal).rejects.toMatchObject({
      message:
        'Too many confirmation emails were requested for this account. Use the newest one you received. Try again in 13 hours 30 minutes.',
      retryAfterSeconds: 48_600,
    });
    await expect(
      limiter.assertConfirmationLeft('usr_1', new Date('2026-08-21T00:00:00Z')),
    ).resolves.toBeUndefined();
  });

  it('lets the fifth link through', async () => {
    await deliver(CONFIRMATIONS_PER_ACCOUNT_PER_DAY - 1);

    await expect(
      limiter.assertConfirmationLeft('usr_1', NOW),
    ).resolves.toBeUndefined();
  });

  it('counts each account on its own', async () => {
    await deliver(CONFIRMATIONS_PER_ACCOUNT_PER_DAY);

    await expect(
      limiter.assertConfirmationLeft('usr_2', NOW),
    ).resolves.toBeUndefined();
  });

  it('expires the count with the day it opened', async () => {
    await deliver(2);

    expect([...redis.expiries.values()]).toEqual([86_400]);
  });

  it('never fails for an email that already left', async () => {
    redis.incr = () => Promise.reject(new Error('Command timed out'));

    await expect(
      limiter.recordConfirmation('usr_1', NOW),
    ).resolves.toBeUndefined();
  });
});
