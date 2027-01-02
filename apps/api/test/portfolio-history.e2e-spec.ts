import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Store } from '@prisma/client';
import type {
  PortfolioHistory,
  PortfolioHistoryDays,
  PortfolioHistoryScope,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { keywordWindow } from '../src/analytics/analytics.support';
import { addDays } from '../src/analytics/days';
import { wholeHistory } from '../src/analytics/portfolio-history.fixture';
import { PortfolioHistoryService } from '../src/analytics/portfolio-history.service';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { PrismaService } from '../src/prisma/prisma.service';
import { testDb } from './helpers/test-db';

const NEWEST = new Date('2026-11-30T00:00:00.000Z');
const HISTORY_DAYS = 200;
const PHRASES = 24;
const LONG_LIST = 1_200;
const LONG_LIST_CHECKS = 10;
const DAY_RANGES: PortfolioHistoryDays[] = [7, 30, 90];

interface SeededApp {
  id: string;
  store: Store;
  phrases: [from: number, to: number];
  lastCheck: number | null;
  every: number;
  primaryAppId?: string;
}

const APPS: SeededApp[] = [
  {
    id: 'ios-main',
    store: Store.APP_STORE,
    phrases: [0, 20],
    lastCheck: 0,
    every: 1,
  },
  {
    id: 'ios-shares-phrases',
    store: Store.APP_STORE,
    phrases: [10, 24],
    lastCheck: 0,
    every: 2,
  },
  {
    id: 'play-late',
    store: Store.GOOGLE_PLAY,
    phrases: [0, 12],
    lastCheck: 3,
    every: 1,
  },
  {
    id: 'play-quiet',
    store: Store.GOOGLE_PLAY,
    phrases: [6, 18],
    lastCheck: 45,
    every: 3,
  },
  {
    id: 'ios-unchecked',
    store: Store.APP_STORE,
    phrases: [0, 4],
    lastCheck: null,
    every: 1,
  },
  {
    id: 'rival',
    store: Store.APP_STORE,
    phrases: [0, 20],
    lastCheck: 0,
    every: 1,
    primaryAppId: 'ios-main',
  },
];

const mixed = (...parts: number[]): number =>
  parts.reduce((hash, part) => (hash * 31 + part * 7919 + 17) % 100_003, 7);

const daysAgo = (days: number): Date => addDays(NEWEST, -days);

const phrasesOf = ({ phrases: [from, to] }: SeededApp): number[] =>
  Array.from({ length: to - from }, (_, index) => from + index);

const keywordId = (store: Store, phrase: number): string =>
  `${store}-${phrase}`;

const isPaused = (index: number, phrase: number): boolean =>
  (phrase + index) % 9 === 5;

describe('Dashboard history (e2e)', () => {
  let app: INestApplication<App>;
  const prisma = testDb();

  const inWorkspace = <T>(work: () => Promise<T>) =>
    app.get(WorkspaceContext).run(DEFAULT_WORKSPACE_ID, work);

  const seedKeywords = async () => {
    const phrases = Array.from({ length: PHRASES }, (_, phrase) => phrase);
    for (const store of [Store.APP_STORE, Store.GOOGLE_PLAY]) {
      await prisma.keyword.createMany({
        data: phrases.map((phrase) => ({
          id: keywordId(store, phrase),
          text: `phrase ${Math.floor(phrase / 2)}`,
          store,
          country: phrase % 2 === 0 ? 'us' : 'gb',
        })),
      });
      await prisma.keywordMetric.createMany({
        data: phrases
          .filter((phrase) => phrase % 11 !== 3)
          .flatMap((phrase) =>
            Array.from({ length: 30 }, (_, week) => ({
              keywordId: keywordId(store, phrase),
              date: daysAgo(week * 7 + (phrase % 3)),
              traffic:
                mixed(phrase, week) % 10 === 0
                  ? null
                  : (mixed(phrase, week, 1) % 1000) / 10,
              difficulty: 30,
            })),
          ),
      });
    }
  };

  const checksOf = (seeded: SeededApp, index: number) => {
    const { lastCheck, every } = seeded;
    if (lastCheck === null) return [];
    return phrasesOf(seeded).flatMap((phrase) =>
      Array.from({ length: HISTORY_DAYS }, (_, day) => day)
        .filter((day) => day >= lastCheck && day % every === lastCheck % every)
        .filter((day) => mixed(index, phrase, day) % 6 !== 0 && day % 17 !== 9)
        .map((day) => ({
          appId: seeded.id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId: keywordId(seeded.store, phrase),
          date: daysAgo(day),
          position:
            mixed(index, phrase, day, 1) % 5 === 0
              ? null
              : 1 + (mixed(index, phrase, day, 2) % 60),
          resultCount: 200,
        })),
    );
  };

  const seedApp = async (seeded: SeededApp, index: number) => {
    const { id, store, primaryAppId } = seeded;
    await prisma.app.create({
      data: {
        id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        storeAppId: id,
        country: 'us',
        isCompetitor: primaryAppId !== undefined,
        primaryAppId,
      },
    });
    await prisma.trackedKeyword.createMany({
      data: phrasesOf(seeded).map((phrase) => ({
        appId: id,
        keywordId: keywordId(store, phrase),
        source: 'MANUAL' as const,
        active: !isPaused(index, phrase),
        createdAt: addDays(daysAgo(300), phrase),
      })),
    });
    await prisma.keywordRanking.createMany({ data: checksOf(seeded, index) });
    await prisma.changeEvent.createMany({
      data: [1, 12, 80].map((day) => ({
        appId: id,
        field: 'title',
        capturedAt: daysAgo(day),
      })),
    });
  };

  const seedLongList = async () => {
    const id = 'ios-long';
    const phrases = Array.from({ length: LONG_LIST }, (_, phrase) => phrase);
    const phraseId = (phrase: number) => `long-${phrase}`;
    await prisma.app.create({
      data: {
        id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: id,
        country: 'us',
      },
    });
    await prisma.keyword.createMany({
      data: phrases.map((phrase) => ({
        id: phraseId(phrase),
        text: `long phrase ${phrase}`,
        store: Store.APP_STORE,
        country: 'us',
      })),
    });
    await prisma.keywordMetric.createMany({
      data: phrases.map((phrase) => ({
        keywordId: phraseId(phrase),
        date: daysAgo(phrase % 190),
        traffic: (mixed(phrase) % 1000) / 10,
        difficulty: 30,
      })),
    });
    await prisma.trackedKeyword.createMany({
      data: phrases.map((phrase) => ({
        appId: id,
        keywordId: phraseId(phrase),
        source: 'MANUAL' as const,
        createdAt: addDays(daysAgo(300), phrase % 100),
      })),
    });
    await prisma.keywordRanking.createMany({
      data: phrases.flatMap((phrase) =>
        Array.from({ length: LONG_LIST_CHECKS }, (_, check) => ({
          appId: id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId: phraseId(phrase),
          date: daysAgo(check * 18 + (phrase % 2)),
          position: 1 + (mixed(phrase, check) % 60),
          resultCount: 200,
        })),
      ),
    });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID },
    });
    await seedKeywords();
    for (const [index, seeded] of APPS.entries()) {
      await seedApp(seeded, index);
    }
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  const fromWholeWindows = async (
    days: PortfolioHistoryDays,
    { appId, store }: PortfolioHistoryScope,
  ): Promise<PortfolioHistory> => {
    const service = app.get(PrismaService);
    const apps = await service.app.findMany({
      where: { isCompetitor: false, id: appId, store },
      select: { id: true, store: true },
    });
    const windows = await Promise.all(
      apps.map(async (each) => ({
        appId: each.id,
        store: each.store,
        ...(await keywordWindow(service, { appId: each.id }, 2 * days)),
      })),
    );
    const stamps = await service.changeEvent.findMany({
      where: { appId: { in: apps.map(({ id }) => id) } },
    });
    return wholeHistory(windows, days, stamps);
  };

  it.each<[string, PortfolioHistoryScope]>([
    ['every app', {}],
    ['one store', { store: 'GOOGLE_PLAY' }],
    ['one app', { appId: 'ios-shares-phrases' }],
    ['an app not checked for weeks', { appId: 'play-quiet' }],
    ['an app never checked', { appId: 'ios-unchecked' }],
  ])(
    'adds up %s in small reads to the answer of its whole history',
    async (_, scope) => {
      await inWorkspace(async () => {
        for (const days of DAY_RANGES) {
          expect(
            await app.get(PortfolioHistoryService).history(days, scope),
          ).toEqual(await fromWholeWindows(days, scope));
        }
      });
    },
  );

  it('draws every checked day of both periods', async () => {
    const history = await inWorkspace(() =>
      app.get(PortfolioHistoryService).history(30),
    );

    expect(history.points).toHaveLength(28);
    expect(history.previous).toHaveLength(29);
    expect(history.change.compared).toBe(true);
    expect(history.apps?.map(({ appId }) => appId).sort()).toEqual([
      'ios-main',
      'ios-shares-phrases',
      'play-late',
      'play-quiet',
    ]);
  });

  it('adds up a list too long for one read to the same answer', async () => {
    await seedLongList();

    await inWorkspace(async () => {
      const reads = jest.spyOn(app.get(PrismaService), 'withTransaction');
      const history = await app.get(PortfolioHistoryService).history(90);

      expect(reads.mock.calls.length).toBeGreaterThan(2);
      expect(history).toEqual(await fromWholeWindows(90, {}));
    });
  });
});
