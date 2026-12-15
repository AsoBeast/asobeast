import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { serializeBigIntAsNumber } from '../../../src/bigint-json';
import { configureAdminSurfaces } from '../../../src/admin-surfaces';
import { IsolationMonitor } from '../../../src/common/tenancy/isolation-monitor.service';
import { WorkspaceContext } from '../../../src/common/tenancy/workspace-context';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { StoreProviderRegistry } from '../../../src/store-providers/store-provider.registry';
import { NO_STORE_REGISTRY } from '../../helpers/no-store-registry';
import { useCookies } from '../../helpers/session';
import {
  clearRateLimitCounters,
  closeWorkers,
  obliterateQueues,
  pauseQueues,
} from '../../obliterate-queues';
import { assertBenchDatabase, benchEnvironment } from '../bench-database';
import { assertCleanBenchState } from '../dataset/bench-meta';
import { benchPassword, personaEmail } from '../dataset/personas';
import type { Persona } from '../dataset/sizes';

export const BENCH_API_PORT_DEFAULT = 4400;

export interface BenchApp {
  app: INestApplication<App>;
  http: ReturnType<typeof request>;
  close(): Promise<void>;
}

export interface BenchAppOptions {
  storeRegistry?: unknown;
  databaseUrl?: string;
  beforeInit?: (app: INestApplication<App>) => void;
}

serializeBigIntAsNumber();

async function cleanBenchState(url: string): Promise<void> {
  const owner = new Client({ connectionString: url });
  await owner.connect();
  try {
    await assertCleanBenchState(owner);
  } finally {
    await owner.end();
  }
}

type ConfigReader = { get(key: string, options?: unknown): unknown };

function readingDatabase(
  config: ConfigReader,
  databaseUrl: string,
): ConfigReader {
  return {
    get: (key, options) =>
      key === 'DATABASE_URL' ? databaseUrl : config.get(key, options),
  };
}

async function compileApp(options: BenchAppOptions): Promise<TestingModule> {
  const { AppModule } = await import('../../../src/app.module');
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(StoreProviderRegistry)
    .useValue(options.storeRegistry ?? NO_STORE_REGISTRY);
  const { databaseUrl } = options;
  if (databaseUrl) {
    builder.overrideProvider(PrismaService).useFactory({
      inject: [ConfigService, WorkspaceContext, IsolationMonitor],
      factory: (
        config: ConfigReader,
        workspace: WorkspaceContext,
        isolation: IsolationMonitor,
      ) =>
        new PrismaService(
          readingDatabase(
            config,
            assertBenchDatabase(databaseUrl),
          ) as ConstructorParameters<typeof PrismaService>[0],
          workspace,
          isolation,
        ),
    });
  }
  return builder.compile();
}

export async function startBenchApp(
  options: BenchAppOptions = {},
): Promise<BenchApp> {
  benchEnvironment();
  await cleanBenchState(assertBenchDatabase(process.env.DATABASE_URL));
  const moduleRef = await compileApp(options);
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  try {
    useCookies(app);
    options.beforeInit?.(app);
    configureAdminSurfaces(app);
    await obliterateQueues(app);
    await app.init();
    await pauseQueues(app);
    await closeWorkers(app);
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
  return {
    app,
    http: request(app.getHttpServer()),
    close: () => app.close(),
  };
}

export async function personaAgent(
  bench: BenchApp,
  persona: Persona,
): Promise<ReturnType<typeof request.agent>> {
  await clearRateLimitCounters(bench.app);
  const agent = request.agent(bench.app.getHttpServer());
  const login = await agent
    .post('/auth/login')
    .send({ email: personaEmail(persona), password: benchPassword() });
  if (login.status !== 200) {
    throw new Error(
      `bench login failed for ${persona}: ${login.status}; seed the dataset first`,
    );
  }
  return agent;
}
