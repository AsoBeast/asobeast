import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FailFastRedis } from './fail-fast-redis';
import { QueueReachableGuard } from './queue-reachable.guard';
import { QUEUES_WORK_KEY, whenBodyHas } from './queues-work.decorator';
import { RedisUnavailableError } from './redis.errors';

function contextWith(
  metadata: Record<string, unknown>,
  body?: unknown,
): ExecutionContext {
  const handler = () => undefined;
  for (const [key, value] of Object.entries(metadata)) {
    Reflect.defineMetadata(key, value, handler);
  }
  return {
    getHandler: () => handler,
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => ({ body }) }),
  } as unknown as ExecutionContext;
}

function guardWith(takesWrites: jest.Mock): QueueReachableGuard {
  return new QueueReachableGuard(new Reflector(), {
    takesWrites,
  } as unknown as FailFastRedis);
}

describe('QueueReachableGuard', () => {
  it('lets a route that queues nothing through without asking redis', async () => {
    const takesWrites = jest.fn();

    await expect(
      guardWith(takesWrites).canActivate(contextWith({})),
    ).resolves.toBe(true);
    expect(takesWrites).not.toHaveBeenCalled();
  });

  it('asks redis before a route that queues work', async () => {
    const takesWrites = jest.fn().mockResolvedValue(undefined);

    await expect(
      guardWith(takesWrites).canActivate(
        contextWith({ [QUEUES_WORK_KEY]: () => true }),
      ),
    ).resolves.toBe(true);
    expect(takesWrites).toHaveBeenCalledTimes(1);
  });

  it('refuses a route that queues work while redis cannot be reached', async () => {
    const takesWrites = jest
      .fn()
      .mockRejectedValue(new RedisUnavailableError(5));

    await expect(
      guardWith(takesWrites).canActivate(
        contextWith({ [QUEUES_WORK_KEY]: () => true }),
      ),
    ).rejects.toBeInstanceOf(RedisUnavailableError);
  });

  it.each([
    [{ active: true, note: 'n' }, 1],
    [{ note: 'n' }, 0],
    [undefined, 0],
    ['text', 0],
  ])(
    'asks redis only for a request that queues work: %j',
    async (body, asked) => {
      const takesWrites = jest.fn().mockResolvedValue(undefined);
      const resumes = whenBodyHas('active', true);

      await guardWith(takesWrites).canActivate(
        contextWith({ [QUEUES_WORK_KEY]: resumes }, body),
      );

      expect(takesWrites).toHaveBeenCalledTimes(asked);
    },
  );
});
