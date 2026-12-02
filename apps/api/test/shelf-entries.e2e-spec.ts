import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { ShelfPresence } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { NormalizedApp, StoreProvider } from '../src/store-providers/types';
import { obliterateQueues, pauseQueues } from './obliterate-queues';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';

const PRIMARY_ID = '1111111111';
const COMPETITOR_ID = '2222222222';
const EMPTY_ID = '6666666666';

const fixtureOf = (
  storeAppId: string,
  title: string,
  shelf: NormalizedApp['similarShelf'],
): NormalizedApp => ({
  store: Store.APP_STORE,
  storeAppId,
  title,
  description: 'Fixture description',
  iconUrl: 'https://example.com/icon.png',
  raw: { source: 'fixture' },
  searchable: true,
  similarShelf: shelf,
});

const fixtures = new Map<string, NormalizedApp>([
  [
    PRIMARY_ID,
    fixtureOf(PRIMARY_ID, 'Habit Tracker', {
      shelf: 'similarItems',
      items: [
        {
          storeAppId: COMPETITOR_ID,
          title: 'Streak Master',
          developer: 'Streaks Ltd',
          iconUrl: 'https://example.com/streak.png',
        },
        { storeAppId: '3333333333', title: 'Daily Goals' },
      ],
    }),
  ],
  [
    COMPETITOR_ID,
    fixtureOf(COMPETITOR_ID, 'Streak Master', {
      shelf: 'similarItemsDownloading',
      items: [
        { storeAppId: PRIMARY_ID, title: 'Habit Tracker' },
        { storeAppId: '4444444444', title: 'Momentum', developer: 'Flow Co' },
        { storeAppId: '5555555555', title: 'Chain' },
      ],
    }),
  ],
  [
    EMPTY_ID,
    fixtureOf(EMPTY_ID, 'Empty Shelf', {
      shelf: 'similarItems',
      items: [],
    }),
  ],
]);

const registry = {
  get: (store: Store): StoreProvider => ({
    store,
    getApp: (storeAppId: string) => {
      const fixture = fixtures.get(storeAppId);
      if (!fixture)
        return Promise.reject(new Error(`no fixture ${storeAppId}`));
      return Promise.resolve(fixture);
    },
    search: () => Promise.resolve([]),
    suggest: () => Promise.resolve([]),
    similar: () => Promise.resolve([]),
    topCharts: () => Promise.resolve([]),
    reviews: () => Promise.resolve([]),
    availability: () => Promise.resolve([]),
    developerApps: () => Promise.resolve([]),
  }),
};

