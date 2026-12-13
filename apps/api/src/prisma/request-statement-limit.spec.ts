import { Prisma } from '@prisma/client';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { StatementTimeoutError } from './prisma.errors';
import {
  RequestStatementLimit,
  statementTimeoutSetting,
  stopLongStatement,
} from './request-statement-limit';

const LIMIT_MS = 20_000;
const DEFAULT_TRANSACTION_MS = 20_000;

const canceled = new Prisma.PrismaClientKnownRequestError(
  'Raw query failed. Code: `57014`. Message: `canceling statement due to statement timeout`',
  {
    code: 'P2010',
    clientVersion: '7.10.1',
    meta: { driverAdapterError: { cause: { originalCode: '57014' } } },
  },
);

const context = new WorkspaceContext();

function inRequest<T>(read: () => T): T {
  let seen: T | undefined;
  context.openRequestScope(() => {
    seen = read();
  });
  return seen as T;
}

function inRequestAsync<T>(work: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    context.openRequestScope(() => {
      work().then(resolve, reject);
    });
  });
}

const limitOf = (limitMs = LIMIT_MS) =>
  new RequestStatementLimit(context, limitMs, DEFAULT_TRANSACTION_MS);

describe('RequestStatementLimit.inScope', () => {
  it('sets no limit on work outside a request', async () => {
    const limit = limitOf();

    expect(limit.inScope()).toBeUndefined();
    await expect(
      context.run('ws_a', () => Promise.resolve(limit.inScope())),
    ).resolves.toBeUndefined();
  });

  it('gives the transaction room to roll back after the statement is stopped', () => {
    expect(inRequest(() => limitOf().inScope())).toEqual({
      statementMs: 20_000,
      transactionMs: 25_000,
    });
  });

  it('keeps the default transaction timeout above a short statement limit', () => {
    expect(inRequest(() => limitOf(2_000).inScope())).toEqual({
      statementMs: 2_000,
      transactionMs: DEFAULT_TRANSACTION_MS,
    });
  });

  it('keeps the longer timeout a request transaction asked for', () => {
    expect(inRequest(() => limitOf().inScope(65_000))).toEqual({
      statementMs: 65_000,
      transactionMs: 70_000,
    });
    expect(inRequest(() => limitOf(2_000).inScope(10_000))).toEqual({
      statementMs: 10_000,
      transactionMs: 15_000,
    });
  });

  it('never asks for a transaction timeout a timer cannot hold', () => {
    expect(inRequest(() => limitOf(2_147_483_647).inScope())).toEqual({
      statementMs: 2_147_483_647,
      transactionMs: 2_147_483_647,
    });
  });

  it('sets no limit when it is turned off', () => {
    expect(inRequest(() => limitOf(0).inScope(65_000))).toBeUndefined();
  });
});

describe('RequestStatementLimit.run', () => {
  it('passes the bound and a transaction timeout above it inside a request', async () => {
    const transaction = jest.fn(() => Promise.resolve('done'));

    await expect(
      inRequestAsync(() =>
        limitOf().run({ isolationLevel: 'Serializable' }, transaction),
      ),
    ).resolves.toBe('done');
    expect(transaction).toHaveBeenCalledWith(
      { statementMs: 20_000, transactionMs: 25_000 },
      { isolationLevel: 'Serializable', timeout: 25_000 },
    );
  });

  it('passes the caller options untouched outside a request', async () => {
    const transaction = jest.fn(() => Promise.resolve('done'));
    const options = { timeout: 5_000 };

    await limitOf().run(options, transaction);

    expect(transaction).toHaveBeenCalledWith(undefined, options);
  });

  it('names a statement stopped inside a request', async () => {
    await expect(
      inRequestAsync(() =>
        limitOf().run(undefined, () => Promise.reject(canceled)),
      ),
    ).rejects.toBeInstanceOf(StatementTimeoutError);
  });

  it('keeps a canceled statement outside a request as it is', async () => {
    await expect(
      limitOf().run(undefined, () => Promise.reject(canceled)),
    ).rejects.toBe(canceled);
  });
});

describe('statementTimeoutSetting', () => {
  it('adds nothing without a bound', () => {
    expect(statementTimeoutSetting(undefined).sql).toBe('');
  });

  it('sets the statement limit for the transaction alone', () => {
    const setting = statementTimeoutSetting({
      statementMs: 20_000,
      transactionMs: 25_000,
    });

    expect(setting.sql).toBe(", set_config('statement_timeout', ?, true)");
    expect(setting.values).toEqual(['20000']);
  });
});

describe('stopLongStatement', () => {
  const bound = { statementMs: 20_000, transactionMs: 25_000 };

  it('names a statement canceled at the limit', () => {
    let thrown: unknown;
    try {
      stopLongStatement(bound)(canceled);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(StatementTimeoutError);
    expect((thrown as StatementTimeoutError).cause).toBe(canceled);
    expect((thrown as StatementTimeoutError).message).toContain('20 seconds');
  });

  it('keeps any other failure as it is', () => {
    const unique = new Error('Unique constraint failed');

    expect(() => stopLongStatement(bound)(unique)).toThrow(unique);
  });
});
