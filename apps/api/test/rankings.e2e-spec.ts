import { execSync } from 'child_process';
import { join } from 'path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  AlertBatchPayload,
  ApiErrorEnvelope,
  RankingSeries,
  SerpEntrantPayload,
  SerpMovers,
} from '@asobeast/shared';
import { Queue } from 'bullmq';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AlertFlushService } from '../src/alerts/alert-flush.service';
import { asWorkspace } from './helpers/tenancy';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, pauseQueues } from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { DeliverAlertPayload, QUEUES } from '../src/jobs/jobs.types';
import { RankingsService } from '../src/rankings/rankings.service';
import { IMPLAUSIBLE_LOOKBACK_DAYS } from '../src/store-providers/result-plausibility';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { SearchItem, StoreProvider } from '../src/store-providers/types';

function utcMidnight(offsetDays: number): Date {
  const now = new Date();
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  date.setUTCDate(date.getUTCDate() - offsetDays);
  return date;
}

describe('RankingsController serp-movers (e2e)', () => {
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
    }).compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();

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
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('returns a 404 envelope for an unknown app id', async () => {
    const response = await api.get('/apps/missing/serp-movers').expect(404);

    const body = response.body as ApiErrorEnvelope;
    expect(body.statusCode).toBe(404);
    expect(body.path).toBe('/apps/missing/serp-movers');
    expect(typeof body.message).toBe('string');
  });

  describe('the ranking history window', () => {
    async function appId(): Promise<string> {
      const app = await prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.APP_STORE,
          storeAppId: 'history-store',
          country: 'us',
          name: 'History',
        },
      });
      return app.id;
    }

    it.each([
      ['a start that is not on the calendar', 'from=2026-09-31'],
      ['an end before the start', 'from=2026-09-15&to=2026-09-01'],
    ])('refuses %s', async (_case, query) => {
      await api.get(`/apps/${await appId()}/rankings?${query}`).expect(400);
    });

    it('refuses a country that is not a storefront code', async () => {
      await api.get(`/apps/${await appId()}/rankings?country=usa`).expect(400);
    });

    it('keeps only the tracked keywords of the requested country', async () => {
      const id = await appId();
      const date = utcMidnight(1);
      for (const country of ['us', 'gb']) {
        const keyword = await prisma.keyword.create({
          data: { text: `habit ${country}`, store: Store.APP_STORE, country },
        });
        await prisma.trackedKeyword.create({
          data: {
            appId: id,
            keywordId: keyword.id,
            source: 'MANUAL',
            active: true,
          },
        });
        await prisma.keywordRanking.create({
          data: {
            appId: id,
            workspaceId: DEFAULT_WORKSPACE_ID,
            keywordId: keyword.id,
            date,
            position: 4,
          },
        });
      }

      const filtered = await api
        .get(`/apps/${id}/rankings?country=gb`)
        .expect(200);
      const everyMarket = await api.get(`/apps/${id}/rankings`).expect(200);

      const body = filtered.body as RankingSeries;
      expect(body.series.map((entry) => entry.country)).toEqual(['gb']);
      expect(body.series[0].points).toHaveLength(1);
      expect((everyMarket.body as RankingSeries).series).toHaveLength(2);
    });

    it('returns paused keywords only when asked to', async () => {
      const id = await appId();
      const keyword = await prisma.keyword.create({
        data: { text: 'habit paused', store: Store.APP_STORE, country: 'us' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: false,
        },
      });

      const plain = await api.get(`/apps/${id}/rankings`).expect(200);
      const withoutPaused = await api
        .get(`/apps/${id}/rankings?includePaused=false`)
        .expect(200);
      const withPaused = await api
        .get(`/apps/${id}/rankings?includePaused=true`)
        .expect(200);
      await api.get(`/apps/${id}/rankings?includePaused=yes`).expect(400);

      expect((plain.body as RankingSeries).series).toHaveLength(0);
      expect((withoutPaused.body as RankingSeries).series).toHaveLength(0);
      expect(
        (withPaused.body as RankingSeries).series.map((e) => e.keywordId),
      ).toEqual([keyword.id]);
    });

    it('returns only the checks of a paused keyword inside the requested market window', async () => {
      const id = await appId();
      const keyword = await prisma.keyword.create({
        data: { text: 'habit window', store: Store.APP_STORE, country: 'gb' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: false,
        },
      });
      for (const [daysAgo, position] of [
        [40, 30],
        [20, 12],
      ]) {
        await prisma.keywordRanking.create({
          data: {
            appId: id,
            workspaceId: DEFAULT_WORKSPACE_ID,
            keywordId: keyword.id,
            date: utcMidnight(daysAgo),
            position,
          },
        });
      }
      const from = utcMidnight(29).toISOString().slice(0, 10);
      const to = utcMidnight(0).toISOString().slice(0, 10);

      const response = await api
        .get(
          `/apps/${id}/rankings?from=${from}&to=${to}&country=gb&includePaused=true`,
        )
        .expect(200);

      const { series } = response.body as RankingSeries;
      expect(series.map((entry) => entry.keywordId)).toEqual([keyword.id]);
      expect(series[0].points.map((point) => point.position)).toEqual([12]);
    });

    it('accepts a timestamp start with a date end', async () => {
      await api
        .get(
          `/apps/${await appId()}/rankings?from=2026-09-01T00:00:00Z&to=2026-09-15`,
        )
        .expect(200);
    });
  });

  it('lists entrants excluding the first day and annotates known apps', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'self-store',
        country: 'us',
        name: 'You',
      },
    });
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'rival-store',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: you.id,
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });

    const day1 = utcMidnight(1);
    const day2 = utcMidnight(0);
    await prisma.serpEntry.createMany({
      data: [
        {
          keywordId: keyword.id,
          date: day1,
          position: 1,
          storeAppId: 'self-store',
          title: 'You',
        },
        {
          keywordId: keyword.id,
          date: day2,
          position: 1,
          storeAppId: 'self-store',
          title: 'You',
        },
        {
          keywordId: keyword.id,
          date: day2,
          position: 2,
          storeAppId: 'rival-store',
          title: 'Rival',
        },
        {
          keywordId: keyword.id,
          date: day2,
          position: 3,
          storeAppId: 'stranger-store',
          title: 'Stranger',
        },
      ],
    });

    const response = await api
      .get(`/apps/${you.id}/serp-movers?days=30`)
      .expect(200);

    const body = response.body as SerpMovers;
    expect(body.windowDays).toBe(30);
    expect(body.items).toHaveLength(2);
    expect(body.items.map((item) => item.storeAppId)).toEqual([
      'rival-store',
      'stranger-store',
    ]);
    expect(body.items[0]).toMatchObject({
      date: day2.toISOString().slice(0, 10),
      position: 2,
      appId: rival.id,
      isCompetitor: true,
      text: 'habit tracker',
    });
    expect(body.items[1]).toMatchObject({
      appId: null,
      isCompetitor: false,
    });
  });

  it('answers the newest movers when more apps entered than a statement takes parameters', async () => {
    const keywords = 120;
    const days = 30;
    const newestDay = utcMidnight(0).toISOString().slice(0, 10);
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'self-store',
        country: 'us',
        name: 'You',
      },
    });
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'rival-store',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: you.id,
      },
    });
    await prisma.$executeRaw`
      INSERT INTO "Keyword" ("id", "text", "store", "country")
      SELECT 'mover-' || k, 'phrase ' || k, 'APP_STORE', 'us'
      FROM generate_series(1, ${keywords}::int) k`;
    await prisma.$executeRaw`
      INSERT INTO "TrackedKeyword" ("appId", "keywordId", "source")
      SELECT ${you.id}, 'mover-' || k, 'MANUAL'
      FROM generate_series(1, ${keywords}::int) k`;
    await prisma.$executeRaw`
      INSERT INTO "SerpEntry"
        ("keywordId", "date", "position", "storeAppId", "title")
      SELECT 'mover-' || k, ${newestDay}::date - d, p,
             CASE WHEN d = 0 AND p = 1 THEN 'rival-store'
                  ELSE 'entrant-' || k || '-' || d || '-' || p END, 'Entrant'
      FROM generate_series(1, ${keywords}::int) k,
           generate_series(0, ${days}::int) d,
           generate_series(1, 10) p`;

    const response = await api
      .get(`/apps/${you.id}/serp-movers?days=${days}`)
      .expect(200);

    const { items } = response.body as SerpMovers;
    expect(items).toHaveLength(50);
    for (const item of items) {
      expect(item).toMatchObject({
        date: newestDay,
        position: 1,
        storeAppId: 'rival-store',
        appId: rival.id,
        isCompetitor: true,
      });
    }
  });

  it('leaves entrants below the top 10 out of serp movers', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'self-store',
        country: 'us',
        name: 'You',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    const topTen = (date: Date) =>
      Array.from({ length: 10 }, (_, index) => ({
        keywordId: keyword.id,
        date,
        position: index + 1,
        storeAppId: `top-${index + 1}`,
        title: `Top ${index + 1}`,
      }));
    await prisma.serpEntry.createMany({
      data: [
        ...topTen(utcMidnight(1)),
        ...topTen(utcMidnight(0)),
        {
          keywordId: keyword.id,
          date: utcMidnight(0),
          position: 11,
          storeAppId: 'deep-app',
          title: 'Deep',
        },
      ],
    });

    const response = await api
      .get(`/apps/${you.id}/serp-movers?days=7`)
      .expect(200);

    const body = response.body as SerpMovers;
    expect(body.items.map((item) => item.storeAppId)).not.toContain('deep-app');
  });

  it('scopes entrants to one market when the query names a country', async () => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'self-store',
        country: 'us',
        name: 'You',
      },
    });
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'london-store',
        country: 'gb',
        name: 'Londoner',
        isCompetitor: true,
        primaryAppId: you.id,
      },
    });
    const home = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'us' },
    });
    const british = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'gb' },
    });
    await prisma.trackedKeyword.createMany({
      data: [
        { appId: you.id, keywordId: home.id, source: 'MANUAL', active: true },
        {
          appId: you.id,
          keywordId: british.id,
          source: 'MANUAL',
          active: true,
        },
      ],
    });

    const day1 = utcMidnight(1);
    const day2 = utcMidnight(0);
    await prisma.serpEntry.createMany({
      data: [
        {
          keywordId: home.id,
          date: day1,
          position: 1,
          storeAppId: 'self-store',
          title: 'You',
        },
        {
          keywordId: home.id,
          date: day2,
          position: 2,
          storeAppId: 'stranger-store',
          title: 'Stranger',
        },
        {
          keywordId: british.id,
          date: day1,
          position: 1,
          storeAppId: 'self-store',
          title: 'You',
        },
        {
          keywordId: british.id,
          date: day2,
          position: 2,
          storeAppId: 'london-store',
          title: 'Londoner',
        },
      ],
    });

    const scoped = await api
      .get(`/apps/${you.id}/serp-movers?days=30&country=gb`)
      .expect(200);

    const scopedBody = scoped.body as SerpMovers;
    expect(scopedBody.items).toHaveLength(1);
    expect(scopedBody.items[0]).toMatchObject({
      storeAppId: 'london-store',
      appId: rival.id,
      isCompetitor: true,
    });

    const every = await api
      .get(`/apps/${you.id}/serp-movers?days=30`)
      .expect(200);

    const everyItems = (every.body as SerpMovers).items;
    expect(everyItems.map((item) => item.storeAppId).sort()).toEqual([
      'london-store',
      'stranger-store',
    ]);
    expect(
      everyItems.find((item) => item.storeAppId === 'london-store'),
    ).toMatchObject({ appId: rival.id, isCompetitor: true });
  });
});

