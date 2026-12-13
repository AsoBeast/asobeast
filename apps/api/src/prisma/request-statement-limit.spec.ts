import { Prisma } from '@prisma/client';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { StatementTimeoutError } from './prisma.errors';
import {
  RequestStatementLimit,
  statementTimeoutSetting,
  stopLongStatement,
} from './request-statement-limit';

const canceled = new Prisma.PrismaClientKnownRequestError(
  'Raw query failed. Code: `57014`. Message: `canceling statement due to statement timeout`',
  {
    code: 'P2010',
    clientVersion: '7.10.1',
    meta: { driverAdapterError: { cause: { originalCode: '57014' } } },
  },
);

function inRequest<T>(context: WorkspaceContext, read: () => T): T {
  let seen: T | undefined;
  context.openRequestScope(() => {
    seen = read();
  });
  return seen as T;
}

describe('RequestStatementLimit', () => {
  const context = new WorkspaceContext();

  it('sets no limit on work outside a request', async () => {
    const limit = new RequestStatementLimit(context, 20_000);

    expect(limit.inScope()).toBeUndefined();
    await expect(
      context.run('ws_a', () => Promise.resolve(limit.inScope())),
    ).resolves.toBeUndefined();
  });

  it('limits a statement inside a request', () => {
    const limit = new RequestStatementLimit(context, 20_000);

    expect(inRequest(context, () => limit.inScope())).toBe(20_000);
  });

  it('keeps the longer timeout a request transaction asked for', () => {
    const limit = new RequestStatementLimit(context, 20_000);

    expect(inRequest(context, () => limit.inScope(65_000))).toBe(65_000);
    expect(inRequest(context, () => limit.inScope(5_000))).toBe(20_000);
  });

  it('sets no limit when it is turned off', () => {
    const limit = new RequestStatementLimit(context, 0);

    expect(inRequest(context, () => limit.inScope(65_000))).toBeUndefined();
  });
});

describe('statementTimeoutSetting', () => {
  it('adds nothing without a limit', () => {
    expect(statementTimeoutSetting(undefined).sql).toBe('');
  });

  it('sets the limit for the transaction alone', () => {
    const setting = statementTimeoutSetting(20_000);

    expect(setting.sql).toBe(", set_config('statement_timeout', ?, true)");
    expect(setting.values).toEqual(['20000']);
  });
});

describe('stopLongStatement', () => {
  it('names a statement canceled at the limit', () => {
    let thrown: unknown;
    try {
      stopLongStatement(20_000)(canceled);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(StatementTimeoutError);
    expect((thrown as StatementTimeoutError).cause).toBe(canceled);
  });

  it('keeps a canceled statement as it is when no limit was set', () => {
    expect(() => stopLongStatement(undefined)(canceled)).toThrow(canceled);
  });

  it('keeps any other failure as it is', () => {
    const unique = new Error('Unique constraint failed');

    expect(() => stopLongStatement(20_000)(unique)).toThrow(unique);
  });
});
