import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import type { KeywordFieldResult, TrackedKeywordItem } from '@asobeast/shared';
import { App } from 'supertest/types';
import { addDays, utcToday } from '../src/analytics/days';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { trackedArgs } from '../src/keywords/keywords.support';
import {
  RANKING_HISTORY_LIMIT,
  withRankingHistories,
} from '../src/keywords/ranking-history';
import { PrismaService } from '../src/prisma/prisma.service';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const PAUSED_SINCE_DAYS = 200;

const nestedRankings = (appId: string) => ({
  where: { appId },
  orderBy: { date: 'desc' as const },
  take: RANKING_HISTORY_LIMIT,
  select: { position: true, date: true, depth: true, resultCount: true },
});

const TODAY = utcToday();

const daysAgo = (days: number) => addDays(TODAY, -days);

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

const HISTORIES: Record<string, number[]> = {
  'kw-none': [],
  'kw-few': [0, 1, 2],
  'kw-gaps': [0, 3, 9, 30, 59, 60, 61, 90, 140, 300],
  'kw-many': range(0, 120),
  'kw-window': range(0, RANKING_HISTORY_LIMIT),
  'kw-edge': [...range(0, 40), ...range(70, 110)],
  'kw-paused': range(PAUSED_SINCE_DAYS, PAUSED_SINCE_DAYS + 90),
  'kw-paused-few': [PAUSED_SINCE_DAYS, PAUSED_SINCE_DAYS + 400],
  'kw-shared': range(0, 80),
};

const SHARED_BY_OTHER_APP = range(0, 150);

const positionOf = (keyword: number, day: number): number | null =>
  (keyword + day) % 7 === 0 ? null : 1 + ((keyword * 3 + day) % 90);

describe('Tracked keyword ranking history (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let appId: string;
  let otherAppId: string;

  const inWorkspace = <T>(work: () => Promise<T>) =>
    app.get(WorkspaceContext).run(DEFAULT_WORKSPACE_ID, work);

  const seedChecks = (forApp: string, keywordId: string, days: number[]) =>
    prisma.keywordRanking.createMany({
      data: days.map((day) => {
        const position = positionOf(keywordId.length, day);
        return {
          appId: forApp,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId,
          date: daysAgo(day),
          position,
          depth: position === null && day % 2 === 0 ? 30 : 200,
          resultCount: day % 11 === 0 ? 0 : null,
        };
      }),
    });

  const nestedAndBounded = (forApp: string) => {
    const service = app.get(PrismaService);
    return inWorkspace(async () => {
      const args = trackedArgs();
      const nested = await service.trackedKeyword.findMany({
        where: { appId: forApp },
        ...args,
        select: {
          ...args.select,
          keyword: {
            select: {
              ...args.select.keyword.select,
              rankings: nestedRankings(forApp),
            },
          },
        },
      });
      const bounded = await withRankingHistories(
        service,
        forApp,
        await service.trackedKeyword.findMany({
          where: { appId: forApp },
          ...args,
        }),
      );
      return { nested, bounded };
    });
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue({
        get: () => {
          throw new Error('reading ranking history must never touch a store');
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
    ({ id: otherAppId } = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '2000',
        country: 'us',
        name: 'Habit Orchard',
      },
    }));
    for (const [keywordId, days] of Object.entries(HISTORIES)) {
      await prisma.keyword.create({
        data: {
          id: keywordId,
          text: keywordId.replace('kw-', 'habit '),
          store: Store.APP_STORE,
          country: 'us',
        },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId,
          keywordId,
          source: 'MANUAL',
          active: !keywordId.startsWith('kw-paused'),
        },
      });
      await seedChecks(appId, keywordId, days);
    }
    await prisma.trackedKeyword.create({
      data: { appId: otherAppId, keywordId: 'kw-shared', source: 'MANUAL' },
    });
    await seedChecks(otherAppId, 'kw-shared', SHARED_BY_OTHER_APP);
    await prisma.keywordField.create({
      data: {
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'en-US',
        phrases: Object.keys(HISTORIES)
          .filter((keywordId) => !keywordId.startsWith('kw-paused'))
          .map((keywordId) => keywordId.replace('kw-', 'habit ')),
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

  it('reads the checks the nested ranking read answered', async () => {
    const { nested, bounded } = await nestedAndBounded(appId);

    expect(bounded).toEqual(nested);
    expect(
      Object.fromEntries(
        bounded.map((row) => [row.keywordId, row.keyword.rankings.length]),
      ),
    ).toEqual({
      'kw-none': 0,
      'kw-few': 3,
      'kw-gaps': 10,
      'kw-many': RANKING_HISTORY_LIMIT,
      'kw-window': RANKING_HISTORY_LIMIT,
      'kw-edge': RANKING_HISTORY_LIMIT,
      'kw-paused': RANKING_HISTORY_LIMIT,
      'kw-paused-few': 2,
      'kw-shared': RANKING_HISTORY_LIMIT,
    });
  });

  it('reads only the checks of the app it is asked for', async () => {
    const { nested, bounded } = await nestedAndBounded(otherAppId);

    expect(bounded).toEqual(nested);
    expect(bounded.map((row) => row.keyword.rankings[0]?.date)).toEqual([
      daysAgo(0),
    ]);
  });

  it('keeps the newest checks of a keyword paused long ago', async () => {
    const { bounded } = await nestedAndBounded(appId);
    const paused = bounded.find((row) => row.keywordId === 'kw-paused');

    expect(paused?.keyword.rankings.map((check) => check.date)).toEqual(
      range(
        PAUSED_SINCE_DAYS,
        PAUSED_SINCE_DAYS + RANKING_HISTORY_LIMIT - 1,
      ).map(daysAgo),
    );
  });

  it('answers the Keywords page from the bounded read', async () => {
    const response = await api.get(`/apps/${appId}/keywords`).expect(200);
    const items = response.body as TrackedKeywordItem[];
    const few = items.find((item) => item.keywordId === 'kw-few');

    expect(items).toHaveLength(Object.keys(HISTORIES).length);
    expect(few).toMatchObject({
      latestPosition: positionOf('kw-few'.length, 0),
      latestCheckedOn: TODAY.toISOString().slice(0, 10),
    });
  });

  it('answers the keyword field page from the bounded read', async () => {
    const response = await api.get(`/apps/${appId}/keyword-field`).expect(200);
    const { tracked } = response.body as KeywordFieldResult;

    expect(tracked.map((item) => item.keywordId).sort()).toEqual(
      Object.keys(HISTORIES)
        .filter((keywordId) => !keywordId.startsWith('kw-paused'))
        .sort(),
    );
  });
});