describe('RankingsService serp entrant alerts (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let rankings: RankingsService;
  let alertsQueue: Queue;

  const SERP: SearchItem[] = [
    { storeAppId: 'self-store', title: 'You' },
    { storeAppId: 'newcomer-store', title: 'Newcomer' },
  ];

  const registry = {
    get: (): StoreProvider =>
      ({ search: () => Promise.resolve(SERP) }) as unknown as StoreProvider,
  };

  const seedKeyword = async (): Promise<string> => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'self-store',
        country: 'us',
        name: 'You',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    return keyword.id;
  };

  const outboxEntrants = (): Promise<{ payload: unknown }[]> =>
    prisma.alertEvent.findMany({
      where: { event: 'serp.entrant' },
      select: { payload: true },
    });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(registry)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    rankings = app.get(RankingsService);
    alertsQueue = app.get<Queue>(getQueueToken(QUEUES.ALERTS), {
      strict: false,
    });
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await alertsQueue.drain(true);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "Webhook", "AlertEvent" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await obliterateQueues(app);
    await app.close();
  });

  it('collects nothing on the first ever capture', async () => {
    const keywordId = await seedKeyword();

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect(await outboxEntrants()).toHaveLength(0);
  });

  it('collects one entrant outbox row for the day', async () => {
    const keywordId = await seedKeyword();
    await prisma.serpEntry.create({
      data: {
        keywordId,
        date: utcMidnight(1),
        position: 1,
        storeAppId: 'self-store',
        title: 'You',
      },
    });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const rows = await outboxEntrants();
    expect(rows).toHaveLength(1);
    expect((rows[0].payload as SerpEntrantPayload).entrants).toEqual([
      {
        position: 2,
        storeAppId: 'newcomer-store',
        title: 'Newcomer',
        appId: null,
        isCompetitor: false,
      },
    ]);
  });
});