describe('ShelfEntry capture (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(registry)
      .compile();
    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await pauseQueues(app);
    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    await obliterateQueues(app);
    await pauseQueues(app);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "ShelfEntry", "ShelfRead" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const entriesOf = async (hostStoreAppId: string) =>
    prisma.shelfEntry.findMany({
      where: { hostStoreAppId },
      orderBy: { position: 'asc' },
    });

  const readsOf = async (hostStoreAppId: string) =>
    prisma.shelfRead.findMany({ where: { hostStoreAppId } });

  it('writes the shelf rows of an import and an added competitor', async () => {
    const imported = (
      await api
        .post('/apps')
        .send({
          url: `https://apps.apple.com/us/app/habit-tracker/id${PRIMARY_ID}`,
        })
        .expect(201)
    ).body as { id: string };

    const primaryEntries = await entriesOf(PRIMARY_ID);
    expect(primaryEntries).toHaveLength(2);
    expect(
      primaryEntries.map(
        ({ listedStoreAppId, position, shelf, title }) =>
          `${position}:${listedStoreAppId}:${shelf}:${title}`,
      ),
    ).toEqual([
      `1:${COMPETITOR_ID}:similarItems:Streak Master`,
      '2:3333333333:similarItems:Daily Goals',
    ]);
    expect(primaryEntries[0]).toMatchObject({
      store: Store.APP_STORE,
      country: 'us',
      developer: 'Streaks Ltd',
      iconUrl: 'https://example.com/streak.png',
    });

    const primaryReads = await readsOf(PRIMARY_ID);
    expect(primaryReads).toHaveLength(1);
    expect(primaryReads[0]).toMatchObject({
      store: Store.APP_STORE,
      country: 'us',
      size: 2,
    });
    for (const entry of primaryEntries) {
      expect(entry.date.toISOString().slice(0, 10)).toBe(
        primaryReads[0].date.toISOString().slice(0, 10),
      );
      expect(entry.capturedAt.toISOString()).toBe(
        primaryReads[0].capturedAt.toISOString(),
      );
    }

    await api
      .post(`/apps/${imported.id}/competitors`)
      .send({
        url: `https://apps.apple.com/us/app/streak-master/id${COMPETITOR_ID}`,
      })
      .expect(201);

    const competitorEntries = await entriesOf(COMPETITOR_ID);
    expect(competitorEntries.map((entry) => entry.position)).toEqual([1, 2, 3]);
    expect(competitorEntries[0]).toMatchObject({
      listedStoreAppId: PRIMARY_ID,
      shelf: 'similarItemsDownloading',
      title: 'Habit Tracker',
    });
    const competitorReads = await readsOf(COMPETITOR_ID);
    expect(competitorReads).toHaveLength(1);
    expect(competitorReads[0].size).toBe(3);
    expect(await entriesOf(PRIMARY_ID)).toHaveLength(2);
  });

  it('replaces the rows of the day when the same page is captured again', async () => {
    const imported = (
      await api
        .post('/apps')
        .send({
          url: `https://apps.apple.com/us/app/habit-tracker/id${PRIMARY_ID}`,
        })
        .expect(201)
    ).body as { id: string };
    await api
      .post(`/apps/${imported.id}/competitors`)
      .send({
        url: `https://apps.apple.com/us/app/streak-master/id${COMPETITOR_ID}`,
      })
      .expect(201);

    fixtures.set(
      COMPETITOR_ID,
      fixtureOf(COMPETITOR_ID, 'Streak Master', {
        shelf: 'similarItems',
        items: [{ storeAppId: PRIMARY_ID, title: 'Habit Tracker' }],
      }),
    );
    const competitor = await prisma.app.findFirstOrThrow({
      where: { isCompetitor: true },
    });
    await api.post(`/apps/${competitor.id}/refresh`).expect(200);

    const replacements = await entriesOf(COMPETITOR_ID);
    expect(replacements).toHaveLength(1);
    expect(replacements[0]).toMatchObject({
      position: 1,
      shelf: 'similarItems',
      listedStoreAppId: PRIMARY_ID,
    });
    const refreshedReads = await readsOf(COMPETITOR_ID);
    expect(refreshedReads).toHaveLength(1);
    expect(refreshedReads[0].size).toBe(1);
    expect(await entriesOf(PRIMARY_ID)).toHaveLength(2);
  });

  it('answers a page captured through the real path as read at its latest capture', async () => {
    fixtures.set(
      COMPETITOR_ID,
      fixtureOf(COMPETITOR_ID, 'Streak Master', {
        shelf: 'similarItemsDownloading',
        items: [
          { storeAppId: PRIMARY_ID, title: 'Habit Tracker' },
          { storeAppId: '4444444444', title: 'Momentum', developer: 'Flow Co' },
          { storeAppId: '5555555555', title: 'Chain' },
        ],
      }),
    );
    const imported = (
      await api
        .post('/apps')
        .send({
          url: `https://apps.apple.com/us/app/habit-tracker/id${PRIMARY_ID}`,
        })
        .expect(201)
    ).body as { id: string };
    await api
      .post(`/apps/${imported.id}/competitors`)
      .send({
        url: `https://apps.apple.com/us/app/streak-master/id${COMPETITOR_ID}`,
      })
      .expect(201);

    const competitor = await prisma.app.findFirstOrThrow({
      where: { isCompetitor: true },
    });
    const snapshot = await prisma.appSnapshot.findFirstOrThrow({
      where: { appId: competitor.id, country: null, localization: null },
      orderBy: { capturedAt: 'desc' },
    });
    const read = await prisma.shelfRead.findFirstOrThrow({
      where: { hostStoreAppId: COMPETITOR_ID, country: 'us' },
    });
    expect(read.capturedAt.getTime()).toBe(snapshot.capturedAt.getTime());

    const response = await api
      .get(`/apps/${imported.id}/competitors/shelf-presence`)
      .expect(200);

    const presence = response.body as ShelfPresence;
    expect(presence.pagesRead).toBe(1);
    expect(presence.pages).toHaveLength(1);
    expect(presence.pages[0]).toMatchObject({
      storeAppId: COMPETITOR_ID,
      capturedOn: snapshot.capturedAt.toISOString().slice(0, 10),
      shelfSize: 3,
      position: 1,
    });
  });

  it('writes a read of size zero and no rows for an empty shelf', async () => {
    await api
      .post('/apps')
      .send({
        url: `https://apps.apple.com/us/app/empty-shelf/id${EMPTY_ID}`,
      })
      .expect(201);

    const entries = await entriesOf(EMPTY_ID);
    expect(entries).toHaveLength(0);
    const reads = await readsOf(EMPTY_ID);
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({
      store: Store.APP_STORE,
      country: 'us',
      size: 0,
    });
  });
});
