import { Logger } from '@nestjs/common';
import { ReplyError, type Redis } from 'ioredis';
import { PLAN_LIMITS, SELF_HOSTED_LIMITS } from '@asobeast/shared';
import { RateLimitExceededError } from './rate-limit.errors';
import { FailFastRedis } from '../../redis/fail-fast-redis';
import {
  RequestRateLimiter,
  SLOT_WAIT_MS,
  type RateScope,
} from './request-rate.limiter';

const RedisReplyError = ReplyError as new (message: string) => Error;

const NOW = new Date('2026-08-14T10:30:30Z');
const INDIE_READS = PLAN_LIMITS.indie.apiRequestsPerMinute as number;
const INDIE_WRITES = PLAN_LIMITS.indie.apiWritesPerMinute as number;
const INDIE_DAY = PLAN_LIMITS.indie.apiRequestsPerDay as number;
const INDIE_PARALLEL = PLAN_LIMITS.indie.apiConcurrentRequests as number;
const CONCURRENCY_KEY = 'asobeast:concurrency:ws_acme';

const HERE = new AbortController().signal;

const metered: RateScope = {
  workspaceId: 'ws_acme',
  plan: 'indie',
  limits: PLAN_LIMITS.indie,
};

const personal: RateScope = {
  ...metered,
  personId: 'user_ada',
  limits: { ...PLAN_LIMITS.indie, apiRequestsPerDay: null },
};

const selfHosted: RateScope = {
  workspaceId: 'ws_default',
  plan: 'free',
  limits: SELF_HOSTED_LIMITS,
};

