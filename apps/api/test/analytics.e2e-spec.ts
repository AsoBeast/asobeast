import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  ApiErrorEnvelope,
  AppSummary,
  CURRENT_FORMULA_VERSIONS,
  PortfolioInsights,
  PortfolioHistory,
  PortfolioSummary,
  RankDistributionHistory,
  RatingsHistory,
  TrackedKeywordItem,
  VisibilityHistory,
  setupSummary,
  visibility,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  emptyStar,
  starCountsOf,
} from '../src/store-providers/star-counts.fixture';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { formatEmail } from '../src/alerts/email-format';
import { addDays, utcToday } from '../src/analytics/days';
import { ShareOfVoiceService } from '../src/analytics/share-of-voice.service';
import { DigestService } from '../src/analytics/digest.service';
import { KeywordsService } from '../src/keywords/keywords.service';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { asWorkspace } from './helpers/tenancy';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { OPPORTUNITY_MIN_RELEVANCE } from '../src/scoring/opportunity';

const D0 = new Date('2026-06-30T00:00:00.000Z');
const D7 = new Date('2026-06-23T00:00:00.000Z');

interface Seeded {
  keywordId: string;
  text: string;
  ranks: Array<{ date: Date; position: number | null }>;
  traffic: number;
  difficulty: number;
}

