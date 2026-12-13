import { Prisma } from '@prisma/client';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import { isStatementCanceled } from './database-fault';
import { StatementTimeoutError } from './prisma.errors';

export class RequestStatementLimit {
  constructor(
    private readonly workspace: WorkspaceContext,
    private readonly limitMs: number,
  ) {}

  inScope(transactionTimeoutMs = 0): number | undefined {
    if (!this.workspace.servesRequest || this.limitMs === 0) return undefined;
    return Math.max(this.limitMs, transactionTimeoutMs);
  }
}

export function statementTimeoutSetting(
  statementLimitMs: number | undefined,
): Prisma.Sql {
  return statementLimitMs === undefined
    ? Prisma.empty
    : Prisma.sql`, set_config('statement_timeout', ${String(statementLimitMs)}, true)`;
}

export function stopLongStatement(statementLimitMs: number | undefined) {
  return (error: unknown): never => {
    if (statementLimitMs !== undefined && isStatementCanceled(error)) {
      throw new StatementTimeoutError(statementLimitMs, { cause: error });
    }
    throw error;
  };
}
