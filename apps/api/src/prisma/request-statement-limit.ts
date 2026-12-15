import { Prisma } from '@prisma/client';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import { isStatementCanceled } from './database-fault';
import { StatementTimeoutError } from './prisma.errors';

const ROLLBACK_MARGIN_MS = 5_000;
const LONGEST_TIMER_MS = 2_147_483_647;

export interface StatementBound {
  statementMs: number;
  transactionMs: number;
}

type TimedOptions = { timeout?: number };

export class RequestStatementLimit {
  constructor(
    private readonly workspace: WorkspaceContext,
    private readonly limitMs: number,
    private readonly defaultTransactionMs: number,
  ) {}

  run<T, O extends TimedOptions>(
    options: O | undefined,
    transaction: (
      bound: StatementBound | undefined,
      options: O | TimedOptions | undefined,
    ) => Promise<T>,
  ): Promise<T> {
    const bound = this.inScope(options?.timeout);
    const timed = bound
      ? { ...options, timeout: bound.transactionMs }
      : options;
    return transaction(bound, timed).catch(stopLongStatement(bound));
  }

  inScope(transactionTimeoutMs?: number): StatementBound | undefined {
    if (!this.workspace.servesRequest || this.limitMs === 0) return undefined;
    const statementMs = Math.max(this.limitMs, transactionTimeoutMs ?? 0);
    return {
      statementMs,
      transactionMs: Math.min(
        LONGEST_TIMER_MS,
        Math.max(
          transactionTimeoutMs ?? this.defaultTransactionMs,
          statementMs + ROLLBACK_MARGIN_MS,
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
