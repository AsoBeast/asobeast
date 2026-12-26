import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PipelineWorker } from '../src/jobs/pipeline.worker';
import {
  GROWING_TABLES,
  StatisticsRefresh,
} from '../src/jobs/statistics-refresh.service';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { NO_STORE_REGISTRY } from './helpers/no-store-registry';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

type AnalyzedAt = Record<string, Date | null>;

describe('Statistics refresh (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  const boot = async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(NO_STORE_REGISTRY)
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    await settleBootRegistration(app);
  };

  const shutDown = async () => {
    await obliterateQueues(app);
    await app.close();
  };

  const analyzedAt = async (): Promise<AnalyzedAt> => {
    const rows = await prisma.$queryRaw<
      { relname: string; analyzedAt: Date | null }[]
    >`
      SELECT relname, GREATEST(last_analyze, last_autoanalyze) AS "analyzedAt"
      FROM pg_stat_user_tables WHERE schemaname = current_schema()`;
    return Object.fromEntries(rows.map((row) => [row.relname, row.analyzedAt]));
  };

  const loseCountersOf = async (table: string) => {
    await prisma.$executeRaw`
      SELECT pg_stat_reset_single_table_counters(${`"${table}"`}::regclass)`;
  };

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    prisma = testDb();
    await boot();
  });

  beforeEach(async () => {
    for (const table of GROWING_TABLES) {
      await prisma.$executeRawUnsafe(`ANALYZE "${table}"`);
    }
  });

  afterAll(async () => {
    await shutDown();
    await prisma.$disconnect();
  });

  it('analyzes only the growing tables with no analyze record', async () => {
    await loseCountersOf('KeywordRanking');
    await loseCountersOf('SerpEntry');
    const before = await analyzedAt();
    expect(before.KeywordRanking).toBeNull();
    expect(before.SerpEntry).toBeNull();

    await app.get(StatisticsRefresh).refresh();

    const after = await analyzedAt();
    expect(after.KeywordRanking).not.toBeNull();
    expect(after.SerpEntry).not.toBeNull();
    expect(after.KeywordMetric).toEqual(before.KeywordMetric);
    expect(after.AppSnapshot).toEqual(before.AppSnapshot);
  });

  it('refreshes what a crash cleared when the api starts', async () => {
    await loseCountersOf('AppSnapshot');
    await shutDown();

    await boot();

    expect((await analyzedAt()).AppSnapshot).not.toBeNull();
  });

  it('refreshes what a crash cleared while the api kept running', async () => {
    await loseCountersOf('KeywordMetric');

    await app.get(PipelineWorker).recheckSchedules();

    expect((await analyzedAt()).KeywordMetric).not.toBeNull();
  });

  it('leaves a locked table for the next look instead of waiting for it', async () => {
    await loseCountersOf('AppSnapshot');
    await loseCountersOf('SerpEntry');

    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          LOCK TABLE "AppSnapshot" IN SHARE UPDATE EXCLUSIVE MODE`;
        await app.get(StatisticsRefresh).refresh();
      },
      { timeout: 15_000 },
    );
    const whileLocked = await analyzedAt();
    expect(whileLocked.AppSnapshot).toBeNull();
    expect(whileLocked.SerpEntry).not.toBeNull();

    await app.get(StatisticsRefresh).refresh();

    expect((await analyzedAt()).AppSnapshot).not.toBeNull();
  });

  it.each(GROWING_TABLES)(
    'lets only the cross tenant role maintain %s',
    async (table) => {
      const [rights] = await prisma.$queryRaw<
        { crossTenant: boolean; tenant: boolean }[]
      >`
        SELECT
          has_table_privilege('asobeast_cross_tenant', ${`"${table}"`}, 'MAINTAIN') AS "crossTenant",
          has_table_privilege('asobeast_app', ${`"${table}"`}, 'MAINTAIN') AS "tenant"`;

      expect(rights).toEqual({ crossTenant: true, tenant: false });
    },
  );
});
