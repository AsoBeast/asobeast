import { Writable } from 'node:stream';
import { REQUEST_BODY_LIMIT_BYTES } from '@asobeast/shared';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Logger as NestPinoLogger, PinoLogger } from 'nestjs-pino';
import { pino, type Logger as RootLogger } from 'pino';
import { Prisma } from '@prisma/client';
import type { Env } from '../../config/env';
import { WorkspaceContext } from '../tenancy/workspace-context';
import { REDACTED } from './log-redaction';
import { loggerParams, pinoOptions } from './logger-options';

const AUTH_SECRET = '0123456789abcdef0123456789abcdef';

interface LoggedError {
  type: string;
  message: string;
  stack: string;
  code?: unknown;
}

type LoggedLine = Record<string, unknown> & { err: LoggedError };

class RuleReadError extends Error {}

describe('an error passed after the message', () => {
  let lines: LoggedLine[] = [];
  let root: RootLogger;
  let bridge: PinoLogger;
  let logger: Logger;

  beforeAll(() => {
    const values: Record<string, unknown> = {
      NODE_ENV: 'production',
      LOG_LEVEL: 'debug',
      AUTH_SECRET,
    };
    const config = {
      get: (key: string) => values[key],
    } as unknown as ConfigService<Env, true>;
    const workspace = new WorkspaceContext();
    root = pino(
      pinoOptions(config, workspace),
      new Writable({
        write(chunk, _encoding, callback) {
          lines.push(JSON.parse(String(chunk)) as LoggedLine);
          callback();
        },
      }),
    );
    const params = {
      pinoHttp: {
        ...(loggerParams(config, workspace).pinoHttp as object),
        logger: root,
      },
    };
    bridge = new PinoLogger(params);
    Logger.overrideLogger(new NestPinoLogger(bridge, params));
    logger = new Logger('AuditService');
  });

  beforeEach(() => {
    lines = [];
  });

  it.each(['error', 'warn', 'fatal'] as const)(
    'logs its type, message and stack at %s',
    (level) => {
      logger[level]('audit snapshot failed', new RuleReadError('no rows'));

      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({
        msg: 'audit snapshot failed',
        context: 'AuditService',
        err: { type: 'RuleReadError', message: 'no rows' },
      });
      expect(lines[0].err.stack).toContain('error-argument.spec.ts');
    },
  );

  it('logs the code and the causes', () => {
    const refused = Object.assign(new Error('connect refused'), {
      code: 'ECONNREFUSED',
    });
    logger.error(
      'daily run failed',
      new Error('no answer', { cause: refused }),
    );
    logger.error('daily run failed', refused);

    expect(lines[0].err.message).toBe('no answer: connect refused');
    expect(lines[0].err.stack).toContain('caused by: Error: connect refused');
    expect(lines[1].err.code).toBe('ECONNREFUSED');
  });

  it('keeps secrets redacted in the message, the stack and a cause', () => {
    logger.error(
      'sync failed',
      new Error(`refused ${AUTH_SECRET}`, {
        cause: new Error('sent asob_9f2c1a7b4e6d8c0a'),
      }),
    );

    const logged = JSON.stringify(lines[0]);
    expect(logged).not.toContain(AUTH_SECRET);
    expect(logged).not.toContain('asob_9f2c1a7b4e6d8c0a');
    expect(lines[0].err.message).toBe(`refused ${REDACTED}: sent ${REDACTED}`);
  });

  it('leaves out what a client library hangs on its error', () => {
    const failure = Object.assign(new Error('insert failed'), {
      code: 'P2010',
      meta: { detail: 'Key (author)=(Jane Doe) already exists.' },
      config: { data: 'a private review' },
      cause: Object.assign(new Error('duplicate row'), {
        detail: 'Failing row contains (Jane Doe).',
      }),
    });

    logger.error('sync failed', failure);

    expect(Object.keys(lines[0].err).sort()).toEqual([
      'code',
      'message',
      'name',
      'stack',
      'type',
    ]);
    expect(JSON.stringify(lines[0])).not.toMatch(/Jane Doe|private review/);
  });

  it('leaves out the query arguments prisma prints in its message', () => {
    const { PrismaClientValidationError } = Prisma;
    const rejected = new PrismaClientValidationError(
      '\nInvalid `prisma.user.create()` invocation:\n\n{\n  data: {\n    author: "Jane Doe",\n    passwordHash: "HASH\\n}\\n\\nx"\n  }\n}\n\nArgument `email` is missing.',
      { clientVersion: '7.10.1' },
    );

    logger.error('import failed', rejected);
    logger.error(
      'import failed',
      new Error(`workspace ws_1 failed: ${rejected.message}`, {
        cause: rejected,
      }),
    );

    expect(JSON.stringify(lines)).not.toMatch(/Jane Doe|HASH/);
    expect(lines[0].err.type).toBe('PrismaClientValidationError');
    expect(lines[0].err.message).toBe(
      `\nInvalid \`prisma.user.create()\` invocation:\n\n${REDACTED}\n\nArgument \`email\` is missing.`,
    );
    expect(lines[0].err.stack).toContain('error-argument.spec.ts');
  });

  it('names the code of a cause that has no message', () => {
    const refused = Object.assign(new AggregateError([], ''), {
      code: 'ECONNREFUSED',
    });

    logger.error('sync failed', new Error('fetch failed', { cause: refused }));

    expect(lines[0].err.message).toBe('fetch failed: ECONNREFUSED');
  });

  it('logs an error whose message is not text', () => {
    const odd = Object.assign(new Error(), { message: { reason: 'odd' } });

    logger.error('sync failed', odd);
    logger.error('sync failed', Object.assign(new Error(), { message: null }));

    expect(lines.map((line) => line.msg)).toEqual([
      'sync failed',
      'sync failed',
    ]);
    expect(lines.map((line) => line.err.type)).toEqual(['Error', 'Error']);
  });

  it.each([
    'jane%40example.com',
    '"jane doe"@example.com',
    '"jane\\" doe"@example.com',
    "jane.o'brien@example.com",
    "jane''doe@example.com",
    "jane'@example.com",
    "'jane@example.com",
    'jane.doe+aso@example.com',
    'JANE@mail.example.co.uk',
    'jane@пример.рф',
    'jane@example.xn--p1ai',
  ])('masks the address %s in the message and the stack', (address) => {
    logger.error(
      'invitation failed',
      new Error(`550 <${address}> unknown`, {
        cause: new Error(`rcpt to:${address}`),
      }),
    );

    expect(lines[0].err.stack).not.toContain(address);
    expect(lines[0].err.message).toBe(
      `550 <${REDACTED}> unknown: rcpt to:${REDACTED}`,
    );
  });

  it('keeps a package version in a stack readable', () => {
    const failure = new Error('boom');
    const frame =
      'at run (/app/node_modules/.pnpm/@nestjs+core@12.6.3_pg@8.16.3/index.js:1:2)';
    failure.stack = `Error: boom\n    ${frame}`;

    logger.error('job failed', failure);

    expect(lines[0].err.stack).toContain(frame);
  });

  it.each([
    'a.'.repeat(REQUEST_BODY_LIMIT_BYTES / 2),
    `${'a.'.repeat(REQUEST_BODY_LIMIT_BYTES / 4)}@${'a.'.repeat(REQUEST_BODY_LIMIT_BYTES / 4)}`,
    'a@'.repeat(REQUEST_BODY_LIMIT_BYTES / 2),
    'a@a.'.repeat(REQUEST_BODY_LIMIT_BYTES / 4),
    'a%40'.repeat(REQUEST_BODY_LIMIT_BYTES / 4),
    "a'".repeat(REQUEST_BODY_LIMIT_BYTES / 2),
    "a''".repeat(REQUEST_BODY_LIMIT_BYTES / 3),
    '"'.repeat(REQUEST_BODY_LIMIT_BYTES),
    '"\\'.repeat(REQUEST_BODY_LIMIT_BYTES / 2),
    '{\n'.repeat(REQUEST_BODY_LIMIT_BYTES / 2),
  ])('masks a body-sized run in linear time', (text) => {
    const started = performance.now();
    logger.error('job failed', new Error(text));

    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('logs the error inside the context of a request', () => {
    bridge.runInContext(
      () => logger.error('export failed', new RuleReadError('no rows')),
      { bindings: { requestId: 'req-1' } },
    );

    expect(lines[0]).toMatchObject({
      requestId: 'req-1',
      context: 'AuditService',
      msg: 'export failed',
      err: { type: 'RuleReadError', message: 'no rows' },
    });
  });

  it('never interpolates the error into a message that holds a percent sign', () => {
    logger.error('app 100%s failed', new Error('no rows'));

    expect(lines[0].msg).toBe('app 100%s failed');
    expect(lines[0].err.message).toBe('no rows');
  });

  it('keeps an error the line already carries', () => {
    logger.error(new RuleReadError('first'), new Error('second'));
    root.error({ err: new RuleReadError('first') }, 'failed', new Error('two'));

    expect(lines.map((line) => line.err.message)).toEqual(['first', 'first']);
    expect(lines.map((line) => line.err.type)).toEqual([
      'RuleReadError',
      'RuleReadError',
    ]);
  });

  it('keeps a stack passed as text', () => {
    const failure = new Error('no rows');

    logger.error('Unhandled exception', failure.stack);

    expect(lines[0].err.stack).toBe(failure.stack);
  });

  it('adds nothing to a line without an error', () => {
    logger.warn('daily run degraded');
    root.info({ skipped: 2 }, 'skipped %d', 2);

    expect(lines[0]).not.toHaveProperty('err');
    expect(lines[1]).toMatchObject({ msg: 'skipped 2', skipped: 2 });
    expect(lines[1]).not.toHaveProperty('err');
  });
});
