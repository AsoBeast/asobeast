import { Logger } from '@nestjs/common';
import { ReplyError, type Redis } from 'ioredis';
import type { ErrorTracking } from '../observability/error-tracking.service';
import { FailFastRedis } from '../redis/fail-fast-redis';
import {
  SignupLimitRefusedError,
  SignupMailFailedError,
  SignupWatch,
} from './signup-watch';

const RedisReplyError = ReplyError as new (message: string) => Error;

const NOW = new Date('2026-08-20T10:10:00Z');
const SAME_HOUR = new Date('2026-08-20T10:50:00Z');
const NEXT_HOUR = new Date('2026-08-20T11:10:00Z');

describe('SignupWatch', () => {
  const capture = jest.fn<void, [Error]>();
  const set = jest.fn<Promise<'OK' | null>, [string, ...unknown[]]>();
  const logged = jest.spyOn(Logger.prototype, 'error');

  const watch = new SignupWatch(
    new FailFastRedis({ set } as unknown as Redis),
    { capture } as unknown as ErrorTracking,
  );

  beforeEach(() => {
    const held = new Set<string>();
    capture.mockReset();
    logged.mockReset().mockImplementation(() => undefined);
    set.mockReset().mockImplementation((key) => {
      if (held.has(key)) return Promise.resolve(null);
      held.add(key);
      return Promise.resolve('OK');
    });
  });

  afterAll(() => logged.mockRestore());

  it.each([
    ['limitRefused', SignupLimitRefusedError],
    ['mailFailed', SignupMailFailedError],
  ] as const)(
    'reports %s once in an hour and again in the next',
    async (report, expected) => {
      await watch[report](NOW);
      await watch[report](SAME_HOUR);
      expect(capture).toHaveBeenCalledTimes(1);

      await watch[report](NEXT_HOUR);

      expect(capture).toHaveBeenCalledTimes(2);
      expect(capture.mock.calls[0][0]).toBeInstanceOf(expected);
      expect(logged.mock.calls).toEqual([
        [capture.mock.calls[0][0].message],
        [capture.mock.calls[1][0].message],
      ]);
      expect(set).toHaveBeenCalledWith(
        expect.stringMatching(/^asobeast:signup:/),
        '1',
        'EX',
        3_600,
        'NX',
      );
    },
  );

  it('keeps the two reports apart', async () => {
    await watch.limitRefused(NOW);
    await watch.mailFailed(NOW);

    expect(capture).toHaveBeenCalledTimes(2);
  });

  it('carries no address in either report', () => {
    for (const { message } of [
      new SignupLimitRefusedError(),
      new SignupMailFailedError(),
    ]) {
      expect(message).not.toMatch(/@|\d+\.\d+|::/);
    }
  });

  it.each([
    ['redis is unreachable', new Error('Command timed out')],
    ['redis answers an error', new RedisReplyError('OOM command not allowed')],
  ])('stays quiet when %s', async (_case, error) => {
    set.mockRejectedValue(error);

    await expect(watch.limitRefused(NOW)).resolves.toBeUndefined();
    await expect(watch.mailFailed(NOW)).resolves.toBeUndefined();
    expect(capture).not.toHaveBeenCalled();
  });

  it('never fails because error reporting did', async () => {
    capture.mockImplementation(() => {
      throw new Error('the reporter is broken');
    });

    await expect(watch.mailFailed(NOW)).resolves.toBeUndefined();
  });
});
