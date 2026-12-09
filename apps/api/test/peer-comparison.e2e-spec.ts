import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { ApiErrorEnvelope, PeerComparison } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { addDays, toDateKey } from '../src/analytics/days';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const OWN = 'com.own.app';
const TO = '2026-06-30';
const BASE = [OWN, 'p1', 'p2', 'p3', 'p4', 'p5', 'f1', 'f2', 'f3', 'f4'];
const DAYS = Array.from({ length: 10 }, (_, offset) =>
  addDays(new Date('2026-06-21T00:00:00.000Z'), offset),
);
const FALL_FROM = new Date('2026-06-27T00:00:00.000Z');

type ListOf = (keyword: number, day: Date) => readonly string[] | null;

const steady: ListOf = () => BASE;

const ownFall: ListOf = (keyword, day) =>
  keyword <= 8 && day >= FALL_FROM
    ? BASE.map((app) => (app === OWN ? `n${keyword}` : app))
    : BASE;

describe('Peer comparison (e2e)', () => {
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
      .useValue({
        get: () => {
          throw new Error('peer comparison must never touch a store');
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
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "SearchSourceEpoch" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seedApp = async (): Promise<string> => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: OWN,
        country: 'us',
        name: 'Own App',
      },
    });
    return created.id;
  };

  const addCompetitor = async (
    primaryId: string,
    storeAppId: string,
  ): Promise<string> => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId,
        country: 'us',
        name: `Competitor ${storeAppId}`,
        isCompetitor: true,
        primaryAppId: primaryId,
      },
    });
    return created.id;
  };

  const track = async (
    appId: string,
    count: number,
    country = 'us',
    offset = 0,
  ): Promise<string[]> => {
    const ids: string[] = [];
    for (let index = 1; index <= count; index += 1) {
      const keyword = await prisma.keyword.create({
        data: {
          text: `phrase ${index + offset}`,
          store: Store.GOOGLE_PLAY,
          country,
        },
      });
      await prisma.trackedKeyword.create({
        data: { appId, keywordId: keyword.id, source: 'MANUAL' },
      });
      ids.push(keyword.id);
    }
    return ids;
  };

  const check = (
    appId: string,
    keywordId: string,
    day: Date,
    resultCount = 10,
  ) =>
    prisma.keywordRanking.create({
      data: {
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId,
        date: day,
        position: 1,
        resultCount,
      },
    });

  const list = (
    keywordId: string,
    day: Date,
    apps: readonly string[],
    developers: Record<string, string> = {},
  ) =>
    prisma.serpEntry.createMany({
      data: apps.map((storeAppId, index) => ({
        keywordId,
        date: day,
        position: index + 1,
        storeAppId,
        title: `Title ${storeAppId}`,
        developer: developers[storeAppId] ?? `Dev ${storeAppId}`,
      })),
    });

  const seedLists = async (
    appId: string,
    keywordIds: readonly string[],
    listOf: ListOf,
    developers: Record<string, string> = {},
  ): Promise<void> => {
    for (const [index, keywordId] of keywordIds.entries()) {
      for (const day of DAYS) {
        const apps = listOf(index + 1, day);
        if (apps === null) continue;
        await check(appId, keywordId, day);
        await list(keywordId, day, apps, developers);
      }
    }
  };

  const compare = async (
    appId: string,
    query: Record<string, string> = {},
  ): Promise<PeerComparison> => {
    const res = await api
      .get(`/apps/${appId}/peer-comparison`)
      .query({ to: TO, ...query })
      .expect(200);
    return res.body as PeerComparison;
  };

  const reporterCase = async () => {
    const appId = await seedApp();
    const competitorId = await addCompetitor(appId, 'p1');
    const keywordIds = await track(appId, 20);
    await seedLists(appId, keywordIds, ownFall);
    return { appId, competitorId, keywordIds };
  };

  it("reads the reporter's case as the app's own fall", async () => {
    const { appId, competitorId } = await reporterCase();
    const body = await compare(appId);
    expect(body).toMatchObject({
      country: 'us',
      from: '2026-05-31',
      to: TO,
      status: 'ready',
      keywords: 20,
      live: 20,
      own: { share: 60, change: -40 },
      fellLikeYou: 0,
      searchChanges: [],
    });
    expect(body.pool).toMatchObject({ share: 100, change: 0 });
    expect(body.days[0].date).toBe('2026-06-21');
    expect(body.days).toHaveLength(10);
    expect(body.days.find(({ date }) => date === '2026-06-27')).toEqual({
      date: '2026-06-27',
      live: 20,
      own: 60,
      peers: 100,
      gained: 0,
      lost: 8,
    });
    expect(body.peers[0]).toEqual({
      storeAppId: 'p1',
      title: 'Title p1',
      iconUrl: null,
      competitorId,
      sameDeveloper: false,
      pooled: true,
      keywords: 20,
      share: 100,
      change: 0,
    });
    expect(body.peers.map(({ storeAppId }) => storeAppId)).not.toContain('n1');
  });

  it("never counts a list without the app's own check", async () => {
    const { appId } = await reporterCase();
    const baseline = await compare(appId);
    const unchecked = await track(appId, 5, 'us', 100);
    for (const keywordId of unchecked) {
      for (const day of DAYS.slice(-2)) {
        await list(keywordId, day, ['x1', 'x2', OWN]);
      }
    }
    const gated = await compare(appId);
    expect(gated).toEqual({ ...baseline, keywords: 25 });
  });

  it('keeps paused keywords in the comparison', async () => {
    const { appId, keywordIds } = await reporterCase();
    await prisma.trackedKeyword.updateMany({
      where: { appId, keywordId: { in: keywordIds.slice(0, 4) } },
      data: { active: false },
    });
    const body = await compare(appId);
    expect(body.own).toEqual({ share: 60, change: -40 });
    expect(body.keywords).toBe(20);
  });

  it('counts a confirmed empty list as a loss for everyone', async () => {
    const appId = await seedApp();
    const keywordIds = await track(appId, 20);
    await seedLists(appId, keywordIds, (keyword, day) =>
      keyword === 1 && toDateKey(day) === TO ? null : BASE,
    );
    await check(appId, keywordIds[0], new Date(`${TO}T00:00:00.000Z`), 0);
    const body = await compare(appId);
    expect(body.own).toEqual({ share: 95, change: -5 });
    expect(body.days.at(-1)).toMatchObject({ lost: 1, live: 20 });
    expect(body.pool).toMatchObject({ change: -5 });
    expect(body.peers.every(({ change }) => change === -5)).toBe(true);
  });

  it('leaves an app of the same developer out of the pool', async () => {
    const appId = await seedApp();
    const keywordIds = await track(appId, 20);
    await seedLists(appId, keywordIds, steady, { p2: `Dev ${OWN}` });
    const body = await compare(appId);
    const p2 = body.peers.find(({ storeAppId }) => storeAppId === 'p2');
    expect(p2).toMatchObject({ sameDeveloper: true, pooled: false });
    expect(body.pool?.peers).toBe(8);
  });

  it("finds the app's developer beyond the top 10", async () => {
    const appId = await seedApp();
    const keywordIds = await track(appId, 20);
    const withoutOwn = BASE.map((app) => (app === OWN ? 'x0' : app));
    await seedLists(appId, keywordIds, () => withoutOwn, { p2: 'Own Studio' });
    await prisma.serpEntry.createMany({
      data: [
        { keywordId: keywordIds[0], position: 40, developer: 'Own Studio' },
        { keywordId: keywordIds[1], position: 35, developer: null },
      ].map((row) => ({
        ...row,
        date: new Date(`${TO}T00:00:00.000Z`),
        storeAppId: OWN,
        title: `Title ${OWN}`,
      })),
    });
    const body = await compare(appId);
    const p2 = body.peers.find(({ storeAppId }) => storeAppId === 'p2');
    expect(p2).toMatchObject({ sameDeveloper: true, pooled: false });
  });

  it('answers thin under ten keywords', async () => {
    const appId = await seedApp();
    const keywordIds = await track(appId, 9);
    await seedLists(appId, keywordIds, steady);
    const body = await compare(appId);
    expect(body).toMatchObject({ status: 'thin', live: 9, days: [] });
  });

  it('answers noKeywords for a market without tracked keywords', async () => {
    const appId = await seedApp();
    await track(appId, 12);
    const body = await compare(appId, { country: 'de' });
    expect(body).toMatchObject({
      status: 'noKeywords',
      country: 'de',
      keywords: 0,
    });
  });

  it("names the search changes of the app's store only", async () => {
    const appId = await seedApp();
    await seedLists(appId, await track(appId, 12), steady);
    await prisma.searchSourceEpoch.createMany({
      data: [
        {
          store: Store.GOOGLE_PLAY,
          source: 'google_play:1:direct',
          firstSeenAt: new Date('2026-05-01T00:00:00.000Z'),
        },
        {
          store: Store.GOOGLE_PLAY,
          source: 'google_play:2:proxy',
          firstSeenAt: new Date('2026-06-25T10:00:00.000Z'),
        },
        {
          store: Store.APP_STORE,
          source: 'app_store:2:proxy',
          firstSeenAt: new Date('2026-06-26T10:00:00.000Z'),
        },
      ],
    });
    const body = await compare(appId);
    expect(body.searchChanges).toEqual([
      '2026-06-25',
      '2026-06-26',
      '2026-06-27',
      '2026-06-28',
    ]);
  });

  it('answers 400 for a competitor', async () => {
    const appId = await seedApp();
    const competitorId = await addCompetitor(appId, 'p1');
    const res = await api
      .get(`/apps/${competitorId}/peer-comparison`)
      .expect(400);
    expect((res.body as ApiErrorEnvelope).message).toContain('primary app');
  });

  it('answers 400 for a span over 90 days', async () => {
    const appId = await seedApp();
    const res = await api
      .get(`/apps/${appId}/peer-comparison`)
      .query({ from: '2026-03-31', to: TO })
      .expect(400);
    expect((res.body as ApiErrorEnvelope).message).toContain('90 days');
  });

  it('answers 400 for from after to', async () => {
    const appId = await seedApp();
    await api
      .get(`/apps/${appId}/peer-comparison`)
      .query({ from: '2026-07-01', to: TO })
      .expect(400);
  });

  it('answers 400 for a malformed country', async () => {
    const appId = await seedApp();
    await api
      .get(`/apps/${appId}/peer-comparison`)
      .query({ country: 'USA' })
      .expect(400);
  });

  it('answers 404 for an unknown app', async () => {
    await api.get('/apps/missing-app/peer-comparison').expect(404);
  });

  it('writes nothing', async () => {
    const { appId } = await reporterCase();
    const counts = () =>
      Promise.all([
        prisma.serpEntry.count(),
        prisma.keywordRanking.count(),
        prisma.actionItem.count(),
        prisma.alertEvent.count(),
      ]);
    const before = await counts();
    await compare(appId);
    expect(await counts()).toEqual(before);
  });
});