describe('RankingsService milestone alerts (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let rankings: RankingsService;
  let flush: AlertFlushService;
  let results: SearchItem[] = [];

  const registry = {
    get: (): StoreProvider =>
      ({
        search: () => Promise.resolve(results),
      }) as unknown as StoreProvider,
  };

  const seed = async (): Promise<{
    you: string;
    rival: string;
    keywordId: string;
  }> => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'self-store',
        country: 'us',
        name: 'You',
      },
    });
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'rival-store',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: you.id,
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    return { you: you.id, rival: rival.id, keywordId: keyword.id };
  };

  const serpAt = (placements: Record<string, number>): SearchItem[] =>
    Array.from({ length: 40 }, (_, index) => {
      const hit = Object.keys(placements).find(
        (storeAppId) => placements[storeAppId] === index + 1,
      );
      const storeAppId = hit ?? `filler-${index + 1}`;
      return { storeAppId, title: storeAppId };
    });

  const rankedOn = (
    appId: string,
    keywordId: string,
    daysAgo: number,
    position: number | null,
  ) =>
    prisma.keywordRanking.create({
      data: {
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId,
        date: utcMidnight(daysAgo),
        position,
      },
    });

  const outbox = async () =>
    new Map(
      (
        await prisma.alertEvent.findMany({
          select: { event: true, appId: true, dedupeKey: true, payload: true },
        })
      ).map((row) => [row.event, row]),
    );

  const today = (): string => utcMidnight(0).toISOString().slice(0, 10);

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(registry)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = testDb();
    rankings = app.get(RankingsService);
    flush = app.get(AlertFlushService);
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await obliterateQueues(app);
    await pauseQueues(app);
    results = [];
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "Webhook", "AlertEvent" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await obliterateQueues(app);
    await app.close();
  });

  it('collects a milestone beside the rank improvement', async () => {
    const { you, keywordId } = await seed();
    await rankedOn(you, keywordId, 1, 14);
    results = serpAt({ 'self-store': 8 });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const rows = await outbox();
    expect([...rows.keys()].sort()).toEqual([
      'rank.improved',
      'rank.milestone',
    ]);
    expect(rows.get('rank.improved')?.dedupeKey).toBe(
      `rank:${you}:${keywordId}:${today()}`,
    );
    expect(rows.get('rank.milestone')).toMatchObject({
      appId: you,
      dedupeKey: `milestone:${you}:${keywordId}:${today()}`,
      payload: {
        app: { id: you, name: 'You' },
        tier: 10,
        direction: 'entered',
        from: 14,
        to: 8,
      },
    });
  });

  it('collects a first ranking instead of a milestone', async () => {
    const { you, keywordId } = await seed();
    await rankedOn(you, keywordId, 1, null);
    results = serpAt({ 'self-store': 8 });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const rows = await outbox();
    expect([...rows.keys()].sort()).toEqual(['rank.first', 'rank.improved']);
    expect(rows.get('rank.first')).toMatchObject({
      dedupeKey: `first:${you}:${keywordId}:${today()}`,
      payload: { position: 8 },
    });
  });

  it('collects a milestone when the app ranked before the previous check', async () => {
    const { you, keywordId } = await seed();
    await rankedOn(you, keywordId, 3, 50);
    await rankedOn(you, keywordId, 1, null);
    results = serpAt({ 'self-store': 8 });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect([...(await outbox()).keys()].sort()).toEqual([
      'rank.improved',
      'rank.milestone',
    ]);
  });

  it('collects an overtake keyed on the owned app', async () => {
    const { you, rival, keywordId } = await seed();
    await rankedOn(you, keywordId, 1, 5);
    await rankedOn(rival, keywordId, 1, 9);
    results = serpAt({ 'self-store': 6, 'rival-store': 4 });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const rows = await outbox();
    expect([...rows.keys()]).toEqual(['rank.overtaken']);
    expect(rows.get('rank.overtaken')).toMatchObject({
      appId: you,
      dedupeKey: `overtaken:${you}:${keywordId}:${rival}:${today()}`,
      payload: {
        competitor: { id: rival, name: 'Rival', from: 9, to: 4 },
        from: 5,
        to: 6,
      },
    });
    expect(await prisma.alertEvent.count({ where: { appId: rival } })).toBe(0);
  });

  it('collects nothing on the first ever capture', async () => {
    const { keywordId } = await seed();
    results = serpAt({ 'self-store': 2, 'rival-store': 1 });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect((await outbox()).size).toBe(0);
  });

  it('delivers a milestone only to the channel that lists it', async () => {
    const { you, keywordId } = await seed();
    await rankedOn(you, keywordId, 1, 14);
    const milestones = await prisma.webhook.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        url: 'https://hooks.example.com/milestones',
        events: ['rank.milestone'],
      },
    });
    await prisma.webhook.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        url: 'https://hooks.example.com/reviews',
        events: ['review.negative'],
      },
    });
    results = serpAt({ 'self-store': 8 });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));
    await asWorkspace(app, () => flush.flush());

    const queue = app.get<Queue<DeliverAlertPayload>>(
      getQueueToken(QUEUES.ALERTS),
      { strict: false },
    );
    const jobs = await queue.getJobs([
      'wait',
      'paused',
      'delayed',
      'waiting-children',
    ]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].data.webhookId).toBe(milestones.id);
    const batch = jobs[0].data.payload as AlertBatchPayload;
    expect(batch.scope).toBe('owned_apps');
    expect(batch.events.map((payload) => payload.event)).toEqual([
      'rank.milestone',
    ]);
    expect(batch.apps[0].rankMilestones).toEqual([
      expect.objectContaining({ tier: 10, direction: 'entered' }),
    ]);
  });
});