describe('RequestRateLimiter', () => {
  const incrby = jest.fn<Promise<number>, [string, number]>();
  const decr = jest.fn<Promise<number>, [string]>();
  const expire = jest.fn<Promise<number>, [string, number]>();
  const evaluate = jest.fn<Promise<unknown>, [string, number, ...unknown[]]>();
  const zrem = jest.fn<Promise<number>, [string, string]>();

  const limiter = new RequestRateLimiter(
    new FailFastRedis({
      incrby,
      decr,
      expire,
      eval: evaluate,
      zrem,
    } as unknown as Redis),
  );

  const keysOf = (label: string): string[] =>
    incrby.mock.calls.map(([key]) => key).filter((key) => key.includes(label));

  beforeEach(() => {
    incrby.mockReset().mockResolvedValue(1);
    decr.mockReset().mockResolvedValue(1);
    expire.mockReset().mockResolvedValue(1);
    evaluate.mockReset().mockResolvedValue(1);
    zrem.mockReset().mockResolvedValue(1);
  });

  it('never counts a self hosted instance', async () => {
    await expect(limiter.consume(selfHosted, 'read', NOW)).resolves.toEqual([]);
    await expect(limiter.acquire(selfHosted, HERE)).resolves.toBeNull();

    expect(incrby).not.toHaveBeenCalled();
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('counts the minute and the day in one pass', async () => {
    const usage = await limiter.consume(metered, 'read', NOW);

    expect(usage.map(({ rule }) => rule.window)).toEqual(['minute', 'day']);
    expect(expire).toHaveBeenCalledTimes(2);
  });

  it('opens each window on its first hit only', async () => {
    incrby.mockResolvedValue(2);

    await limiter.consume(metered, 'read', NOW);

    expect(expire).not.toHaveBeenCalled();
  });

  it('refuses a request past the per-minute allowance', async () => {
    incrby.mockResolvedValue(INDIE_READS + 1);

    const rejection = limiter.consume(metered, 'read', NOW);

    await expect(rejection).rejects.toBeInstanceOf(RateLimitExceededError);
    await expect(rejection).rejects.toMatchObject({
      detail: {
        window: 'minute',
        rateClass: 'read',
        plan: 'indie',
        limit: INDIE_READS,
        upgradeTo: 'ultimate',
        resetSeconds: 30,
      },
    });
  });

  it('gives the minute back when the day refuses', async () => {
    incrby.mockImplementation((key) =>
      Promise.resolve(key.includes(':day:') ? INDIE_DAY + 1 : 7),
    );

    await expect(limiter.consume(metered, 'read', NOW)).rejects.toMatchObject({
      detail: { window: 'day', limit: INDIE_DAY },
    });

    const [minuteKey] = keysOf(':read:minute:');
    expect(decr.mock.calls).toEqual([[minuteKey]]);
    expect(expire.mock.calls).toEqual([[minuteKey, 60]]);
  });

  it('keeps the unit of a request the minute refuses', async () => {
    incrby.mockResolvedValue(INDIE_READS + 1);

    await expect(limiter.consume(metered, 'read', NOW)).rejects.toMatchObject({
      detail: { window: 'minute' },
    });

    expect(decr).not.toHaveBeenCalled();
    expect(keysOf(':day:')).toHaveLength(0);
  });

  it.each([
    ['is out of reach', new Error('connection is closed')],
    [
      'answers with an error',
      new RedisReplyError('WRONGTYPE Operation against a key'),
    ],
  ])(
    'refuses by the day when Redis %s as the minute is given back',
    async (_case, failure) => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      incrby.mockImplementation((key) =>
        Promise.resolve(key.includes(':day:') ? INDIE_DAY + 1 : 7),
      );
      decr.mockRejectedValue(failure);

      await expect(limiter.consume(metered, 'read', NOW)).rejects.toMatchObject(
        { detail: { window: 'day' } },
      );
      warn.mockRestore();
    },
  );

  it('holds writes to the tighter budget the same reads pass', async () => {
    incrby.mockResolvedValue(INDIE_WRITES + 1);

    await expect(limiter.consume(metered, 'read', NOW)).resolves.toBeDefined();
    await expect(limiter.consume(metered, 'write', NOW)).rejects.toMatchObject({
      detail: { rateClass: 'write' },
    });
  });

  it('draws a store-touching request from the write budget', async () => {
    incrby.mockResolvedValue(INDIE_WRITES + 1);

    await expect(limiter.consume(metered, 'store', NOW)).rejects.toMatchObject({
      detail: { rateClass: 'store', limit: INDIE_WRITES },
    });
  });

  it('spends one daily allowance across every class', async () => {
    await limiter.consume(metered, 'read', NOW);
    await limiter.consume(metered, 'write', NOW);
    await limiter.consume(metered, 'store', NOW);

    expect(new Set(keysOf(':all:day:')).size).toBe(1);
    expect(keysOf(':all:day:')).toHaveLength(3);
  });

  it('spends one per-minute write budget on writes and store requests', async () => {
    await limiter.consume(metered, 'write', NOW);
    await limiter.consume(metered, 'store', NOW);

    expect(new Set(keysOf(':write:minute:')).size).toBe(1);
    expect(keysOf(':read:minute:')).toHaveLength(0);
  });

  it('leaves the read budget alone when a write is spent', async () => {
    await limiter.consume(metered, 'read', NOW);
    await limiter.consume(metered, 'write', NOW);

    expect(new Set(keysOf(':minute:')).size).toBe(2);
  });

  it('counts each workspace separately', async () => {
    await limiter.consume(metered, 'read', NOW);
    await limiter.consume({ ...metered, workspaceId: 'ws_other' }, 'read', NOW);

    expect(new Set(incrby.mock.calls.map(([key]) => key)).size).toBe(4);
  });

  it('counts a person apart from the workspace and from everyone else', async () => {
    await limiter.consume(metered, 'write', NOW);
    await limiter.consume(personal, 'write', NOW);
    await limiter.consume({ ...personal, personId: 'user_bob' }, 'write', NOW);

    expect(
      keysOf(':write:minute:').map((key) => key.replace(/:\d+$/, '')),
    ).toEqual([
      'asobeast:rate:ws_acme:write:minute',
      'asobeast:rate:person:user_ada:write:minute',
      'asobeast:rate:person:user_bob:write:minute',
    ]);
  });

  describe('parallel slots', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: NOW });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('admits a request while the workspace is under its parallel cap', async () => {
      const release = await limiter.acquire(metered, HERE);

      expect(evaluate).toHaveBeenCalledTimes(1);
      expect(evaluate).toHaveBeenCalledWith(
        expect.stringContaining('ZADD') as string,
        1,
        CONCURRENCY_KEY,
        NOW.getTime() - 60_000,
        INDIE_PARALLEL,
        NOW.getTime(),
        expect.any(String) as string,
        60_000,
      );
      await release?.();
      expect(zrem).toHaveBeenCalled();
    });

    it('takes and gives back a slot of the person', async () => {
      const release = await limiter.acquire(personal, HERE);
      await release?.();

      const key = 'asobeast:concurrency:person:user_ada';
      expect(evaluate.mock.calls[0][2]).toBe(key);
      expect(zrem).toHaveBeenCalledWith(key, expect.any(String));
    });

    it('waits for a slot to free up instead of refusing', async () => {
      evaluate.mockResolvedValueOnce(0).mockResolvedValueOnce(0);

      const release = limiter.acquire(metered, HERE);
      await jest.advanceTimersByTimeAsync(SLOT_WAIT_MS / 2);

      await expect(release).resolves.toEqual(expect.any(Function));
      expect(evaluate).toHaveBeenCalledTimes(3);
    });

    it('refuses a request no slot freed up for within the wait', async () => {
      evaluate.mockResolvedValue(0);

      const refusal = expect(
        limiter.acquire(metered, HERE),
      ).rejects.toMatchObject({
        detail: { window: 'concurrent', limit: INDIE_PARALLEL },
      });
      await jest.advanceTimersByTimeAsync(SLOT_WAIT_MS);
      await refusal;
    });

    it('still admits the request of a client that already left while a slot is free', async () => {
      await expect(
        limiter.acquire(metered, AbortSignal.abort()),
      ).resolves.toEqual(expect.any(Function));
    });

    it('stops asking for a slot once the client has left', async () => {
      evaluate.mockResolvedValue(0);
      const client = new AbortController();

      const refusal = expect(
        limiter.acquire(metered, client.signal),
      ).rejects.toBeInstanceOf(RateLimitExceededError);
      await jest.advanceTimersByTimeAsync(0);
      client.abort();
      await refusal;
      evaluate.mockClear();
      await jest.advanceTimersByTimeAsync(SLOT_WAIT_MS);

      expect(evaluate).not.toHaveBeenCalled();
    });

    it('admits a waiting request once redis stops answering', async () => {
      evaluate
        .mockResolvedValueOnce(0)
        .mockRejectedValueOnce(new Error('Command timed out'));

      const release = limiter.acquire(metered, HERE);
      await jest.advanceTimersByTimeAsync(SLOT_WAIT_MS / 2);

      await expect(release).resolves.toBeNull();
    });
  });

  it('renews the lease so a request outliving the window keeps its slot', async () => {
    jest.useFakeTimers();
    try {
      const release = await limiter.acquire(metered, HERE);
      evaluate.mockClear();

      jest.advanceTimersByTime(30_000);
      expect(evaluate).toHaveBeenCalledWith(
        expect.stringContaining('ZSCORE') as string,
        1,
        CONCURRENCY_KEY,
        expect.any(String) as string,
        expect.any(Number) as number,
        60_000,
      );

      await release?.();
      evaluate.mockClear();
      jest.advanceTimersByTime(60_000);
      expect(evaluate).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('caps mcp traffic on its own per-minute window', async () => {
    await limiter.consumeMcp(metered, 1, NOW);

    expect(incrby).toHaveBeenCalledWith(
      expect.stringContaining('mcp:minute'),
      1,
    );
  });

  it('charges a batch its whole cost in one step', async () => {
    incrby.mockResolvedValue(7);

    await limiter.consumeMcp(metered, 7, NOW);

    expect(incrby).toHaveBeenCalledTimes(1);
    expect(incrby).toHaveBeenCalledWith(
      expect.stringContaining('mcp:minute'),
      7,
    );
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('opens the mcp window only when a batch is its first charge', async () => {
    incrby.mockResolvedValue(9);

    await limiter.consumeMcp(metered, 7, NOW);

    expect(expire).not.toHaveBeenCalled();
  });

  it('refuses a batch the remaining allowance cannot cover', async () => {
    incrby.mockResolvedValue(70);

    await expect(limiter.consumeMcp(metered, 20, NOW)).rejects.toMatchObject({
      detail: { window: 'minute', limit: 60 },
    });
    expect(incrby).toHaveBeenCalledWith(expect.any(String), 20);
    expect(expire).not.toHaveBeenCalled();
  });

  it('refuses a batch larger than the whole allowance without charging it', async () => {
    await expect(limiter.consumeMcp(metered, 61, NOW)).rejects.toMatchObject({
      detail: { window: 'minute', limit: 60, upgradeTo: 'ultimate' },
      message: expect.stringContaining(
        'Split it into requests of at most 60 messages',
      ) as string,
    });
    expect(incrby).not.toHaveBeenCalled();
  });

  it('refuses an agent that loops past the mcp cap', async () => {
    incrby.mockResolvedValue(
      (PLAN_LIMITS.indie.mcpRequestsPerMinute as number) + 1,
    );

    await expect(limiter.consumeMcp(metered, 1, NOW)).rejects.toMatchObject({
      detail: { window: 'minute' },
      message: expect.stringContaining(
        'retrying before then will fail',
      ) as string,
    });
  });

  it('names the mcp budget rather than the read budget when it refuses', async () => {
    incrby.mockResolvedValue(
      (PLAN_LIMITS.indie.mcpRequestsPerMinute as number) + 1,
    );

    await expect(limiter.consumeMcp(metered, 1, NOW)).rejects.toMatchObject({
      message: expect.stringContaining(
        'the indie plan allows 60 MCP requests per minute',
      ) as string,
    });
  });

  it('never caps mcp on a self hosted instance', async () => {
    await expect(
      limiter.consumeMcp(selfHosted, 7, NOW),
    ).resolves.toBeUndefined();

    expect(incrby).not.toHaveBeenCalled();
  });
});

describe('RequestRateLimiter while redis refuses writes', () => {
  const refused = () =>
    jest.fn().mockRejectedValue(new RedisReplyError('OOM command not allowed'));
  const limiter = new RequestRateLimiter(
    new FailFastRedis({
      incrby: refused(),
      eval: refused(),
      zrem: refused(),
    } as unknown as Redis),
  );

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockReturnValue();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('serves a request without counting it', async () => {
    await expect(limiter.consume(metered, 'read', NOW)).resolves.toEqual([]);
    await expect(limiter.consumeMcp(metered, 1, NOW)).resolves.toBeUndefined();
  });

  it('admits a request without a parallel slot', async () => {
    await expect(limiter.acquire(metered, HERE)).resolves.toBeNull();
  });
});

describe('RequestRateLimiter while redis answers with an error', () => {
  const refusal = new RedisReplyError('WRONGTYPE Operation against a key');
  const evaluate = jest.fn();
  const limiter = new RequestRateLimiter(
    new FailFastRedis({
      eval: evaluate,
      zrem: jest.fn().mockRejectedValue(refusal),
    } as unknown as Redis),
  );
  let warn: jest.SpyInstance;

  beforeEach(() => {
    evaluate.mockReset().mockRejectedValue(refusal).mockResolvedValueOnce(1);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    warn.mockRestore();
  });

  it('reports a slot it could not give back instead of failing the process', async () => {
    const release = await limiter.acquire(metered, HERE);

    await expect(release?.()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.any(String), refusal);
  });

  it('reports a slot it could not renew instead of failing the process', async () => {
    const release = await limiter.acquire(metered, HERE);

    await jest.advanceTimersByTimeAsync(30_000);

    expect(warn).toHaveBeenCalledWith(expect.any(String), refusal);
    await release?.();
  });
});

describe('RequestRateLimiter while redis is unreachable', () => {
  const unreachable = new Error('Command timed out');
  const evaluate = jest.fn().mockRejectedValue(unreachable);
  const zrem = jest.fn().mockRejectedValue(unreachable);
  const limiter = new RequestRateLimiter(
    new FailFastRedis({
      incrby: jest.fn().mockRejectedValue(unreachable),
      expire: jest.fn(),
      eval: evaluate,
      zrem,
    } as unknown as Redis),
  );

  it('serves the request uncounted instead of waiting', async () => {
    await expect(limiter.consume(metered, 'read', NOW)).resolves.toEqual([]);
  });

  it('serves an mcp request uncounted', async () => {
    await expect(limiter.consumeMcp(metered, 1, NOW)).resolves.toBeUndefined();
  });

  it('admits the request without a parallel slot to give back', async () => {
    await expect(limiter.acquire(metered, HERE)).resolves.toBeNull();
  });

  it('takes back a slot redis may have granted after the client gave up', async () => {
    zrem.mockClear();

    await limiter.acquire(metered, HERE);

    expect(zrem).toHaveBeenCalledWith(CONCURRENCY_KEY, expect.any(String));
  });

  it('never rejects when a slot cannot be given back', async () => {
    evaluate.mockResolvedValueOnce(1);
    const release = await limiter.acquire(metered, HERE);

    await expect(release?.()).resolves.toBeUndefined();
    expect(zrem).toHaveBeenCalled();
  });
});
