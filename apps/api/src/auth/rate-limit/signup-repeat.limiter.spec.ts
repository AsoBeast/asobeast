import type { Redis } from 'ioredis';
import { FailFastRedis } from '../../redis/fail-fast-redis';
import { RedisUnavailableError } from '../../redis/redis.errors';
import { RequestThrottledError } from './rate-limit.errors';
import { SignupRepeatLimiter } from './signup-repeat.limiter';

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
