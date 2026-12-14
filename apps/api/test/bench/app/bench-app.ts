import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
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
}

type JsonSerializableBigInt = { toJSON: () => number };
(BigInt.prototype as unknown as JsonSerializableBigInt).toJSON = function (
  this: bigint,
) {
  return Number(this);
};

async function cleanBenchState(url: string): Promise<void> {
  const owner = new Client({ connectionString: url });
  await owner.connect();
  try {
    await assertCleanBenchState(owner);
  } finally {
    await owner.end();
  }
}

export async function startBenchApp(
  options: BenchAppOptions = {},
): Promise<BenchApp> {
  benchEnvironment();
  const previousUrl = process.env.DATABASE_URL;
  if (options.databaseUrl) {
    process.env.DATABASE_URL = assertBenchDatabase(options.databaseUrl);
  }
  const restoreUrl = () => {
    process.env.DATABASE_URL = previousUrl;
  };
  try {
    await cleanBenchState(assertBenchDatabase(process.env.DATABASE_URL));
    const { AppModule } = await import('../../../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StoreProviderRegistry)
      .useValue(options.storeRegistry ?? NO_STORE_REGISTRY)
      .compile();
    const app = moduleRef.createNestApplication<INestApplication<App>>();
    useCookies(app);
    await obliterateQueues(app);
    await app.init();
    await pauseQueues(app);
    await closeWorkers(app);
    return {
      app,
      http: request(app.getHttpServer()),
      close: async () => {
        await app.close();
        restoreUrl();
      },
    };
  } catch (error) {
    restoreUrl();
    throw error;
  }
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
