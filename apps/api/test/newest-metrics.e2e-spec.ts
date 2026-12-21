import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import type { KeywordFieldResult, TrackedKeywordItem } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { trackedArgs } from '../src/keywords/keywords.support';
import {
  newestMetrics,
  withNewestMetrics,
} from '../src/keywords/newest-metrics';
import { PrismaService } from '../src/prisma/prisma.service';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const MANY_SCORES = 50;
const DAY_MS = 86_400_000;
const NEWEST_DAY = new Date('2026-11-30T00:00:00.000Z');

const dayBefore = (days: number) =>
  new Date(NEWEST_DAY.getTime() - days * DAY_MS);

const nestedNewestMetric = {
  orderBy: { date: 'desc' as const },
  take: 1,
  select: {
    traffic: true,
    difficulty: true,
    date: true,
    scoringSource: true,
    formulaVersion: true,
    confidence: true,
    capturedAt: true,
    stats: true,
  },
};

describe('Newest keyword scores (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let appId: string;

  const inWorkspace = <T>(work: () => Promise<T>) =>
    app.get(WorkspaceContext).run(DEFAULT_WORKSPACE_ID, work);

  const scored = (keywordId: string, daysBefore: number, traffic: number) => ({
    keywordId,
    date: dayBefore(daysBefore),
    traffic,
    difficulty: traffic / 2,
    scoringSource: 'search',
    formulaVersion: `v${daysBefore}`,
    confidence: 'high',
    capturedAt: new Date(dayBefore(daysBefore).getTime() + 3_600_000),
    stats: { top10: [{ title: `leader ${daysBefore}`, storeAppId: '9' }] },
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue({
        get: () => {
          throw new Error('reading scores must never touch a store');
        },
      })
      .compile();
    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await settleBootRegistration(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "User" RESTART IDENTITY CASCADE',
    );
    api = await ownerAgent(app);

    ({ id: appId } = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '1000',
        country: 'us',
        name: 'Habit Garden',
      },
    }));
    for (const [id, text] of [
      ['kw-none', 'habit none'],
      ['kw-one', 'habit one'],
      ['kw-many', 'habit many'],
    ]) {
      await prisma.keyword.create({
        data: { id, text, store: Store.APP_STORE, country: 'us' },
      });
      await prisma.trackedKeyword.create({
        data: { appId, keywordId: id, source: 'MANUAL' },
      });
    }
    await prisma.keywordMetric.createMany({
      data: [
        scored('kw-one', 3, 20),
        ...Array.from({ length: MANY_SCORES }, (_, day) =>
          scored('kw-many', day, 10 + day),
        ),
      ],
    });
    await prisma.keywordField.create({
      data: {
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'en-US',
        phrases: ['habit none', 'habit one', 'habit many'],
      },
    });
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "User" RESTART IDENTITY CASCADE',
    );
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('reads the rows the nested newest score read answered', async () => {
    const service = app.get(PrismaService);
    const [nested, bounded] = await inWorkspace(async () => {
      const args = trackedArgs(appId);
      const nestedRows = await service.trackedKeyword.findMany({
        where: { appId },
        ...args,
        select: {
          ...args.select,
          keyword: {
            select: {
              ...args.select.keyword.select,
              metrics: nestedNewestMetric,
            },
          },
        },
      });
      const rows = await withNewestMetrics(
        service,
        await service.trackedKeyword.findMany({ where: { appId }, ...args }),
      );
      return [nestedRows, rows];
    });

    expect(bounded).toEqual(nested);
    expect(
      Object.fromEntries(
        bounded.map((row) => [row.keywordId, row.keyword.metrics.length]),
      ),
    ).toEqual({ 'kw-none': 0, 'kw-one': 1, 'kw-many': 1 });
  });

  it('answers each keyword once and nothing for no keyword', async () => {
    const service = app.get(PrismaService);
    const [repeated, none] = await inWorkspace(() =>
      Promise.all([
        newestMetrics(service, ['kw-many', 'kw-many', 'kw-none', 'kw-gone']),
        newestMetrics(service, []),
      ]),
    );

    expect([...repeated.keys()]).toEqual(['kw-many']);
    expect(repeated.get('kw-many')).toMatchObject({
      date: NEWEST_DAY,
      traffic: 10,
    });
    expect(none.size).toBe(0);
  });

  it('answers the newest score on the Keywords page', async () => {
    const response = await api.get(`/apps/${appId}/keywords`).expect(200);
    const byId = new Map(
      (response.body as TrackedKeywordItem[]).map((item) => [
        item.keywordId,
        item,
      ]),
    );

    expect(byId.get('kw-none')).toMatchObject({
      traffic: null,
      difficulty: null,
      scoredAt: null,
    });
    expect(byId.get('kw-one')).toMatchObject({
      traffic: 20,
      difficulty: 10,
      scoredAt: '2026-11-27',
    });
    expect(byId.get('kw-many')).toMatchObject({
      traffic: 10,
      difficulty: 5,
      scoredAt: '2026-11-30',
    });
  });

  it('answers the newest score on the keyword field page', async () => {
    const response = await api.get(`/apps/${appId}/keyword-field`).expect(200);
    const { tracked } = response.body as KeywordFieldResult;

    expect(
      tracked.map(({ text, traffic, scoredAt }) => [text, traffic, scoredAt]),
    ).toEqual([
      ['habit none', null, null],
      ['habit one', 20, '2026-11-27'],
      ['habit many', 10, '2026-11-30'],
    ]);
  });
});
