import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { withTimeout } from '../common/async/with-timeout';
import { IsolationMonitor } from '../common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { Env } from '../config/env';
import { refuseWhenBusy } from './database-fault';
import {
  RequestStatementLimit,
  type StatementBound,
  statementTimeoutSetting,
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
  bound: StatementBound | undefined,
) {
  const entry = workspace.crossTenant
    ? Prisma.sql`app_enter_cross_tenant()`
    : Prisma.sql`app_enter_workspace(${workspace.current ?? ''})`;
  return client.$executeRaw`SELECT ${entry}${statementTimeoutSetting(bound)}`;
}

function disconnectWithin(client: PrismaClient): Promise<void> {
  return withTimeout(
    client.$disconnect(),
    DISCONNECT_DEADLINE_MS,
    `gave up waiting ${DISCONNECT_DEADLINE_MS} ms for open database connections`,
  ).catch((error: unknown) => logger.warn(String(error)));
}

function poolAdapter(connectionString: string): PrismaPg {
  return new PrismaPg({
    connectionString,
    connectionTimeoutMillis: FREE_CONNECTION_WAIT_MS,
  });
}

function refusingWhenBusy<T>(
  workspace: WorkspaceContext,
  transaction: Promise<T>,
): Promise<T> {
  return transaction.catch(refuseWhenBusy(workspace.servesRequest));
}

function createPrismaClient(
  connectionString: string,
  statementLimit: RequestStatementLimit,
  workspace: WorkspaceContext,
  isolation: IsolationMonitor,
) {
  const base = new PrismaClient({
    adapter: poolAdapter(connectionString),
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
        await disconnectWithin(base);
      },
      withTransaction<T>(
        run: (tx: Prisma.TransactionClient) => Promise<T>,
        options?: TransactionOptions,
      ): Promise<T> {
        return refusingWhenBusy(
          workspace,
          statementLimit.run(options, (bound, timed) =>
            base.$transaction(async (tx) => {
              await enterScope(tx, workspace, bound);
              return run(tx);
            }, timed),
          ),
        );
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
    const [, result] = await refusingWhenBusy(
      workspace,
      statementLimit.run(undefined, (bound, timed) =>
        base.$transaction(
          [enterScope(base, workspace, bound), query(args)],
          timed,
        ),
      ),
    );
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
        TRANSACTION_TIMEOUT_MS,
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
