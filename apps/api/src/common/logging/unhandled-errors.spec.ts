import { type ArgumentsHost, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import type { RequestRateLimiter } from '../../auth/rate-limit/request-rate.limiter';
import type { Env } from '../../config/env';
import { reportQueueError } from '../../jobs/queue-error-reporter';
import type { InProcessGateway } from '../../mcp/in-process.gateway';
import { McpBridge } from '../../mcp/mcp.bridge';
import type { ErrorTracking } from '../../observability/error-tracking.service';
import { RedisOutageLog } from '../../redis/redis-outage-log';
import { AllExceptionsFilter } from '../all-exceptions.filter';
import { REDACTED } from './log-redaction';
import {
  LOGGED_AUTH_SECRET,
  useProductionLogger,
} from './logged-lines.fixture';

const API_TOKEN = `asob_${'b'.repeat(48)}`;

class RuleReadError extends Error {}

const { lines } = useProductionLogger();

function throwInRequest(exception: unknown): void {
  const response = {
    status: () => ({ json: () => undefined }),
    setHeader: () => undefined,
    vary: () => undefined,
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ method: 'POST', url: '/apps' }),
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter({
    capture: () => undefined,
  } as unknown as ErrorTracking).catch(exception, host);
}

function failQueue(error: Error): void {
  reportQueueError(
    error,
    new RedisOutageLog(),
    new Logger('QueueErrorReporter'),
  );
}

async function serveMcp(request: object): Promise<void> {
  const bridge = new McpBridge(
    {} as InProcessGateway,
    {} as RequestRateLimiter,
    {
      get: (key: string) =>
        key === 'AUTH_SECRET' ? LOGGED_AUTH_SECRET : undefined,
    } as unknown as ConfigService<Env, true>,
  );
  const response = {
    writeHead: () => response,
    write: () => true,
    end: () => response,
    on: () => response,
    destroyed: false,
  };
  await bridge.serve(request as Request, response, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/list',
    params: {},
  });
  await bridge.onModuleDestroy();
}

function failMcpTransport(error: Error): Promise<void> {
  return serveMcp({
    method: 'POST',
    url: '/mcp',
    get headers(): never {
      throw error;
    },
  });
}

function failMcpRequest(error: Error): Promise<void> {
  return serveMcp({
    method: 'POST',
    url: '/mcp',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    auth: {
      get scopes(): never {
        throw error;
      },
    },
  });
}

beforeEach(() => {
  lines.length = 0;
});

const SOURCES: [string, (error: Error) => void | Promise<void>, string][] = [
  ['a request', throwInRequest, 'Unhandled exception'],
  ['a queue', failQueue, 'a queue reported an error'],
  ['the mcp transport', failMcpTransport, 'the mcp transport failed'],
  ['an mcp request', failMcpRequest, 'the mcp endpoint refused a request'],
];

describe.each(SOURCES)('an unhandled error of %s', (_source, fail, message) => {
  it('logs its type, message, stack, code and causes', async () => {
    await fail(
      Object.assign(
        new RuleReadError('no rows', { cause: new Error('socket closed') }),
        { code: 'P2010' },
      ),
    );

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      msg: message,
      err: {
        type: 'RuleReadError',
        message: 'no rows: socket closed',
        code: 'P2010',
      },
    });
    expect(lines[0].err.stack).toContain('unhandled-errors.spec.ts');
    expect(lines[0].err.stack).toContain('caused by: Error: socket closed');
  });

  it('names an error without a message by its code', async () => {
    await fail(Object.assign(new Error(), { code: 'EPROTO' }));

    expect(lines[0].msg).toBe(message);
    expect(lines[0].err).toMatchObject({ message: 'EPROTO', code: 'EPROTO' });
  });

  it('keeps the query arguments prisma prints out of the line', async () => {
    await fail(
      new Prisma.PrismaClientValidationError(
        '\nInvalid `prisma.user.create()` invocation:\n\n{\n  data: {\n    author: "Jane Doe",\n    passwordHash: "HASH"\n  }\n}\n\nArgument `email` is missing.',
        { clientVersion: '7.10.1' },
      ),
    );

    expect(JSON.stringify(lines)).not.toMatch(/Jane Doe|HASH/);
    expect(lines[0].err.type).toBe('PrismaClientValidationError');
    expect(lines[0].err.message).toContain('Argument `email` is missing.');
  });

  it('keeps secrets and email addresses out of the line', async () => {
    await fail(
      new Error(`refused ${LOGGED_AUTH_SECRET} for jane@example.com`, {
        cause: new Error(`sent ${API_TOKEN} to redis://:hunter2@cache:6379`),
      }),
    );

    expect(JSON.stringify(lines)).not.toMatch(
      new RegExp(`${LOGGED_AUTH_SECRET}|${API_TOKEN}|jane@|hunter2`),
    );
    expect(lines[0].err.message).toBe(
      `refused ${REDACTED} for ${REDACTED}: sent ${REDACTED} to redis://${REDACTED}@cache:6379`,
    );
  });
});

describe('a thrown value that is not an error', () => {
  it.each([
    ['a text', 'pool drained at 100%s', 'pool drained at 100%s'],
    ['a number', 42, '42'],
    ['nothing', undefined, 'undefined'],
    ['null', null, 'null'],
    ['a symbol', Symbol('halt'), 'Symbol(halt)'],
    ['an object with a message', { message: 'halted', row: 'Jane' }, 'halted'],
    ['an object without a message', { row: 'Jane' }, '[object Object]'],
    ['an object without a prototype', Object.create(null), '[object Object]'],
  ])('names %s in the message', (_name, thrown: unknown, text) => {
    throwInRequest(thrown);

    expect(lines).toHaveLength(1);
    expect(lines[0].msg).toBe(`Unhandled exception: ${text}`);
  });

  it('names a stack thrown as text in the message, masked', () => {
    throwInRequest(
      'Error: no seat for jane@example.com\n    at seat (a.js:1:2)',
    );

    expect(lines).toHaveLength(1);
    expect(lines[0].msg).toBe(
      `Unhandled exception: Error: no seat for ${REDACTED}\n    at seat (a.js:1:2)`,
    );
    expect(lines[0]).not.toHaveProperty('err');
  });

  it.each([
    ['an email address', 'no seat for jane@example.com'],
    ['a secret', `refused ${LOGGED_AUTH_SECRET}`],
    ['query arguments', 'create({\n  author: "Jane Doe"\n})'],
    ['an email address in an object', { message: 'no jane@example.com' }],
  ])('masks %s', (_name, thrown) => {
    throwInRequest(thrown);

    expect(lines[0].msg).toContain(REDACTED);
    expect(lines[0].msg).not.toMatch(
      new RegExp(`jane@|Jane Doe|${LOGGED_AUTH_SECRET}`),
    );
  });
});