describe('RankingsService result counts (e2e)', () => {
  jest.setTimeout(60_000);

  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let rankings: RankingsService;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let results: SearchItem[] = [];
  let answers: (SearchItem[] | Error)[] = [];
  let calls = 0;

  const registry = {
    get: (): StoreProvider =>
      ({
        search: () => {
          calls += 1;
          const next = answers.shift();
          if (next === undefined) return Promise.resolve(results);
          return next instanceof Error
            ? Promise.reject(next)
            : Promise.resolve(next);
        },
      }) as unknown as StoreProvider,
  };

  const seed = async (): Promise<{ you: string; keywordId: string }> => {
    const you = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'self-store',
        country: 'us',
        name: 'You',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: you.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    return { you: you.id, keywordId: keyword.id };
  };

  const staleRank = (keywordId: string) =>
    prisma.serpEntry.create({
      data: {
        keywordId,
        date: utcMidnight(IMPLAUSIBLE_LOOKBACK_DAYS + 1),
        position: 1,
        storeAppId: 'self-store',
        title: 'You',
      },
    });

  const rankedOn = (
    appId: string,
    workspaceId: string,
    keywordId: string,
    position: number | null,
  ) =>
    prisma.keywordRanking.create({
      data: {
        appId,
        workspaceId,
        keywordId,
        date: utcMidnight(0),
        position,
      },
    });

  const today = (): string => utcMidnight(0).toISOString().slice(0, 10);

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(registry)
      .compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();

    prisma = testDb();
    rankings = app.get(RankingsService);
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    results = [];
    answers = [];
    calls = 0;
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "Webhook", "AlertEvent" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('returns the listed count of an empty search beside the depth', async () => {
    const { you, keywordId } = await seed();

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series).toHaveLength(1);
    expect(series[0].points).toEqual([
      { date: today(), position: null, depth: 200, resultCount: 0 },
    ]);
  });

  it('stores the retried results of a phrase never captured before', async () => {
    const { you, keywordId } = await seed();
    const retried = Array.from({ length: 30 }, (_, index) => ({
      storeAppId: index === 2 ? 'self-store' : `other-${index}`,
      title: `App ${index}`,
    }));
    answers = [[], retried];

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series[0].points).toEqual([
      { date: today(), position: 3, depth: 30, resultCount: 30 },
    ]);
  });

  it('leaves the count unknown when the retries of a first empty answer fail', async () => {
    const { you, keywordId } = await seed();
    answers = [
      [],
      new Error('store refused'),
      new Error('store refused'),
      new Error('store refused'),
    ];

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series[0].points).toEqual([
      { date: today(), position: null, depth: 200, resultCount: null },
    ]);
  });

  it('confirms a stale empty answer once before it records zero', async () => {
    const { you, keywordId } = await seed();
    await staleRank(keywordId);

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect(calls).toBe(2);
    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series[0].points).toEqual([
      { date: today(), position: null, depth: 200, resultCount: 0 },
    ]);
  });

  it('stores the retried results of a stale empty answer', async () => {
    const { you, keywordId } = await seed();
    await staleRank(keywordId);
    const retried = Array.from({ length: 30 }, (_, index) => ({
      storeAppId: index === 2 ? 'self-store' : `other-${index}`,
      title: `App ${index}`,
    }));
    answers = [[], retried];

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series[0].points).toEqual([
      { date: today(), position: 3, depth: 30, resultCount: 30 },
    ]);
  });

  it('leaves the count unknown when the retries of a stale empty answer fail', async () => {
    const { you, keywordId } = await seed();
    await staleRank(keywordId);
    answers = [
      [],
      new Error('store refused'),
      new Error('store refused'),
      new Error('store refused'),
    ];

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series[0].points).toEqual([
      { date: today(), position: null, depth: 200, resultCount: null },
    ]);
  });

  it('serves one search to a second workspace with the same count', async () => {
    const { you, keywordId } = await seed();
    const theirs = await prisma.workspace.create({ data: { name: 'Theirs' } });
    const other = await prisma.app.create({
      data: {
        workspaceId: theirs.id,
        store: Store.APP_STORE,
        storeAppId: 'other-store',
        country: 'us',
        name: 'Other',
      },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: other.id,
        keywordId,
        source: 'MANUAL',
        active: true,
      },
    });

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const own = (response.body as RankingSeries).series[0].points[0];
    const shared = await asWorkspace(
      app,
      () => rankings.history(other.id, {}),
      theirs.id,
    );
    expect(shared.series[0].points[0]).toEqual({
      date: today(),
      position: null,
      depth: 200,
      resultCount: 0,
    });
    expect(own).toEqual(shared.series[0].points[0]);
  });

  it('searches again before it stores an app found the day before as not found', async () => {
    const { you, keywordId } = await seed();
    await prisma.keywordRanking.create({
      data: {
        appId: you,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId,
        date: utcMidnight(1),
        position: 1,
      },
    });
    const listed = (withYou: boolean) =>
      Array.from({ length: 30 }, (_, index) => ({
        storeAppId: withYou && index === 0 ? 'self-store' : `other-${index}`,
        title: `App ${index}`,
      }));
    answers = [listed(false), listed(true)];

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect(calls).toBe(2);
    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series[0].points.at(-1)).toEqual({
      date: today(),
      position: 1,
      depth: 30,
      resultCount: 30,
    });
  });

  it('searches once when the app was last found two days before', async () => {
    const { you, keywordId } = await seed();
    await prisma.keywordRanking.create({
      data: {
        appId: you,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId,
        date: utcMidnight(2),
        position: 1,
      },
    });
    results = Array.from({ length: 30 }, (_, index) => ({
      storeAppId: `other-${index}`,
      title: `App ${index}`,
    }));

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect(calls).toBe(1);
    const stored = await prisma.keywordRanking.findUniqueOrThrow({
      where: {
        appId_keywordId_date: { appId: you, keywordId, date: utcMidnight(0) },
      },
    });
    expect(stored).toMatchObject({ position: null, resultCount: 30 });
  });

  it('searches again for a competitor found the day before and stores it', async () => {
    const { you, keywordId } = await seed();
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'rival-store',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: you,
      },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: rival.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId,
        date: utcMidnight(1),
        position: 5,
      },
    });
    const listed = (withRival: boolean) =>
      Array.from({ length: 30 }, (_, index) => ({
        storeAppId: withRival && index === 4 ? 'rival-store' : `other-${index}`,
        title: `App ${index}`,
      }));
    answers = [listed(false), listed(true)];

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect(calls).toBe(2);
    const stored = await prisma.keywordRanking.findUniqueOrThrow({
      where: {
        appId_keywordId_date: {
          appId: rival.id,
          keywordId,
          date: utcMidnight(0),
        },
      },
    });
    expect(stored.position).toBe(5);
  });

  it('keeps the not found when the second answer leaves the app out too', async () => {
    const { you, keywordId } = await seed();
    await prisma.keywordRanking.create({
      data: {
        appId: you,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId,
        date: utcMidnight(1),
        position: 3,
      },
    });
    results = Array.from({ length: 30 }, (_, index) => ({
      storeAppId: `other-${index}`,
      title: `App ${index}`,
    }));

    await asWorkspace(app, () => rankings.checkKeyword(keywordId));

    expect(calls).toBe(2);
    const stored = await prisma.keywordRanking.findUniqueOrThrow({
      where: {
        appId_keywordId_date: { appId: you, keywordId, date: utcMidnight(0) },
      },
    });
    expect(stored).toMatchObject({ position: null, resultCount: 30 });
  });

  it('returns no count for a row that predates the field', async () => {
    const { you, keywordId } = await seed();
    await rankedOn(you, DEFAULT_WORKSPACE_ID, keywordId, null);

    const response = await api.get(`/apps/${you}/rankings`).expect(200);
    const { series } = response.body as RankingSeries;
    expect(series[0].points).toEqual([
      { date: today(), position: null, depth: 200, resultCount: null },
    ]);
  });
});
