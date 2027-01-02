import { once } from 'node:events';
import { createServer, type Server } from 'node:net';
import { Logger } from '@nestjs/common';
import { ReplyError, type Redis } from 'ioredis';
import { RedisUnavailableError } from './redis.errors';
import { WRITE_PROBE_KEY } from './refused-write';
import {
  FAIL_FAST_COMMAND_TIMEOUT_MS,
  FAIL_FAST_MAX_RECONNECT_DELAY_MS,
  FAIL_FAST_RETRY_AFTER_SECONDS,
  FailFastRedis,
} from './fail-fast-redis';

const RedisReplyError = ReplyError as new (message: string) => Error;

const FAST_REFUSAL_MS = FAIL_FAST_COMMAND_TIMEOUT_MS / 2;
const HUNG_REFUSAL_MS = FAIL_FAST_COMMAND_TIMEOUT_MS * 3;

const OK_REPLY = '+OK\r\n';
const READY_REPLY = '$9\r\nloading:0\r\n';
const WRONGTYPE_REPLY =
  '-WRONGTYPE Operation against a key holding the wrong kind of value\r\n';

function commandsIn(chunk: string): string[] {
  return chunk.split(/(?=\*\d+\r\n\$)/).filter((part) => part.length > 0);
}

function fakeRedis(incrReply: string | null): Server {
  return createServer((socket) => {
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      for (const command of commandsIn(chunk.toString())) {
        if (/incr/i.test(command)) {
          if (incrReply) socket.write(incrReply);
          continue;
        }
        socket.write(/info/i.test(command) ? READY_REPLY : OK_REPLY);
      }
    });
  });
}

function listening(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });
}

function closed(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

async function unusedPort(): Promise<number> {
  const server = createServer();
  const port = await listening(server);
  await closed(server);
  return port;
}

async function elapsedMs(work: Promise<unknown>): Promise<number> {
  const started = Date.now();
  await work.catch(() => undefined);
  return Date.now() - started;
}

describe('FailFastRedis', () => {
  const opened: FailFastRedis[] = [];
  const served: Server[] = [];
  const open = (port: number): FailFastRedis => {
    const redis = FailFastRedis.connect({ host: '127.0.0.1', port });
    opened.push(redis);
    return redis;
  };
  const serve = (incrReply: string | null): Promise<number> => {
    const server = fakeRedis(incrReply);
    served.push(server);
    return listening(server);
  };

  afterEach(async () => {
    for (const redis of opened.splice(0)) redis.onApplicationShutdown();
    await Promise.all(served.splice(0).map(closed));
    jest.restoreAllMocks();
  });

  it('refuses at once while nothing listens, instead of waiting for redis', async () => {
    const redis = open(await unusedPort());
    const work = redis.run((client) => client.incr('key'));

    await expect(work).rejects.toBeInstanceOf(RedisUnavailableError);
    expect(
      await elapsedMs(redis.run((client) => client.incr('key'))),
    ).toBeLessThan(FAST_REFUSAL_MS);
  });

  it('carries the wait a caller should honour', async () => {
    const redis = open(await unusedPort());

    await expect(
      redis.run((client) => client.incr('key')),
    ).rejects.toMatchObject({
      retryAfterSeconds: FAIL_FAST_RETRY_AFTER_SECONDS,
    });
  });

  it('gives up on a redis that is ready and then stops answering', async () => {
    const redis = open(await serve(null));
    await once(redis.client, 'ready');

    const waited = await elapsedMs(redis.run((client) => client.incr('key')));

    expect(waited).toBeGreaterThanOrEqual(FAIL_FAST_COMMAND_TIMEOUT_MS - 50);
    expect(waited).toBeLessThan(HUNG_REFUSAL_MS);
  });

  it('answers the fallback when the caller chose to fail open', async () => {
    const redis = open(await unusedPort());

    await expect(
      redis.runOpen((client) => client.incr('key'), -1),
    ).resolves.toBe(-1);
  });

  it('passes on an error redis answered with instead of reporting an outage', async () => {
    const redis = open(await serve(WRONGTYPE_REPLY));
    await once(redis.client, 'ready');

    await expect(
      redis.run((client) => client.incr('key')),
    ).rejects.toBeInstanceOf(ReplyError);
    await expect(
      redis.runOpen((client) => client.incr('key'), -1),
    ).rejects.toBeInstanceOf(ReplyError);
  });

  it.each([
    "-OOM command not allowed when used memory > 'maxmemory'.\r\n",
    "-READONLY You can't write against a read only replica.\r\n",
    '-MISCONF Redis is configured to save RDB snapshots, but it is unable to persist to disk.\r\n',
  ])('is unavailable while redis refuses writes with %j', async (reply) => {
    const logged = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    const redis = open(await serve(reply));
    await once(redis.client, 'ready');

    await expect(
      redis.run((client) => client.incr('key')),
    ).rejects.toMatchObject({
      name: 'RedisUnavailableError',
      message: expect.stringContaining('Redis accepts no writes') as string,
      retryAfterSeconds: FAIL_FAST_RETRY_AFTER_SECONDS,
    });
    await expect(
      redis.runOpen((client) => client.incr('key'), -1),
    ).resolves.toBe(-1);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining(`with ${reply.slice(1).split(' ')[0]},`),
    );
  });

  it('asks redis to take a write, which a ping does not tell', async () => {
    const set = jest.fn().mockResolvedValue('OK');
    const redis = new FailFastRedis({ set } as unknown as Redis);

    await expect(redis.takesWrites()).resolves.toBeUndefined();
    expect(set).toHaveBeenCalledWith(WRITE_PROBE_KEY, '1', 'EX', 60);

    jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    set.mockRejectedValue(
      new RedisReplyError("OOM command not allowed when used memory > 'max'"),
    );
    await expect(redis.takesWrites()).rejects.toBeInstanceOf(
      RedisUnavailableError,
    );
  });

  it('warns once per interval however many commands fail', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const redis = open(await unusedPort());

    for (let attempt = 0; attempt < 5; attempt++) {
      await redis.runOpen((client) => client.incr('key'), 0);
    }

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    [1, 50],
    [10, 500],
    [40, FAIL_FAST_MAX_RECONNECT_DELAY_MS],
    [1_000, FAIL_FAST_MAX_RECONNECT_DELAY_MS],
  ])(
    'waits at most two seconds before reconnecting attempt %i',
    async (attempt, delayMs) => {
      const redis = open(await unusedPort());

      expect(redis.client.options.retryStrategy?.(attempt)).toBe(delayMs);
    },
  );

  it('closes its connection once the application has shut down', async () => {
    const redis = open(await unusedPort());

    const disconnect = jest.spyOn(redis.client, 'disconnect');

    redis.onApplicationShutdown();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
