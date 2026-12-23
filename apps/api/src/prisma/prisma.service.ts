import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { withTimeout } from '../common/async/with-timeout';
import { IsolationMonitor } from '../common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { Env } from '../config/env';
import { refuseUnserved } from './database-fault';
import {
  StatementLimit,
  type StatementBound,
  statementTimeoutSetting,
} from './statement-limit';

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
  ).catch((error: unknown) =>
    logger.warn('the database client did not disconnect', error),
  );
}

function openClient(connectionString: string, poolMax: number) {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      max: poolMax,
      connectionTimeoutMillis: FREE_CONNECTION_WAIT_MS,
    }),
    transactionOptions: {
      maxWait: FREE_CONNECTION_WAIT_MS,
      timeout: TRANSACTION_TIMEOUT_MS,
    },
  });
}

function refusingUnserved<T>(
  workspace: WorkspaceContext,
  transaction: Promise<T>,
  hasConnected: () => boolean = () => false,
): Promise<T> {
  return transaction.catch((error: unknown) =>
    refuseUnserved(error, {
      servesRequest: workspace.servesRequest,
      connected: hasConnected(),
    }),
  );
}

function createPrismaClient(
  base: PrismaClient,
  statementLimit: StatementLimit,
  workspace: WorkspaceContext,
  isolation: IsolationMonitor,
) {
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
        let connected = false;
        return refusingUnserved(
          workspace,
          statementLimit.run(options, (bound, timed) =>
            base.$transaction(async (tx) => {
              connected = true;
              await enterScope(tx, workspace, bound);
              return run(tx);
            }, timed),
          ),
          () => connected,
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
    const [, result] = await refusingUnserved(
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
      openClient(
        config.get('DATABASE_URL', { infer: true }),
        config.get('DATABASE_POOL_MAX', { infer: true }),
      ),
      new StatementLimit(workspace, {
        requestMs: config.get('REQUEST_STATEMENT_TIMEOUT_MS', { infer: true }),
        backgroundMs: config.get('BACKGROUND_STATEMENT_TIMEOUT_MS', {
          infer: true,
        }),
        transactionMs: TRANSACTION_TIMEOUT_MS,
      }),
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
