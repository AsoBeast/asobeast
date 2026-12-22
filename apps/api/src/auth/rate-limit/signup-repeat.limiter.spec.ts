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

  eval = (
    _script: string,
    _keys: number,
    key: string,
    ...claim: number[]
  ): Promise<number> =>
    Promise.resolve(
      claim.length === 0 ? this.refund(key) : this.claim(key, claim),
    );

  private claim(key: string, [limit, seconds]: number[]): number {
    const count = this.counts.get(key) ?? 0;
    if (count >= limit) return 0;
    this.counts.set(key, count + 1);
    this.expiries.set(key, seconds);
    return 1;
  }

  private refund(key: string): number {
    const count = this.counts.get(key);
    if (count !== undefined) this.counts.set(key, count - 1);
    return 0;
  }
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
    redis.eval = () => Promise.reject(new Error('Command timed out'));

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

  const claim = (userId = 'usr_1', now = NOW) =>
    limiter.claimConfirmation(userId, now);

  const spend = async (times: number): Promise<void> => {
    for (let spent = 0; spent < times; spent += 1) await claim();
  };

  it('stops one account after five links, until the next day in utc', async () => {
    await spend(CONFIRMATIONS_PER_ACCOUNT_PER_DAY);

    const refusal = claim();

    await expect(refusal).rejects.toBeInstanceOf(RequestThrottledError);
    await expect(refusal).rejects.toMatchObject({
      message:
        'Too many confirmation emails were requested for this account. Use the newest one you received. Try again in 13 hours 30 minutes.',
      retryAfterSeconds: 48_600,
    });
    await expect(
      claim('usr_1', new Date('2026-08-21T00:00:00Z')),
    ).resolves.toBeDefined();
  });

  it('counts each account on its own', async () => {
    await spend(CONFIRMATIONS_PER_ACCOUNT_PER_DAY);

    await expect(claim('usr_2')).resolves.toBeDefined();
  });

  it('forgets a link that was given back', async () => {
    await spend(CONFIRMATIONS_PER_ACCOUNT_PER_DAY - 1);
    const giveBack = await claim();

    await giveBack();

    await expect(claim()).resolves.toBeDefined();
    await expect(claim()).rejects.toBeInstanceOf(RequestThrottledError);
  });

  it('expires the count with the day it opened', async () => {
    await spend(2);

    expect([...redis.expiries.values()]).toEqual([86_400]);
  });
});