describe('AnalyticsController (e2e)', () => {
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
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seed = async (): Promise<string> => {
    const app = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '1234567890',
        country: 'us',
        name: 'Habit Tracker',
      },
    });

    await prisma.appSnapshot.create({
      data: {
        appId: app.id,
        title: 'Habit Tracker',
        subtitle: 'Daily streak counter',
        description: 'Build habits every day',
        raw: {},
        capturedAt: D0,
      },
    });

    const keywords: Seeded[] = [
      {
        keywordId: '',
        text: 'habit tracker',
        traffic: 8,
        difficulty: 3,
        ranks: [
          { date: D7, position: 24 },
          { date: D0, position: 11 },
        ],
      },
      {
        keywordId: '',
        text: 'streak app',
        traffic: 5,
        difficulty: 4,
        ranks: [
          { date: D7, position: 6 },
          { date: D0, position: 14 },
        ],
      },
      {
        keywordId: '',
        text: 'daily goals',
        traffic: 8,
        difficulty: 2,
        ranks: [],
      },
      {
        keywordId: '',
        text: 'habit',
        traffic: 9,
        difficulty: 5,
        ranks: [
          { date: D7, position: 2 },
          { date: D0, position: 1 },
        ],
      },
    ];

    for (const kw of keywords) {
      const keyword = await prisma.keyword.create({
        data: { text: kw.text, store: Store.APP_STORE, country: 'us' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: app.id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: true,
        },
      });
      await prisma.keywordMetric.create({
        data: {
          keywordId: keyword.id,
          date: D7,
          traffic: kw.traffic,
          difficulty: kw.difficulty,
          formulaVersion: CURRENT_FORMULA_VERSIONS.APP_STORE,
        },
      });
      for (const rank of kw.ranks) {
        await prisma.keywordRanking.create({
          data: {
            appId: app.id,
            workspaceId: DEFAULT_WORKSPACE_ID,
            keywordId: keyword.id,
            date: rank.date,
            position: rank.position,
            depth: 100,
          },
        });
      }
    }

    return app.id;
  };

  const seedLinkedPair = async (): Promise<{
    id: string;
    group: string;
    play: string;
  }> => {
    const id = await seed();
    const group = await prisma.appGroup.create({
      data: { workspaceId: DEFAULT_WORKSPACE_ID, name: 'Habit' },
    });
    const play = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.habit.tracker',
        country: 'us',
        name: 'Habit Tracker',
        groupId: group.id,
      },
    });
    await prisma.app.update({ where: { id }, data: { groupId: group.id } });

    const keyword = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.GOOGLE_PLAY, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: play.id,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
      },
    });
    await prisma.keywordMetric.create({
      data: { keywordId: keyword.id, date: D7, traffic: 8, difficulty: 3 },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: play.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: keyword.id,
        date: D0,
        position: 1,
        depth: 100,
      },
    });

    return { id, group: group.id, play: play.id };
  };

  const seedGermanMarket = async (appId: string): Promise<void> => {
    const keyword = await prisma.keyword.create({
      data: { text: 'gewohnheiten', store: Store.APP_STORE, country: 'de' },
    });
    await prisma.trackedKeyword.create({
      data: { appId, keywordId: keyword.id, source: 'MANUAL', active: true },
    });
    await prisma.keywordMetric.create({
      data: {
        keywordId: keyword.id,
        date: D7,
        traffic: 10,
        difficulty: 3,
        formulaVersion: CURRENT_FORMULA_VERSIONS.APP_STORE,
      },
    });
    await prisma.keywordRanking.create({
      data: {
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: keyword.id,
        date: D7,
        position: 3,
        depth: 100,
      },
    });
  };

  it('computes every summary block from seeded rows', async () => {
    const id = await seed();

    const response = await api.get(`/apps/${id}/summary`).expect(200);
    const summary = response.body as AppSummary;

    expect(summary.visibility.current).toBeCloseTo(41.7, 1);
    expect(summary.visibility.delta7d).toBeCloseTo(11.1, 1);
    expect(summary.visibility.delta30d).toBeNull();

    expect(summary.rankDistribution).toEqual({
      top1: 1,
      top3: 1,
      top10: 1,
      top50: 3,
      beyond: 0,
      unranked: 1,
    });

    expect(summary.movers.up[0]).toMatchObject({
      text: 'habit tracker',
      from: 24,
      to: 11,
    });
    expect(summary.movers.down[0]).toMatchObject({
      text: 'streak app',
      from: 6,
      to: 14,
    });

    expect(summary.coverage.inTitle).toBe(2);
    expect(summary.coverage.inSubtitle).toBe(0);
    expect(summary.coverage.inDescription).toBe(0);
    expect(
      summary.coverage.uncoveredHighOpportunity.map((item) => item.text),
    ).toContain('daily goals');

    expect(summary.trackedKeywords).toBe(4);
    expect(summary.competitors).toBe(0);
    expect(summary.lastRefreshAt).toBe(D0.toISOString());
  });

  it('carries the result counts of both compared rankings on the movers', async () => {
    const id = await seed();
    const counted = await prisma.keyword.create({
      data: { text: 'counted habit', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: counted.id,
        source: 'MANUAL',
        active: true,
      },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: counted.id,
        date: D7,
        position: 40,
        depth: 100,
        resultCount: 30,
      },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: counted.id,
        date: D0,
        position: 3,
        depth: 100,
        resultCount: 45,
      },
    });
    const uncounted = await prisma.keyword.create({
      data: { text: 'uncounted habit', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: uncounted.id,
        source: 'MANUAL',
        active: true,
      },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: uncounted.id,
        date: D7,
        position: 30,
        depth: 100,
      },
    });
    await prisma.keywordRanking.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: uncounted.id,
        date: D0,
        position: 20,
        depth: 100,
      },
    });

    const response = await api.get(`/apps/${id}/summary`).expect(200);
    const summary = response.body as AppSummary;

    expect(summary.movers.up).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          text: 'counted habit',
          from: 40,
          fromResultCount: 30,
          to: 3,
          toResultCount: 45,
        }),
        expect.objectContaining({
          text: 'uncounted habit',
          from: 30,
          fromResultCount: null,
          to: 20,
          toResultCount: null,
        }),
      ]),
    );
  });

  interface RivalCheck {
    text: string;
    date: Date;
    position: number | null;
    country?: string;
  }

  const addRival = async (
    primaryId: string,
    checks: RivalCheck[],
    storeAppId = 'rival-1',
  ): Promise<string> => {
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId,
        country: 'us',
        name: `Rival ${storeAppId}`,
        isCompetitor: true,
        primaryAppId: primaryId,
      },
    });
    for (const check of checks) {
      const keyword = await prisma.keyword.findFirstOrThrow({
        where: { text: check.text, country: check.country ?? 'us' },
      });
      await prisma.keywordRanking.create({
        data: {
          appId: rival.id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId: keyword.id,
          date: check.date,
          position: check.position,
          depth: 100,
        },
      });
    }
    return rival.id;
  };

  const SEEDED_TRAFFIC: [string, number][] = [
    ['habit tracker', 8],
    ['streak app', 5],
    ['daily goals', 8],
    ['habit', 9],
  ];

  const visibilityOf = (positions: (number | null)[]) =>
    visibility(
      SEEDED_TRAFFIC.map(([, traffic], index) => ({
        traffic,
        position: positions[index],
      })),
    );

  const shareOf = (you: number, rivals: number[]) =>
    Math.round((you / rivals.reduce((sum, v) => sum + v, you)) * 1000) / 10;

  const rivalChecks = (
    date: Date,
    positions: (number | null)[],
  ): RivalCheck[] =>
    SEEDED_TRAFFIC.map(([text], index) => ({
      text,
      date,
      position: positions[index],
    }));

  const summaryOf = async (id: string, country?: string) =>
    (
      await api
        .get(`/apps/${id}/summary`)
        .query(country ? { country } : {})
        .expect(200)
    ).body as AppSummary;

  it('answers share of voice against the tracked competitors', async () => {
    const id = await seed();
    await addRival(id, [
      ...rivalChecks(D0, [3, null, 5, 2]),
      ...rivalChecks(D7, [4, 2, null, 1]),
    ]);

    const { shareOfVoice, competitors } = await summaryOf(id);

    const now = shareOf(visibilityOf([11, 14, null, 1]), [
      visibilityOf([3, null, 5, 2]),
    ]);
    const before = shareOf(visibilityOf([24, 6, null, 2]), [
      visibilityOf([4, 2, null, 1]),
    ]);
    expect(competitors).toBe(1);
    expect(shareOfVoice).toEqual({
      current: now,
      delta7d: Math.round((now - before) * 10) / 10,
      competitors: 1,
    });
  });

  it('says why there is no share of voice', async () => {
    const alone = await seed();
    expect((await summaryOf(alone)).shareOfVoice).toEqual({
      current: null,
      delta7d: null,
      competitors: 0,
      reason: 'noCompetitors',
    });

    await addRival(alone, rivalChecks(D7, [1, 1, 1, 1]));
    expect((await summaryOf(alone)).shareOfVoice).toEqual({
      current: null,
      delta7d: null,
      competitors: 0,
      reason: 'notChecked',
    });
  });

  it('names a day on which nobody ranks', async () => {
    const id = await seed();
    await prisma.keywordRanking.updateMany({
      where: { date: D0 },
      data: { position: null },
    });
    await addRival(id, rivalChecks(D0, [null, null, null, null]));

    expect((await summaryOf(id)).shareOfVoice).toEqual({
      current: null,
      delta7d: null,
      competitors: 1,
      reason: 'nobodyRanks',
    });
  });

  it('counts only the market asked for', async () => {
    const id = await seed();
    await seedGermanMarket(id);
    await addRival(id, [
      { text: 'gewohnheiten', country: 'de', date: D7, position: 1 },
    ]);

    const german = await summaryOf(id, 'de');
    const american = await summaryOf(id, 'us');

    expect(german.shareOfVoice?.current).toBe(
      shareOf(visibility([{ traffic: 10, position: 3 }]), [
        visibility([{ traffic: 10, position: 1 }]),
      ]),
    );
    expect(american.shareOfVoice?.reason).toBe('notChecked');
  });

  it('counts a delisted competitor on the days it was checked', async () => {
    const id = await seed();
    const rival = await addRival(id, rivalChecks(D0, [3, null, 5, 2]));
    await prisma.app.update({
      where: { id: rival },
      data: { delistedAt: D0 },
    });

    expect((await summaryOf(id)).shareOfVoice?.current).toBe(
      shareOf(visibilityOf([11, 14, null, 1]), [visibilityOf([3, null, 5, 2])]),
    );
  });

  const historyOf = async (id: string, query: Record<string, string>) =>
    (
      await api
        .get(`/apps/${id}/visibility-history`)
        .query({ from: '2026-06-20', to: '2026-07-01', ...query })
        .expect(200)
    ).body as VisibilityHistory;

  it('charts share of voice when asked', async () => {
    const id = await seed();
    await addRival(id, rivalChecks(D0, [3, null, 5, 2]));

    const history = await historyOf(id, { compare: 'competitors' });

    expect(history.points.map((point) => point.date)).toEqual([
      '2026-06-23',
      '2026-06-30',
    ]);
    expect(history.shareOfVoice).toEqual([
      {
        date: '2026-06-30',
        share: shareOf(visibilityOf([11, 14, null, 1]), [
          visibilityOf([3, null, 5, 2]),
        ]),
        competitors: 1,
      },
    ]);
  });

  it('charts each day against the competitors checked on it', async () => {
    const id = await seed();
    const between = addDays(D0, -3);
    await addRival(id, [
      ...rivalChecks(D0, [3, null, 5, 2]),
      ...rivalChecks(between, [1, 1, 1, 1]),
      ...rivalChecks(D7, [4, 2, null, 1]),
    ]);
    await addRival(id, rivalChecks(D7, [1, null, null, 9]), 'rival-2');
    await addRival(id, [], 'rival-3');

    const history = await historyOf(id, { compare: 'competitors' });

    expect(history.shareOfVoice).toEqual([
      {
        date: '2026-06-23',
        share: shareOf(visibilityOf([24, 6, null, 2]), [
          visibilityOf([4, 2, null, 1]),
          visibilityOf([1, null, null, 9]),
        ]),
        competitors: 2,
      },
      {
        date: '2026-06-30',
        share: shareOf(visibilityOf([11, 14, null, 1]), [
          visibilityOf([3, null, 5, 2]),
        ]),
        competitors: 1,
      },
    ]);
  });

  it('tells the comparison when the client left', async () => {
    const id = await seed();
    await addRival(id, rivalChecks(D0, [3, null, 5, 2]));
    const left = new Promise<void>((resolve) => {
      jest
        .spyOn(app.get(ShareOfVoiceService), 'history')
        .mockImplementationOnce(async (_scope, _range, signal) => {
          signal?.addEventListener('abort', () => resolve());
          request.abort();
          await left;
          return { points: [] };
        });
    });
    const request = api
      .get(`/apps/${id}/visibility-history`)
      .query({ compare: 'competitors' });
    request.end(() => undefined);

    await expect(left).resolves.toBeUndefined();
  });

  it('charts share of voice of one market', async () => {
    const id = await seed();
    await seedGermanMarket(id);
    await addRival(id, [
      { text: 'gewohnheiten', country: 'de', date: D7, position: 1 },
    ]);

    const history = await historyOf(id, {
      compare: 'competitors',
      country: 'de',
    });

    expect(history.shareOfVoice).toEqual([
      {
        date: '2026-06-23',
        share: shareOf(visibility([{ traffic: 10, position: 3 }]), [
          visibility([{ traffic: 10, position: 1 }]),
        ]),
        competitors: 1,
      },
    ]);
  });

  it('answers the history unchanged without compare', async () => {
    const id = await seed();
    await addRival(id, rivalChecks(D0, [3, null, 5, 2]));

    const history = await historyOf(id, {});

    expect(Object.keys(history)).toEqual(['points']);
  });

  it('refuses an unknown comparison', async () => {
    const id = await seed();

    const response = await api
      .get(`/apps/${id}/visibility-history`)
      .query({ compare: 'apps' })
      .expect(400);

    expect((response.body as ApiErrorEnvelope).statusCode).toBe(400);
  });

  it('charts no share of voice without a competitor', async () => {
    const id = await seed();

    expect(
      (await historyOf(id, { compare: 'competitors' })).shareOfVoice,
    ).toEqual([]);
  });

  it('caps a compared range at 180 days as well', async () => {
    const id = await seed();

    await api
      .get(`/apps/${id}/visibility-history`)
      .query({ from: '2025-01-01', to: '2026-07-01', compare: 'competitors' })
      .expect(400);
  });

  it('caps a compared range just past 180 days', async () => {
    const id = await seed();

    const response = await api
      .get(`/apps/${id}/visibility-history`)
      .query({ from: '2026-01-01', to: '2026-07-01', compare: 'competitors' })
      .expect(400);
    expect((response.body as ApiErrorEnvelope).message).toBe(
      'Range must not exceed 180 days',
    );
    await api
      .get(`/apps/${id}/visibility-history`)
      .query({ from: '2026-01-02', to: '2026-07-01', compare: 'competitors' })
      .expect(200);
  });

  const classify = async (
    appId: string,
    classes: Record<string, 'ownBrand' | 'competitorBrand' | 'generic'>,
  ) => {
    for (const [text, keywordClass] of Object.entries(classes)) {
      await prisma.trackedKeyword.updateMany({
        where: { appId, keyword: { text } },
        data: { keywordClass },
      });
    }
  };

  const genericExcept = (
    brands: Record<string, 'ownBrand' | 'competitorBrand'>,
  ) =>
    Object.fromEntries(
      SEEDED_TRAFFIC.map(([text]) => [text, brands[text] ?? 'generic']),
    );

  const nonBrandedVisibility = (positions: (number | null)[]) =>
    visibility(
      SEEDED_TRAFFIC.flatMap(([text, traffic], index) =>
        text === 'habit' ? [] : [{ traffic, position: positions[index] }],
      ),
    );

  it('leaves brand keywords out of the non branded share of voice', async () => {
    const id = await seed();
    await addRival(id, rivalChecks(D0, [3, null, 5, 2]));
    await classify(id, genericExcept({ habit: 'ownBrand' }));

    const summary = await summaryOf(id);
    const history = await historyOf(id, { compare: 'competitors' });

    const expected = shareOf(nonBrandedVisibility([11, 14, null, 1]), [
      nonBrandedVisibility([3, null, 5, 2]),
    ]);
    expect(summary.nonBrandedShareOfVoice).toEqual({
      current: expected,
      delta7d: null,
      competitors: 1,
    });
    expect(summary.nonBrandedShareOfVoice?.current).not.toBe(
      summary.shareOfVoice?.current,
    );
    expect(history.nonBrandedShareOfVoice).toEqual([
      { date: '2026-06-30', share: expected, competitors: 1 },
    ]);
  });

  it('classes each keyword as the keywords list does', async () => {
    const id = await seed();
    await addRival(id, rivalChecks(D0, [3, null, 5, 2]));
    await classify(id, { 'streak app': 'competitorBrand' });

    const listed = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    const classes = await asWorkspace(app, () =>
      app.get(KeywordsService).keywordClasses(id),
    );

    expect(Object.fromEntries(classes)).toEqual(
      Object.fromEntries(
        listed.map((item) => [item.keywordId, item.keywordClass]),
      ),
    );
    expect(new Set(classes.values()).size).toBeGreaterThan(1);
  });

  it('answers the same two shares when every keyword is generic', async () => {
    const id = await seed();
    await addRival(id, rivalChecks(D0, [3, null, 5, 2]));
    await classify(id, genericExcept({}));

    const summary = await summaryOf(id);

    expect(summary.nonBrandedShareOfVoice).toEqual(summary.shareOfVoice);
  });

  it('measures no non branded share when every keyword is a brand', async () => {
    const id = await seed();
    await addRival(id, rivalChecks(D0, [3, null, 5, 2]));
    await classify(
      id,
      Object.fromEntries(SEEDED_TRAFFIC.map(([text]) => [text, 'ownBrand'])),
    );

    expect((await summaryOf(id)).nonBrandedShareOfVoice).toEqual({
      current: null,
      delta7d: null,
      competitors: 0,
      reason: 'nobodyRanks',
    });
  });

  it('narrows the summary to the keywords of one market', async () => {
    const id = await seed();
    await seedGermanMarket(id);

    const all = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;
    const home = (
      await api.get(`/apps/${id}/summary`).query({ country: 'us' }).expect(200)
    ).body as AppSummary;
    const german = (
      await api.get(`/apps/${id}/summary`).query({ country: 'de' }).expect(200)
    ).body as AppSummary;

    expect(all.trackedKeywords).toBe(5);
    expect(all.visibility.current).toBeLessThan(home.visibility.current);

    expect(home.trackedKeywords).toBe(4);
    expect(home.visibility.current).toBeCloseTo(41.7, 1);
    expect(home.rankDistribution.unranked).toBe(1);

    expect(german.trackedKeywords).toBe(1);
    expect(german.visibility.current).toBe(50);
    expect(german.rankDistribution).toEqual({
      top1: 0,
      top3: 1,
      top10: 1,
      top50: 1,
      beyond: 0,
      unranked: 0,
    });
    expect(german.movers).toEqual({ up: [], down: [] });
  });

  it('judges coverage over every market whichever market it counts', async () => {
    const id = await seed();
    await seedGermanMarket(id);

    const all = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;
    const german = (
      await api.get(`/apps/${id}/summary`).query({ country: 'de' }).expect(200)
    ).body as AppSummary;

    expect(german.coverage).toEqual(all.coverage);
    expect(german.coverage.inTitle).toBe(2);
  });

  it('reports an empty summary for a market the app tracks nothing in', async () => {
    const id = await seed();

    const summary = (
      await api.get(`/apps/${id}/summary`).query({ country: 'fr' }).expect(200)
    ).body as AppSummary;

    expect(summary.trackedKeywords).toBe(0);
    expect(summary.visibility).toEqual({
      current: 0,
      delta7d: null,
      delta30d: null,
    });
  });

  it('narrows both keyword histories to one market', async () => {
    const id = await seed();
    await seedGermanMarket(id);
    const window = { from: '2026-06-20', to: '2026-07-01', country: 'de' };

    const visibility = (
      await api.get(`/apps/${id}/visibility-history`).query(window).expect(200)
    ).body as VisibilityHistory;
    const distribution = (
      await api
        .get(`/apps/${id}/rank-distribution-history`)
        .query(window)
        .expect(200)
    ).body as RankDistributionHistory;

    expect(visibility.points).toEqual([{ date: '2026-06-23', visibility: 50 }]);
    expect(distribution.points).toEqual([
      {
        date: '2026-06-23',
        rank1: 0,
        rank2to3: 1,
        rank4to10: 0,
        rank11to50: 0,
        rank51plus: 0,
        unranked: 0,
      },
    ]);
  });

  it.each(['summary', 'visibility-history', 'rank-distribution-history'])(
    'refuses a country that is not a storefront code on %s',
    async (route) => {
      const id = await seed();

      await api
        .get(`/apps/${id}/${route}`)
        .query({ country: 'germany' })
        .expect(400);
    },
  );

  it('leaves an uncovered keyword below the relevance bar out', async () => {
    const id = await seed();
    await prisma.trackedKeyword.updateMany({
      where: { appId: id, keyword: { text: 'daily goals' } },
      data: { relevance: OPPORTUNITY_MIN_RELEVANCE - 1 },
    });

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;

    expect(
      summary.coverage.uncoveredHighOpportunity.map((item) => item.text),
    ).not.toContain('daily goals');
  });

  it('leaves out a keyword the owner calls a competitor brand', async () => {
    const id = await seed();
    await prisma.trackedKeyword.updateMany({
      where: { appId: id, keyword: { text: 'daily goals' } },
      data: { keywordClass: 'competitorBrand' },
    });

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;

    expect(
      summary.coverage.uncoveredHighOpportunity.map((item) => item.text),
    ).not.toContain('daily goals');
  });

  const trackScored = async (
    appId: string,
    store: Store,
    text: string,
  ): Promise<string> => {
    const keyword = await prisma.keyword.create({
      data: { text, store, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: true,
        relevance: 90,
      },
    });
    await prisma.keywordMetric.create({
      data: {
        keywordId: keyword.id,
        date: D7,
        traffic: 8,
        difficulty: 2,
        formulaVersion: CURRENT_FORMULA_VERSIONS[store],
      },
    });
    return keyword.id;
  };

  it('lists no keyword the coverage judge counts as covered', async () => {
    const id = await seed();
    await prisma.keywordField.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'en-US',
        phrases: ['mood planner'],
      },
    });
    await trackScored(id, Store.APP_STORE, 'daily habit');
    await trackScored(id, Store.APP_STORE, 'mood planner');

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;

    const listed = summary.coverage.uncoveredHighOpportunity.map(
      (item) => item.text,
    );
    expect(listed).toContain('daily goals');
    expect(listed).not.toContain('daily habit');
    expect(listed).not.toContain('mood planner');
  });

  it('counts a keyword covered when the listing holds the singular of its word', async () => {
    const id = await seed();
    await prisma.keywordField.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        localization: 'en-US',
        phrases: ['goal planner'],
      },
    });

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;

    expect(
      summary.coverage.uncoveredHighOpportunity.map((item) => item.text),
    ).not.toContain('daily goals');
  });

  it('lists an App Store keyword only the unindexed description holds', async () => {
    const id = await seed();
    await prisma.appSnapshot.updateMany({
      where: { appId: id },
      data: { description: 'Build habits every day with a mood journal' },
    });
    await trackScored(id, Store.APP_STORE, 'mood journal');

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;

    expect(summary.coverage.inDescription).toBe(1);
    expect(
      summary.coverage.uncoveredHighOpportunity.map((item) => item.text),
    ).toContain('mood journal');
  });

  it('counts a Google Play short description as covering a keyword', async () => {
    const play = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.habit.tracker',
        country: 'us',
        name: 'Habit Tracker',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: play.id,
        title: 'Habit Tracker',
        summary: 'Your daily mood journal',
        description: 'Build habits every day',
        raw: {},
        capturedAt: D0,
      },
    });
    await trackScored(play.id, Store.GOOGLE_PLAY, 'mood journal');
    const checked = await trackScored(
      play.id,
      Store.GOOGLE_PLAY,
      'sleep diary',
    );
    await prisma.keywordRanking.create({
      data: {
        appId: play.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: checked,
        date: D7,
        position: null,
        depth: 100,
      },
    });

    const summary = (await api.get(`/apps/${play.id}/summary`).expect(200))
      .body as AppSummary;

    expect(
      summary.coverage.uncoveredHighOpportunity.map((item) => item.text),
    ).toEqual(['sleep diary']);
  });

  it('counts the words of a japanese listing as covered by that listing', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '667861049',
        country: 'jp',
        name: 'メルカリ',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: created.id,
        title: 'メルカリ - フリマアプリ',
        subtitle: 'フリマアプリで簡単ショッピング 日本最大のフリマを楽しもう',
        description: '',
        raw: {},
        capturedAt: D0,
      },
    });
    for (const text of [
      'メルカリ',
      'フリマアプリ',
      '簡単ショッピング',
      'ショッピング',
    ]) {
      const keyword = await prisma.keyword.create({
        data: { text, store: Store.APP_STORE, country: 'jp' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: created.id,
          keywordId: keyword.id,
          source: 'SUBTITLE',
          active: true,
        },
      });
      await prisma.keywordMetric.create({
        data: {
          keywordId: keyword.id,
          date: D7,
          traffic: 8,
          difficulty: 2,
          formulaVersion: CURRENT_FORMULA_VERSIONS.APP_STORE,
        },
      });
    }

    const summary = (await api.get(`/apps/${created.id}/summary`).expect(200))
      .body as AppSummary;

    expect(summary.coverage.inTitle).toBe(2);
    expect(summary.coverage.inSubtitle).toBe(3);
    expect(summary.coverage.uncoveredHighOpportunity).toEqual([]);
  });

  it('says when the subtitle was not read, and nothing when it was', async () => {
    const id = await seed();
    const coverageOf = async () =>
      ((await api.get(`/apps/${id}/summary`).expect(200)).body as AppSummary)
        .coverage;
    expect(await coverageOf()).not.toHaveProperty('subtitleUnread');

    await prisma.appSnapshot.updateMany({
      where: { appId: id },
      data: { subtitle: null, subtitleUnread: true },
    });

    expect(await coverageOf()).toMatchObject({
      inSubtitle: 0,
      subtitleUnread: true,
    });
  });

  const seedMidRun = async (): Promise<string> => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '1234567893',
        country: 'us',
        name: 'Mid Run',
      },
    });
    const keywords = [
      { text: 'habit', traffic: 9, position: 2, checkedToday: true },
      { text: 'habit tracker', traffic: 8, position: 6, checkedToday: false },
      { text: 'streak app', traffic: 5, position: 8, checkedToday: false },
      { text: 'daily goals', traffic: 7, position: 30, checkedToday: true },
    ];
    for (const kw of keywords) {
      const keyword = await prisma.keyword.create({
        data: { text: kw.text, store: Store.APP_STORE, country: 'us' },
      });
      await prisma.trackedKeyword.create({
        data: {
          appId: created.id,
          keywordId: keyword.id,
          source: 'MANUAL',
          active: true,
        },
      });
      await prisma.keywordMetric.create({
        data: {
          keywordId: keyword.id,
          date: D7,
          traffic: kw.traffic,
          difficulty: 3,
          formulaVersion: CURRENT_FORMULA_VERSIONS.APP_STORE,
        },
      });
      const days = Array.from({ length: kw.checkedToday ? 8 : 7 }, (_, ago) =>
        addDays(D7, ago),
      );
      await prisma.keywordRanking.createMany({
        data: days.map((date) => ({
          appId: created.id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId: keyword.id,
          date,
          position: kw.position,
          depth: 100,
        })),
      });
    }
    return created.id;
  };

  const carriedVisibility = visibility([
    { traffic: 9, position: 2 },
    { traffic: 8, position: 6 },
    { traffic: 5, position: 8 },
    { traffic: 7, position: 30 },
  ]);

  it("counts keywords still waiting for today's check at yesterday's position", async () => {
    const id = await seedMidRun();

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;
    expect(summary.rankDistribution.top10).toBe(3);
    expect(summary.visibility.current).toBeCloseTo(carriedVisibility, 5);
    expect(summary.visibility.delta7d).toBe(0);

    const portfolio = (await api.get('/portfolio').expect(200))
      .body as PortfolioSummary;
    expect(portfolio.apps[0].visibility.current).toBeCloseTo(
      summary.visibility.current,
      5,
    );

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;
    const insight = insights.apps.find((each) => each.appId === id);
    expect(insight?.rankDistribution.top10).toBe(3);
    expect(insight?.top10Delta7d).toBe(0);

    const listed = (await api.get(`/apps/${id}/keywords`).expect(200))
      .body as TrackedKeywordItem[];
    expect(
      listed.filter(
        (item) => item.latestPosition !== null && item.latestPosition <= 10,
      ),
    ).toHaveLength(3);
  });

  it('draws the newest point with the same check as the figures above it', async () => {
    const id = await seedMidRun();

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;
    const range = { from: '2026-06-23', to: '2026-06-30' };

    const history = (
      await api.get(`/apps/${id}/visibility-history`).query(range).expect(200)
    ).body as VisibilityHistory;
    expect(history.points.at(-1)?.date).toBe('2026-06-30');
    expect(history.points.at(-1)?.visibility).toBeCloseTo(
      summary.visibility.current,
      5,
    );

    const bands = (
      await api
        .get(`/apps/${id}/rank-distribution-history`)
        .query(range)
        .expect(200)
    ).body as RankDistributionHistory;
    const newest = bands.points.at(-1);
    expect(newest?.date).toBe('2026-06-30');
    expect(
      (newest?.rank1 ?? 0) + (newest?.rank2to3 ?? 0) + (newest?.rank4to10 ?? 0),
    ).toBe(3);
    expect(
      (newest?.rank1 ?? 0) +
        (newest?.rank2to3 ?? 0) +
        (newest?.rank4to10 ?? 0) +
        (newest?.rank11to50 ?? 0) +
        (newest?.rank51plus ?? 0) +
        (newest?.unranked ?? 0),
    ).toBe(4);

    const portfolio = (await api.get('/portfolio/history?days=7').expect(200))
      .body as PortfolioHistory;
    expect(portfolio.points.at(-1)?.top10).toBe(3);
    expect(portfolio.points.at(-1)?.visibility).toBeCloseTo(
      summary.visibility.current,
      5,
    );
  });

  it('draws a window that starts on the reference day with the check of the day before', async () => {
    const id = await seedMidRun();
    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;
    const today = { from: '2026-06-30', to: '2026-06-30' };

    const history = (
      await api.get(`/apps/${id}/visibility-history`).query(today).expect(200)
    ).body as VisibilityHistory;
    expect(history.points).toEqual([
      { date: '2026-06-30', visibility: summary.visibility.current },
    ]);

    const bands = (
      await api
        .get(`/apps/${id}/rank-distribution-history`)
        .query(today)
        .expect(200)
    ).body as RankDistributionHistory;
    expect(bands.points).toEqual([
      {
        date: '2026-06-30',
        rank1: 0,
        rank2to3: 1,
        rank4to10: 2,
        rank11to50: 1,
        rank51plus: 0,
        unranked: 0,
      },
    ]);
  });

  it('reads the last day of a past window exactly, as a wider window does', async () => {
    const id = await seedMidRun();
    const missed = await prisma.keyword.findFirstOrThrow({
      where: { text: 'streak app' },
    });
    await prisma.keywordRanking.deleteMany({
      where: {
        keywordId: missed.id,
        date: new Date('2026-06-27T00:00:00.000Z'),
      },
    });
    const dayOf = <T extends { date: string }>(points: T[]) =>
      points.find((point) => point.date === '2026-06-27');
    const read = async <T>(path: string, to: string): Promise<T> =>
      (
        await api
          .get(`/apps/${id}/${path}`)
          .query({ from: '2026-06-23', to })
          .expect(200)
      ).body as T;

    const past = await read<VisibilityHistory>(
      'visibility-history',
      '2026-06-27',
    );
    const wide = await read<VisibilityHistory>(
      'visibility-history',
      '2026-06-30',
    );
    expect(past.points.at(-1)?.date).toBe('2026-06-27');
    expect(past.points.at(-1)).toEqual(dayOf(wide.points));

    const pastBands = await read<RankDistributionHistory>(
      'rank-distribution-history',
      '2026-06-27',
    );
    const wideBands = await read<RankDistributionHistory>(
      'rank-distribution-history',
      '2026-06-30',
    );
    expect(pastBands.points.at(-1)).toEqual(dayOf(wideBands.points));
    expect(pastBands.points.at(-1)?.rank4to10).toBe(1);
  });

  it('composes a portfolio whose numbers match the app summary', async () => {
    const id = await seed();

    const summaryResponse = await api.get(`/apps/${id}/summary`).expect(200);
    const summary = summaryResponse.body as AppSummary;

    const response = await api.get('/portfolio').expect(200);
    const portfolio = response.body as PortfolioSummary;

    expect(portfolio.apps).toHaveLength(1);
    const [entry] = portfolio.apps;
    expect(entry.id).toBe(id);
    expect(entry.visibility.current).toBeCloseTo(summary.visibility.current, 5);
    expect(entry.visibility.delta7d).toBeCloseTo(
      summary.visibility.delta7d!,
      5,
    );
    expect(entry.trackedKeywords).toBe(summary.trackedKeywords);
    expect(entry.sparkline.map((point) => point.date)).toEqual([
      '2026-06-23',
      '2026-06-30',
    ]);
    expect(entry.lastCapturedAt).toBe(D0.toISOString());
    expect(entry.setup).toEqual({
      status: 'not_started',
      updatedAt: null,
      done: 0,
      total: 3,
      next: 'competitors',
    });

    expect(portfolio.groups).toEqual([]);
    expect(portfolio.totals).toEqual({
      apps: 1,
      competitors: 0,
      trackedKeywords: summary.trackedKeywords,
      changes7d: 0,
    });
    expect(portfolio.visibility).toEqual({
      current: entry.visibility.current,
      delta7d: entry.visibility.delta7d,
    });
  });

  it('answers the workspace history for the dashboard range', async () => {
    await seed();

    const portfolio = (await api.get('/portfolio').expect(200))
      .body as PortfolioSummary;
    const history = (await api.get('/portfolio/history?days=30').expect(200))
      .body as PortfolioHistory;

    expect(history.days).toBe(30);
    expect(history.points.map((point) => point.date)).toEqual([
      '2026-06-23',
      '2026-06-30',
    ]);
    expect(history.points.at(-1)?.visibility).toBeCloseTo(
      portfolio.visibility?.current ?? Number.NaN,
      5,
    );
    expect(history.previous).toEqual([]);
    expect(
      (
        (await api.get('/portfolio/history').expect(200))
          .body as PortfolioHistory
      ).days,
    ).toBe(30);
    await api.get('/portfolio/history?days=14').expect(400);

    const week = (await api.get('/portfolio/history?days=7').expect(200))
      .body as PortfolioHistory;
    expect(week.change.visibilityDelta).toBeCloseTo(
      portfolio.visibility?.delta7d ?? Number.NaN,
      5,
    );
    expect(history.change.visibilityDelta).toBeNull();
    expect(history.change.movers).toEqual({ up: [], down: [] });
  });

  it('breaks the workspace history down by app and store and narrows it to a scope', async () => {
    const id = await seed();
    const read = async (query: string): Promise<PortfolioHistory> =>
      (await api.get(`/portfolio/history?days=30${query}`).expect(200))
        .body as PortfolioHistory;

    const history = await read('');

    expect(history.bands?.map((band) => band.date)).toEqual(
      history.points.map((point) => point.date),
    );
    expect(history.apps?.map((each) => each.appId)).toEqual([id]);
    expect(history.apps?.[0].points).toEqual(history.points);
    expect(history.stores?.map(({ store, apps }) => [store, apps])).toEqual([
      ['APP_STORE', 1],
    ]);
    expect(history.lastRun?.compared).toBe(false);
    expect(history.listingChanges).toEqual([]);

    expect((await read(`&appId=${id}`)).points).toEqual(history.points);
    expect((await read('&store=APP_STORE')).points).toEqual(history.points);
    expect(await read('&store=GOOGLE_PLAY')).toEqual({
      days: 30,
      points: [],
      previous: [],
      change: history.change,
    });
    expect((await read('&appId=app_unknown')).points).toEqual([]);
    await api.get('/portfolio/history?store=AMAZON').expect(400);
  });

  describe('keyword discoveries', () => {
    const discover = async (
      appId: string,
      rows: Array<{
        text: string;
        country: string;
        position?: number | null;
        dismissed?: boolean;
      }>,
    ): Promise<void> => {
      for (const { text, country, position = null, dismissed } of rows) {
        const keyword = await prisma.keyword.upsert({
          where: {
            text_store_country: { text, store: Store.APP_STORE, country },
          },
          update: {},
          create: { text, store: Store.APP_STORE, country },
        });
        await prisma.keywordDiscovery.create({
          data: {
            appId,
            workspaceId: DEFAULT_WORKSPACE_ID,
            keywordId: keyword.id,
            source: 'title',
            relevance: 80,
            position,
            depth: position === null ? null : 200,
            checkedOn: position === null ? null : D0,
            seenAt: D0,
            dismissedAt: dismissed ? D0 : null,
          },
        });
      }
    };

    it('counts the open discoveries and the ranked ones on the summary', async () => {
      const id = await seed();
      await discover(id, [
        { text: 'focus timer', country: 'us', position: 4 },
        { text: 'study planner', country: 'us' },
        {
          text: 'dismissed phrase',
          country: 'us',
          position: 2,
          dismissed: true,
        },
        { text: 'habit tracker', country: 'us', position: 11 },
        { text: 'fokus timer', country: 'de', position: 9 },
      ]);

      expect(
        (await api.get(`/apps/${id}/summary`).expect(200)).body,
      ).toMatchObject({
        discoveries: { open: 3, ranked: 2 },
      });
      expect(
        (
          await api
            .get(`/apps/${id}/summary`)
            .query({ country: 'de' })
            .expect(200)
        ).body,
      ).toMatchObject({ discoveries: { open: 1, ranked: 1 } });
    });

    it('answers zero discoveries for an app without any', async () => {
      const id = await seed();

      expect(
        ((await api.get(`/apps/${id}/summary`).expect(200)).body as AppSummary)
          .discoveries,
      ).toEqual({ open: 0, ranked: 0 });
    });

    it('counts the discoveries of every app on the portfolio', async () => {
      const id = await seed();
      await discover(id, [
        { text: 'focus timer', country: 'us', position: 4 },
        { text: 'fokus timer', country: 'de' },
      ]);

      const portfolio = (await api.get('/portfolio').expect(200))
        .body as PortfolioSummary;

      expect(
        portfolio.apps.find((entry) => entry.id === id)?.discoveries,
      ).toEqual({ open: 2, ranked: 1 });
    });
  });

  it('summarises the setup from its row and the live home counts', async () => {
    const id = await seed();
    const updatedAt = new Date('2026-10-14T09:00:00.000Z');
    await prisma.appSetup.create({
      data: {
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        status: 'in_progress',
        skipped: ['keywords'],
        selectedMarkets: ['us'],
        updatedAt,
      },
    });
    await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '999000222',
        country: 'us',
        isCompetitor: true,
        primaryAppId: id,
      },
    });
    const elsewhere = await prisma.keyword.create({
      data: { text: 'habit tracker', store: Store.APP_STORE, country: 'de' },
    });
    await prisma.trackedKeyword.create({
      data: { appId: id, keywordId: elsewhere.id, source: 'MANUAL' },
    });
    const paused = await prisma.keyword.create({
      data: { text: 'paused phrase', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: paused.id,
        source: 'MANUAL',
        active: false,
      },
    });

    const portfolio = (await api.get('/portfolio').expect(200))
      .body as PortfolioSummary;
    const [entry] = portfolio.apps;

    expect(entry.setup).toEqual(
      setupSummary(
        {
          appId: id,
          status: 'in_progress',
          skipped: ['keywords'],
          countriesReviewed: false,
          selectedMarkets: ['us'],
          completedAt: null,
          updatedAt: updatedAt.toISOString(),
        },
        { competitors: 1, keywords: 4 },
      ),
    );
    expect(entry.setup).toMatchObject({ done: 2, next: 'countries' });
  });

  it('reports portfolio insight bands that match the app summary', async () => {
    const id = await seed();

    const summary = (await api.get(`/apps/${id}/summary`).expect(200))
      .body as AppSummary;
    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;

    expect(insights.apps).toHaveLength(1);
    const [entry] = insights.apps;
    expect(entry.appId).toBe(id);
    expect(entry.rankDistribution).toEqual(summary.rankDistribution);
    expect(entry.movement.up + entry.movement.down).toBeGreaterThanOrEqual(
      summary.movers.up.length + summary.movers.down.length,
    );
    expect(insights.totals.top10).toBe(summary.rankDistribution.top10);
    expect(insights.movers.up[0]).toMatchObject({
      appId: id,
      country: 'us',
      text: 'habit tracker',
      from: 24,
      fromResultCount: null,
      to: 11,
      toResultCount: null,
    });
  });

  it('carries the result counts of both compared rankings on the portfolio movers', async () => {
    const id = await seed();
    const counted = await prisma.keyword.create({
      data: { text: 'counted habit', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId: id,
        keywordId: counted.id,
        source: 'MANUAL',
        active: true,
      },
    });
    await prisma.keywordRanking.createMany({
      data: [
        {
          appId: id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId: counted.id,
          date: D7,
          position: 40,
          depth: 100,
          resultCount: 30,
        },
        {
          appId: id,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId: counted.id,
          date: D0,
          position: 3,
          depth: 100,
          resultCount: 45,
        },
      ],
    });

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;

    expect(insights.movers.up).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          appId: id,
          text: 'counted habit',
          from: 40,
          fromResultCount: 30,
          to: 3,
          toResultCount: 45,
        }),
      ]),
    );
  });

  it('counts a competitor change under its primary app', async () => {
    const id = await seed();
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '999000111',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
        primaryAppId: id,
      },
    });
    await prisma.changeEvent.createMany({
      data: [
        { appId: id, field: 'title', before: 'a', after: 'b' },
        { appId: rival.id, field: 'title', before: 'c', after: 'd' },
        { appId: rival.id, field: 'subtitle', before: 'e', after: 'f' },
      ],
    });

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;

    expect(insights.apps.map((entry) => entry.appId)).toEqual([id]);
    expect(insights.apps[0].changes7d).toEqual({ own: 1, competitors: 1 });
    expect(insights.totals.changes7d).toEqual({ own: 1, competitors: 1 });
  });

  it('counts the fields changed together as one change and each later day as another', async () => {
    const id = await seed();
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
    await prisma.changeEvent.createMany({
      data: [
        { appId: id, field: 'title', before: 'a', after: 'b' },
        { appId: id, field: 'subtitle', before: 'c', after: 'd' },
        {
          appId: id,
          field: 'description',
          before: 'e',
          after: 'f',
          capturedAt: twoDaysAgo,
        },
      ],
    });

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;
    const portfolio = (await api.get('/portfolio').expect(200))
      .body as PortfolioSummary;

    expect(insights.apps[0].changes7d).toEqual({ own: 2, competitors: 0 });
    expect(insights.totals.changes7d).toEqual({ own: 2, competitors: 0 });
    expect(portfolio.totals.changes7d).toBe(2);
  });

  it('counts reviews at the negative score threshold and none above it', async () => {
    const id = await seed();
    const threshold = app
      .get(ConfigService)
      .get<number>('ALERT_REVIEW_SCORE_MAX');
    await prisma.review.createMany({
      data: [
        { appId: id, reviewId: 'r1', score: threshold, text: 'meh' },
        { appId: id, reviewId: 'r2', score: threshold + 1, text: 'fine' },
      ],
    });

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;

    expect(insights.apps[0].negativeReviews7d).toBe(1);
    expect(insights.totals.negativeReviews7d).toBe(1);
  });

  it('counts a stored backlog by when its reviews were written', async () => {
    const id = await seed();
    const threshold = app
      .get(ConfigService)
      .get<number>('ALERT_REVIEW_SCORE_MAX');
    const day = 24 * 60 * 60 * 1000;
    const ago = (days: number): Date => new Date(Date.now() - days * day);
    await prisma.review.createMany({
      data: [
        {
          appId: id,
          reviewId: 'old-1',
          score: threshold,
          text: 'a',
          reviewedAt: ago(30),
        },
        {
          appId: id,
          reviewId: 'old-2',
          score: 1,
          text: 'b',
          reviewedAt: ago(8),
        },
        {
          appId: id,
          reviewId: 'new-1',
          score: 1,
          text: 'c',
          reviewedAt: ago(2),
        },
        {
          appId: id,
          reviewId: 'new-2',
          score: threshold,
          text: 'd',
          reviewedAt: ago(-1),
        },
        {
          appId: id,
          reviewId: 'new-3',
          score: threshold + 1,
          text: 'e',
          reviewedAt: ago(1),
        },
        { appId: id, reviewId: 'undated-new', score: 1, text: 'f' },
        {
          appId: id,
          reviewId: 'undated-old',
          score: 1,
          text: 'g',
          createdAt: ago(30),
        },
      ],
    });

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;

    expect(insights.apps[0].negativeReviews7d).toBe(3);
    expect(insights.totals.negativeReviews7d).toBe(3);
  });

  it('counts digest negative reviews by when they were written', async () => {
    const id = await seed();
    const day = 24 * 60 * 60 * 1000;
    const ago = (days: number): Date => new Date(Date.now() - days * day);
    await prisma.review.createMany({
      data: [
        {
          appId: id,
          reviewId: 'old',
          score: 1,
          text: 'a',
          reviewedAt: ago(30),
        },
        { appId: id, reviewId: 'new', score: 1, text: 'b', reviewedAt: ago(2) },
        { appId: id, reviewId: 'undated', score: 1, text: 'c' },
      ],
    });

    const digest = await asWorkspace(app, () =>
      app.get(DigestService).buildDigest(2),
    );

    expect(digest.apps.find((entry) => entry.id === id)?.negativeReviews).toBe(
      2,
    );
  });

  it('compares the latest rating with the one a week before it', async () => {
    const id = await seed();
    const now = Date.now();
    await prisma.appSnapshot.createMany({
      data: [
        {
          appId: id,
          title: 'Habit Tracker',
          description: 'Build habits every day',
          raw: {},
          ratingAvg: 4.5,
          ratingCount: 900,
          capturedAt: new Date(now - 8 * 24 * 60 * 60 * 1000),
        },
        {
          appId: id,
          title: 'Habit Tracker',
          description: 'Build habits every day',
          raw: {},
          ratingAvg: 4.6,
          ratingCount: 1000,
          capturedAt: new Date(now - 60 * 1000),
        },
      ],
    });

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;

    expect(insights.apps[0].rating).toEqual({
      average: 4.6,
      count: 1000,
      averageDelta7d: 0.1,
    });
  });

  it('reports no rating trend when collection stopped over a week ago', async () => {
    const id = await seed();
    await prisma.appSnapshot.updateMany({
      where: { appId: id },
      data: {
        ratingAvg: 4.2,
        ratingCount: 30,
        capturedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      },
    });

    const insights = (await api.get('/portfolio/insights').expect(200))
      .body as PortfolioInsights;

    expect(insights.apps[0].rating).toEqual({
      average: 4.2,
      count: 30,
      averageDelta7d: null,
    });
  });

  it.each([
    { change: 6, delta7d: null, line: 'Audit 48 (—)' },
    { change: 8, delta7d: 0, line: 'Audit 48 (+0)' },
  ])(
    'compares audit scores of one set of rules, changed $change days ago',
    async ({ change, delta7d, line }) => {
      const id = await seed();
      await prisma.auditScore.createMany({
        data: Array.from({ length: 15 }, (_, age) => ({
          appId: id,
          date: addDays(utcToday(), -age),
          overall: age <= change ? 48 : 54,
          coveredWeight: 100,
          totalWeight: 100,
          factors: [],
          rubricVersion: age <= change ? 'v4' : 'v3',
        })),
      });

      const insights = (await api.get('/portfolio/insights').expect(200))
        .body as PortfolioInsights;
      const digest = await asWorkspace(app, () =>
        app.get(DigestService).buildDigest(2),
      );
      const email = await formatEmail(digest);

      expect(insights.apps[0].audit).toEqual({ current: 48, delta7d });
      expect(digest.apps[0].audit).toEqual({ current: 48, delta7d });
      expect(email.text).toContain(line);
    },
  );

  it('blends visibility across a linked pair', async () => {
    const { id, group, play } = await seedLinkedPair();

    const response = await api.get('/portfolio').expect(200);
    const portfolio = response.body as PortfolioSummary;

    expect(portfolio.groups).toHaveLength(1);
    const [entry] = portfolio.groups;
    expect(entry).toMatchObject({ id: group, name: 'Habit' });
    expect(entry.memberAppIds.sort()).toEqual([id, play].sort());

    const ios = portfolio.apps.find((row) => row.id === id)!;
    const android = portfolio.apps.find((row) => row.id === play)!;
    expect(entry.visibility.current).toBeGreaterThan(ios.visibility.current);
    expect(entry.visibility.current).toBeLessThan(android.visibility.current);
    expect(entry.sparkline.map((point) => point.date)).toEqual([
      '2026-06-23',
      '2026-06-30',
    ]);
  });

  it('summarizes the linked pair as one digest group', async () => {
    const { group } = await seedLinkedPair();

    const portfolio = (await api.get('/portfolio').expect(200))
      .body as PortfolioSummary;
    const digest = await asWorkspace(app, () =>
      app.get(DigestService).buildDigest(2),
    );

    expect(digest.groups).toHaveLength(1);
    expect(digest.groups[0]).toMatchObject({ id: group, name: 'Habit' });
    expect(digest.groups[0].visibility.current).toBeCloseTo(
      portfolio.groups[0].visibility.current,
      5,
    );
  });

  it('returns a history whose last point matches current visibility', async () => {
    const id = await seed();

    const summaryResponse = await api.get(`/apps/${id}/summary`).expect(200);
    const current = (summaryResponse.body as AppSummary).visibility.current;

    const response = await api
      .get(`/apps/${id}/visibility-history`)
      .query({ from: '2026-06-20', to: '2026-07-01' })
      .expect(200);
    const history = response.body as VisibilityHistory;

    expect(history.points.map((point) => point.date)).toEqual([
      '2026-06-23',
      '2026-06-30',
    ]);
    const last = history.points[history.points.length - 1];
    expect(last.date).toBe('2026-06-30');
    expect(last.visibility).toBeCloseTo(current, 1);
  });

  it('rejects ranges beyond the year cap', async () => {
    const id = await seed();

    const response = await api
      .get(`/apps/${id}/visibility-history`)
      .query({ from: '2025-01-01', to: '2026-07-01' })
      .expect(400);
    expect((response.body as ApiErrorEnvelope).message).toBe(
      'Range must not exceed 365 days',
    );
  });

  const YEAR = { from: '2025-11-22', to: '2026-11-21' };

  const seedYear = async (): Promise<string> => {
    const id = await seed();
    const keyword = await prisma.keyword.findFirstOrThrow({
      where: { text: 'habit' },
    });
    await prisma.keywordRanking.createMany({
      data: ['2025-11-23', '2026-11-21'].map((date) => ({
        appId: id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: keyword.id,
        date: new Date(`${date}T00:00:00.000Z`),
        position: 3,
        depth: 100,
      })),
    });
    return id;
  };

  it('answers a year of visibility history, as the changes page asks', async () => {
    const id = await seedYear();

    const history = (
      await api.get(`/apps/${id}/visibility-history`).query(YEAR).expect(200)
    ).body as VisibilityHistory;

    expect(history.points.map((point) => point.date)).toEqual([
      '2025-11-23',
      '2026-06-23',
      '2026-06-30',
      '2026-11-21',
    ]);
  });

  it('answers a year of rank band history', async () => {
    const id = await seedYear();

    const history = (
      await api
        .get(`/apps/${id}/rank-distribution-history`)
        .query(YEAR)
        .expect(200)
    ).body as RankDistributionHistory;

    expect(history.points.at(0)?.date).toBe('2025-11-23');
    expect(history.points.at(-1)?.date).toBe('2026-11-21');
  });

  it('keeps the ratings history to the snapshot retention', async () => {
    const id = await seed();

    const response = await api
      .get(`/apps/${id}/ratings-history`)
      .query({ from: '2026-01-01', to: '2026-07-01' })
      .expect(400);
    expect((response.body as ApiErrorEnvelope).message).toBe(
      'Range must not exceed 180 days',
    );
  });

  describe.each([
    'visibility-history',
    'rank-distribution-history',
    'ratings-history',
  ])('the %s window', (route) => {
    it.each([
      ['a start that is not on the calendar', { from: '2026-09-31' }],
      ['an end before the start', { from: '2026-09-15', to: '2026-09-01' }],
    ])('refuses %s', async (_case, query) => {
      const id = await seed();

      await api.get(`/apps/${id}/${route}`).query(query).expect(400);
    });

    it('accepts a window that runs forwards', async () => {
      const id = await seed();

      await api
        .get(`/apps/${id}/${route}`)
        .query({ from: '2026-06-20', to: '2026-07-01' })
        .expect(200);
    });

    it('accepts the last day the calendar can write', async () => {
      const id = await seed();

      await api
        .get(`/apps/${id}/${route}`)
        .query({ to: '9999-12-31' })
        .expect(200);
    });
  });

  it('keeps the ratings history on the home market', async () => {
    const id = await seed();

    await api
      .get(`/apps/${id}/ratings-history`)
      .query({ country: 'de' })
      .expect(400);
  });

  it('groups rank distribution into disjoint bands per day', async () => {
    const id = await seed();

    const response = await api
      .get(`/apps/${id}/rank-distribution-history`)
      .query({ from: '2026-06-20', to: '2026-07-01' })
      .expect(200);
    const history = response.body as RankDistributionHistory;

    expect(history.points).toEqual([
      {
        date: '2026-06-23',
        rank1: 0,
        rank2to3: 1,
        rank4to10: 1,
        rank11to50: 1,
        rank51plus: 0,
        unranked: 0,
      },
      {
        date: '2026-06-30',
        rank1: 1,
        rank2to3: 0,
        rank4to10: 0,
        rank11to50: 2,
        rank51plus: 0,
        unranked: 0,
      },
    ]);
  });

  it('collapses ratings snapshots to one point per UTC day', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '999',
        country: 'us',
        name: 'Rated',
      },
    });
    await prisma.appSnapshot.createMany({
      data: [
        {
          appId: created.id,
          title: 'Rated',
          description: 'd',
          raw: {},
          ratingAvg: 4.4,
          ratingCount: 90,
          capturedAt: new Date('2026-06-23T02:00:00.000Z'),
        },
        {
          appId: created.id,
          title: 'Rated',
          description: 'd',
          raw: {},
          ratingAvg: 4.6,
          ratingCount: 110,
          capturedAt: new Date('2026-06-30T02:00:00.000Z'),
        },
        {
          appId: created.id,
          title: 'Rated',
          description: 'd',
          raw: {},
          ratingAvg: 4.7,
          ratingCount: 120,
          capturedAt: new Date('2026-06-30T20:00:00.000Z'),
        },
      ],
    });

    const response = await api
      .get(`/apps/${created.id}/ratings-history`)
      .query({ from: '2026-06-20', to: '2026-07-01' })
      .expect(200);
    const history = response.body as RatingsHistory;

    expect(history.points).toEqual([
      { date: '2026-06-23', ratingAvg: 4.4, ratingCount: 90 },
      { date: '2026-06-30', ratingAvg: 4.7, ratingCount: 120 },
    ]);
  });

  it('counts a reading from the last millisecond of the end day and none after it', async () => {
    const id = await seed();
    await prisma.appSnapshot.createMany({
      data: [
        { capturedAt: new Date('2027-03-01T23:59:59.999Z'), ratingCount: 10 },
        { capturedAt: new Date('2027-03-02T00:00:00.000Z'), ratingCount: 20 },
      ].map((reading) => ({
        appId: id,
        title: 'Rated',
        description: 'd',
        raw: {},
        ratingAvg: 4.5,
        ...reading,
      })),
    });

    const response = await api
      .get(`/apps/${id}/ratings-history`)
      .query({ from: '2027-03-01', to: '2027-03-01' })
      .expect(200);

    expect((response.body as RatingsHistory).points).toEqual([
      { date: '2027-03-01', ratingAvg: 4.5, ratingCount: 10 },
    ]);
  });

  describe('the star counts of the ratings history', () => {
    const seedPlay = (
      relation: { isCompetitor?: boolean; primaryAppId?: string } = {},
      storeAppId = 'com.rated',
    ) =>
      prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.GOOGLE_PLAY,
          storeAppId,
          country: 'us',
          name: 'Rated Play',
          ...relation,
        },
      });

    const snapshot = (
      appId: string,
      capturedAt: string,
      ratingCount: number,
      ratingHistogram?: Record<string, number>,
    ) => ({
      appId,
      title: 'Rated Play',
      description: 'd',
      raw: {},
      ratingAvg: 4.5,
      ratingCount,
      capturedAt: new Date(capturedAt),
      ...(ratingHistogram ? { ratingHistogram } : {}),
    });

    const pointsOf = async (appId: string) => {
      const response = await api
        .get(`/apps/${appId}/ratings-history`)
        .query({ from: '2026-06-20', to: '2026-07-01' })
        .expect(200);
      return (response.body as RatingsHistory).points;
    };

    it('answers the star counts of each day of a google play app', async () => {
      const app = await seedPlay();
      await prisma.appSnapshot.createMany({
        data: [
          snapshot(
            app.id,
            '2026-06-23T02:00:00.000Z',
            1000,
            starCountsOf(1000),
          ),
          snapshot(
            app.id,
            '2026-06-30T02:00:00.000Z',
            1100,
            starCountsOf(1100),
          ),
          snapshot(
            app.id,
            '2026-06-30T20:00:00.000Z',
            1200,
            starCountsOf(1200),
          ),
        ],
      });

      expect(await pointsOf(app.id)).toEqual([
        {
          date: '2026-06-23',
          ratingAvg: 4.5,
          ratingCount: 1000,
          starCounts: starCountsOf(1000),
        },
        {
          date: '2026-06-30',
          ratingAvg: 4.5,
          ratingCount: 1200,
          starCounts: starCountsOf(1200),
        },
      ]);
    });

    it('leaves the star counts out of a day whose histogram is partial', async () => {
      const app = await seedPlay();
      await prisma.appSnapshot.create({
        data: snapshot(
          app.id,
          '2026-06-30T02:00:00.000Z',
          50000,
          emptyStar(starCountsOf(50000), '5'),
        ),
      });

      const [point] = await pointsOf(app.id);

      expect(point.ratingCount).toBe(50000);
      expect(point).not.toHaveProperty('starCounts');
    });

    it('leaves the star counts out of a day captured before they were kept', async () => {
      const app = await seedPlay();
      await prisma.appSnapshot.create({
        data: snapshot(app.id, '2026-06-30T02:00:00.000Z', 1000),
      });

      const [point] = await pointsOf(app.id);

      expect(point).not.toHaveProperty('starCounts');
    });

    it('answers the star counts of a competitor', async () => {
      const primary = await seedPlay();
      const rival = await seedPlay(
        { isCompetitor: true, primaryAppId: primary.id },
        'com.rival',
      );
      await prisma.appSnapshot.create({
        data: snapshot(
          rival.id,
          '2026-06-30T02:00:00.000Z',
          1000,
          starCountsOf(1000),
        ),
      });

      const [point] = await pointsOf(rival.id);

      expect(point.starCounts).toEqual(starCountsOf(1000));
    });
  });

  it('returns a 404 envelope for an unknown app id', async () => {
    const response = await api
      .get('/apps/missing/rank-distribution-history')
      .expect(404);

    const body = response.body as ApiErrorEnvelope;
    expect(body.statusCode).toBe(404);
    expect(body.path).toBe('/apps/missing/rank-distribution-history');
    expect(typeof body.message).toBe('string');
  });

  it('returns a 404 envelope for unknown app ratings history', async () => {
    const response = await api.get('/apps/missing/ratings-history').expect(404);

    const body = response.body as ApiErrorEnvelope;
    expect(body.statusCode).toBe(404);
    expect(body.path).toBe('/apps/missing/ratings-history');
    expect(typeof body.message).toBe('string');
  });
});
