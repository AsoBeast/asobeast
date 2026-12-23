import { Prisma } from '@prisma/client';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { StatementTimeoutError } from './prisma.errors';
import {
  StatementLimit,
  statementTimeoutSetting,
  stopLongStatement,
} from './statement-limit';

const LIMIT_MS = 20_000;
const BACKGROUND_LIMIT_MS = 300_000;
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

const limitOf = (requestMs = LIMIT_MS, backgroundMs = BACKGROUND_LIMIT_MS) =>
  new StatementLimit(context, {
    requestMs,
    backgroundMs,
    transactionMs: DEFAULT_TRANSACTION_MS,
  });

describe('StatementLimit.inScope', () => {
  it('bounds the statement alone outside a request, whatever the transaction asks for', async () => {
    const limit = limitOf();

    expect(limit.inScope()).toEqual({ statementMs: BACKGROUND_LIMIT_MS });
    await expect(
      context.run('ws_a', () => Promise.resolve(limit.inScope(65_000))),
    ).resolves.toEqual({ statementMs: BACKGROUND_LIMIT_MS });
  });

  it('turns the limit off outside a request without touching requests', () => {
    const limit = limitOf(LIMIT_MS, 0);

    expect(limit.inScope()).toBeUndefined();
    expect(inRequest(() => limit.inScope())).toBeDefined();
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

describe('StatementLimit.run', () => {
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
    await limitOf().run(undefined, transaction);

    const bound = { statementMs: BACKGROUND_LIMIT_MS };
    expect(transaction.mock.calls).toEqual([
      [bound, options],
      [bound, undefined],
    ]);
  });

  it('names a statement stopped at either limit', async () => {
    const stopped = () =>
      limitOf().run(undefined, () => Promise.reject(canceled));

    await expect(inRequestAsync(stopped)).rejects.toBeInstanceOf(
      StatementTimeoutError,
    );
    await expect(stopped()).rejects.toBeInstanceOf(StatementTimeoutError);
  });

  it('keeps a canceled statement no limit covers as it is', async () => {
    await expect(
      limitOf(LIMIT_MS, 0).run(undefined, () => Promise.reject(canceled)),
    ).rejects.toBe(canceled);
  });
});

describe('StatementLimit.runOne', () => {
  const timeoutsOf = async (limit: StatementLimit) => {
    const transaction = jest.fn(() => Promise.resolve('done'));
    await limit.runOne(transaction);
    await inRequestAsync(() => limit.runOne(transaction));
    return transaction.mock.calls;
  };

  it('lets one statement run to its own limit before the transaction ends', async () => {
    await expect(timeoutsOf(limitOf())).resolves.toEqual([
      [{ statementMs: 300_000 }, { timeout: 305_000 }],
      [{ statementMs: 20_000, transactionMs: 25_000 }, { timeout: 25_000 }],
    ]);
  });

  it('never ends the transaction first while the limit is off', async () => {
    await expect(timeoutsOf(limitOf(0, 0))).resolves.toEqual([
      [undefined, { timeout: 2_147_483_647 }],
      [undefined, { timeout: 2_147_483_647 }],
    ]);
  });

  it('names a statement stopped at the limit', async () => {
    await expect(
      limitOf().runOne(() => Promise.reject(canceled)),
    ).rejects.toBeInstanceOf(StatementTimeoutError);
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
