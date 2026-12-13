import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { withTimeout } from '../common/async/with-timeout';
import { IsolationMonitor } from '../common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { Env } from '../config/env';
import {
  RequestStatementLimit,
  statementTimeoutSetting,
  stopLongStatement,
} from './request-statement-limit';

type RawClient = Pick<PrismaClient, '$executeRaw'>;

type TransactionOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  timeout?: number;
};

const TRANSACTION_TIMEOUT_MS = 20_000;
const FREE_CONNECTION_WAIT_MS = 10_000;
const DISCONNECT_DEADLINE_MS = 2_000;

const logger = new Logger('PrismaService');

function enterScope(
  client: RawClient,
  workspace: WorkspaceContext,
  statementLimitMs: number | undefined,
) {
  const entry = workspace.crossTenant
    ? Prisma.sql`app_enter_cross_tenant()`
    : Prisma.sql`app_enter_workspace(${workspace.current ?? ''})`;
  return client.$executeRaw`SELECT ${entry}${statementTimeoutSetting(statementLimitMs)}`;
}

function createPrismaClient(
  connectionString: string,
  statementLimit: RequestStatementLimit,
  workspace: WorkspaceContext,
  isolation: IsolationMonitor,
) {
  const base = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    transactionOptions: {
      maxWait: FREE_CONNECTION_WAIT_MS,
      timeout: TRANSACTION_TIMEOUT_MS,
    },
  });

  return base.$extends({
    client: {
      async onModuleInit(): Promise<void> {
        await base.$connect();
      },
      async onApplicationShutdown(): Promise<void> {
        await withTimeout(
          base.$disconnect(),
          DISCONNECT_DEADLINE_MS,
          `gave up waiting ${DISCONNECT_DEADLINE_MS} ms for open database connections`,
        ).catch((error: unknown) => logger.warn(String(error)));
      },
      withTransaction<T>(
        run: (tx: Prisma.TransactionClient) => Promise<T>,
        options?: TransactionOptions,
      ): Promise<T> {
        const statementLimitMs = statementLimit.inScope(options?.timeout);
        return base
          .$transaction(async (tx) => {
            await enterScope(tx, workspace, statementLimitMs);
            return run(tx);
          }, options)
          .catch(stopLongStatement(statementLimitMs));
      },
    },
    query: {
      $allModels: { $allOperations: watched },
      $queryRaw: watched,
      $executeRaw: scoped,
      $queryRawUnsafe: watched,
      $executeRawUnsafe: scoped,
    },
  });

  async function scoped<A, R>({
    args,
    query,
  }: {
    args: A;
    query: (args: A) => Prisma.PrismaPromise<R>;
  }): Promise<R> {
    const statementLimitMs = statementLimit.inScope();
    const [, result] = await base
      .$transaction([
        enterScope(base, workspace, statementLimitMs),
        query(args),
      ])
      .catch(stopLongStatement(statementLimitMs));
    return result;
  }

  async function watched<A, R>(params: {
    args: A;
    query: (args: A) => Prisma.PrismaPromise<R>;
    model?: string;
    operation: string;
  }): Promise<R> {
    const result = await scoped(params);
    const workspaceId = workspace.current;
    if (workspaceId && !workspace.crossTenant) {
      isolation.inspect(
        `${params.model ?? 'raw'}.${params.operation}`,
        workspaceId,
        result,
      );
    }
    return result;
  }
}

const ExtendedPrismaClient = class {
  constructor(
    config: ConfigService<Env, true>,
    workspace: WorkspaceContext,
    isolation: IsolationMonitor,
  ) {
    return createPrismaClient(
      config.get('DATABASE_URL', { infer: true }),
      new RequestStatementLimit(
        workspace,
        config.get('REQUEST_STATEMENT_TIMEOUT_MS', { infer: true }),
      ),
      workspace,
      isolation,
    );
  }
} as new (
  config: ConfigService<Env, true>,
  workspace: WorkspaceContext,
  isolation: IsolationMonitor,
) => ReturnType<typeof createPrismaClient>;

@Injectable()
export class PrismaService extends ExtendedPrismaClient {
  constructor(
    config: ConfigService<Env, true>,
    workspace: WorkspaceContext,
    isolation: IsolationMonitor,
  ) {
    super(config, workspace, isolation);
  }
}
