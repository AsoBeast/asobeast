import { Prisma } from '@prisma/client';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import { isStatementCanceled } from './database-fault';
import { StatementTimeoutError } from './prisma.errors';

const ROLLBACK_MARGIN_MS = 5_000;
const LONGEST_TIMER_MS = 2_147_483_647;

export interface StatementBound {
  statementMs: number;
  transactionMs?: number;
}

export interface StatementLimits {
  requestMs: number;
  backgroundMs: number;
  transactionMs: number;
}

type TimedOptions = { timeout?: number };

const outlasting = ({ statementMs }: StatementBound): number =>
  statementMs + ROLLBACK_MARGIN_MS;

const timerWithin = (ms = LONGEST_TIMER_MS): number =>
  Math.min(LONGEST_TIMER_MS, ms);

export class StatementLimit {
  constructor(
    private readonly workspace: WorkspaceContext,
    private readonly limits: StatementLimits,
  ) {}

  run<T, O extends TimedOptions>(
    options: O | undefined,
    transaction: (
      bound: StatementBound | undefined,
      options: O | TimedOptions | undefined,
    ) => Promise<T>,
  ): Promise<T> {
    const bound = this.inScope(options?.timeout);
    const timed =
      bound?.transactionMs === undefined
        ? options
        : { ...options, timeout: bound.transactionMs };
    return transaction(bound, timed).catch(stopLongStatement(bound));
  }

  runOne<T>(
    transaction: (
      bound: StatementBound | undefined,
      options: TimedOptions,
    ) => Promise<T>,
  ): Promise<T> {
    const bound = this.inScope();
    const timeout =
      bound?.transactionMs ?? timerWithin(bound && outlasting(bound));
    return transaction(bound, { timeout }).catch(stopLongStatement(bound));
  }

  inScope(transactionTimeoutMs?: number): StatementBound | undefined {
    if (this.workspace.servesRequest) {
      return this.inRequest(transactionTimeoutMs);
    }
    const { backgroundMs } = this.limits;
    return backgroundMs === 0 ? undefined : { statementMs: backgroundMs };
  }

  private inRequest(transactionTimeoutMs?: number): StatementBound | undefined {
    const { requestMs, transactionMs } = this.limits;
    if (requestMs === 0) return undefined;
    const statementMs = Math.max(requestMs, transactionTimeoutMs ?? 0);
    return {
      statementMs,
      transactionMs: timerWithin(
        Math.max(
          transactionTimeoutMs ?? transactionMs,
          outlasting({ statementMs }),
        ),
      ),
    };
  }
}

export function statementTimeoutSetting(
  bound: StatementBound | undefined,
): Prisma.Sql {
  return bound === undefined
    ? Prisma.empty
    : Prisma.sql`, set_config('statement_timeout', ${String(bound.statementMs)}, true)`;
}

export function stopLongStatement(bound: StatementBound | undefined) {
  return (error: unknown): never => {
    if (bound !== undefined && isStatementCanceled(error)) {
      throw new StatementTimeoutError(bound.statementMs, { cause: error });
    }
    throw error;
  };
}
