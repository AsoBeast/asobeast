import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  ApiErrorEnvelope,
  CURRENT_FORMULA_VERSIONS,
  RankingSeries,
  RankingsComparison,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { addDays } from '../src/analytics/days';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';

const OTHER_WORKSPACE = 'ws_rankings_compare_other';
const TO = new Date('2026-10-31T00:00:00.000Z');
const FROM = addDays(TO, -30);
const GAP_CHECK = addDays(TO, -15);
const FRESH_SINCE = addDays(TO, -10);
const BETWEEN = addDays(TO, -12);
const TRACKED_SINCE = addDays(TO, -90);

interface KeywordSeed {
  text: string;
  country?: string;
  active?: boolean;
  createdAt?: Date;
  ranks: Array<[Date, number | null]>;
}

const KEYWORDS: KeywordSeed[] = [
  {
    text: 'habit tracker',
    ranks: [
      [FROM, 4],
      [GAP_CHECK, 7],
      [TO, 12],
    ],
  },
  {
    text: 'streak app',
    ranks: [
      [FROM, 15],
      [TO, 3],
    ],
  },
  {
    text: 'daily goals',
    ranks: [
      [FROM, null],
      [TO, 8],
    ],
  },
  {
    text: 'focus timer',
    createdAt: FRESH_SINCE,
    ranks: [
      [FRESH_SINCE, 20],
      [TO, 6],
    ],
  },
  {
    text: 'paused phrase',
    active: false,
    ranks: [
      [FROM, 2],
      [TO, 50],
    ],
  },
  {
    text: 'gewohnheiten',
    country: 'de',
    ranks: [
      [FROM, 20],
      [TO, 5],
    ],
  },
];

describe('Rankings comparison (e2e)', () => {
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
    for (const [id, name] of [
      [DEFAULT_WORKSPACE_ID, 'Default'],
      [OTHER_WORKSPACE, 'Other'],
    ]) {
      await prisma.workspace.upsert({
        where: { id },
        update: {},
        create: { id, name },
      });
    }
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

  const createApp = (
    storeAppId: string,
    options: { workspaceId?: string; primaryAppId?: string } = {},
  ) =>
    prisma.app.create({
      data: {
        workspaceId: options.workspaceId ?? DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId,
        country: 'us',
        name: storeAppId,
        isCompetitor: options.primaryAppId !== undefined,
        primaryAppId: options.primaryAppId ?? null,
      },
    });

  const seedKeyword = async (
    appId: string,
    workspaceId: string,
    seed: KeywordSeed,
  ) => {
    const keyword = await prisma.keyword.create({
      data: {
        text: seed.text,
        store: Store.APP_STORE,
        country: seed.country ?? 'us',
      },
    });
    await prisma.trackedKeyword.create({
      data: {
        appId,
        keywordId: keyword.id,
        source: 'MANUAL',
        active: seed.active ?? true,
        createdAt: seed.createdAt ?? TRACKED_SINCE,
      },
    });
    await prisma.keywordMetric.create({
      data: {
        keywordId: keyword.id,
        date: FROM,
        traffic: 6,
        difficulty: 3,
        formulaVersion: CURRENT_FORMULA_VERSIONS.APP_STORE,
      },
    });
    await prisma.keywordRanking.createMany({
      data: seed.ranks.map(([date, position]) => ({
        appId,
        workspaceId,
        keywordId: keyword.id,
        date,
        position,
        depth: 200,
      })),
    });
  };

  const seed = async (): Promise<string> => {
    const own = await createApp('compare-own');
    const rival = await createApp('compare-rival', { primaryAppId: own.id });
    for (const keyword of KEYWORDS) {
      await seedKeyword(own.id, DEFAULT_WORKSPACE_ID, keyword);
    }
    await prisma.changeEvent.createMany({
      data: [
        {
          appId: own.id,
          field: 'title',
          before: 'Old',
          after: 'New',
          capturedAt: addDays(BETWEEN, 0.4),
        },
        {
          appId: own.id,
          country: 'de',
          field: 'title',
          before: 'Alt',
          after: 'Neu',
          capturedAt: BETWEEN,
        },
        {
          appId: rival.id,
          field: 'title',
          before: 'Theirs',
          after: 'Changed',
          capturedAt: BETWEEN,
        },
        {
          appId: own.id,
          field: 'subtitle',
          before: 'Long',
          after: 'Ago',
          capturedAt: addDays(FROM, -5),
        },
      ],
    });
    await prisma.appAnnotation.createMany({
      data: [
        { appId: own.id, date: BETWEEN, label: 'US launch', market: 'us' },
        { appId: own.id, date: addDays(TO, -11), label: 'Everywhere' },
        { appId: own.id, date: addDays(FROM, -10), label: 'Too early' },
      ],
    });
    return own.id;
  };

  const compare = async (appId: string, query = '') =>
    (await api.get(`/apps/${appId}/rankings/compare${query}`).expect(200))
      .body as RankingsComparison;

  const texts = (keywords: Array<{ text: string }>) =>
    keywords.map((keyword) => keyword.text);

  it('compares two days of stored rankings', async () => {
    const id = await seed();

    const result = await compare(id);

    expect(result.to).toMatchObject({
      requested: '2026-10-31',
      day: '2026-10-31',
      ranked: 5,
      keywords: 5,
      unchecked: 0,
    });
    expect(result.from).toMatchObject({
      requested: '2026-10-01',
      day: '2026-10-01',
      ranked: 3,
      keywords: 4,
      unchecked: 0,
    });
    expect(result.newKeywords).toBe(1);
    expect(texts(result.enteredTopTen)).toEqual([
      'streak app',
      'gewohnheiten',
      'focus timer',
      'daily goals',
    ]);
    expect(result.enteredTopTen[2]).toMatchObject({
      isNew: true,
      from: null,
      fromDepth: null,
      to: 6,
    });
    expect(texts(result.leftTopTen)).toEqual(['habit tracker']);
    expect(texts(result.newlyRanked)).toEqual(['focus timer', 'daily goals']);
    expect(result.noLongerRanked).toEqual([]);
    expect(
      result.changes.map((change) => [change.field, change.after]),
    ).toEqual([['title', 'New']]);
    expect(result.annotations.map((note) => note.label)).toEqual([
      'US launch',
      'Everywhere',
    ]);
    expect(result.checkDays).toEqual([
      '2026-10-31',
      '2026-10-21',
      '2026-10-16',
      '2026-10-01',
    ]);
  });

  it('resolves a day without checks to the check before it', async () => {
    const id = await seed();

    const result = await compare(id, '?from=2026-10-17&to=2026-10-31');

    expect(result.from).toMatchObject({
      requested: '2026-10-17',
      day: '2026-10-16',
    });
    expect(result.from.unchecked).toBe(3);
  });

  it('counts only the market asked for', async () => {
    const id = await seed();

    const result = await compare(id, '?country=de');

    expect(result.to.keywords).toBe(1);
    expect(texts(result.enteredTopTen)).toEqual(['gewohnheiten']);
    expect(result.changes.map((change) => change.after)).toEqual(['Neu']);
    expect(result.annotations.map((note) => note.label)).toEqual([
      'Everywhere',
    ]);
  });

  it('leaves paused keywords out', async () => {
    const id = await seed();

    const result = await compare(id, '?country=us');

    const listed = [
      ...result.enteredTopTen,
      ...result.leftTopTen,
      ...result.newlyRanked,
      ...result.noLongerRanked,
    ];
    expect(texts(listed)).not.toContain('paused phrase');
    expect(result.to.keywords).toBe(4);
  });

  it('never reads a day only a paused keyword was checked on', async () => {
    const id = await seed();
    await seedKeyword(id, DEFAULT_WORKSPACE_ID, {
      text: 'paused alone',
      active: false,
      ranks: [
        [addDays(TO, -5), 3],
        [addDays(TO, 2), 3],
      ],
    });

    const latest = await compare(id);
    const asked = await compare(id, '?from=2026-10-26&to=2026-10-26');

    expect(latest.to.day).toBe('2026-10-31');
    expect(asked.from.day).toBe('2026-10-21');
    expect(asked.to).toMatchObject({
      day: '2026-10-21',
      keywords: 5,
      ranked: 1,
    });
    expect(latest.checkDays).toEqual([
      '2026-10-31',
      '2026-10-21',
      '2026-10-16',
      '2026-10-01',
    ]);
  });

  it('refuses a from after its to', async () => {
    const id = await seed();

    await api
      .get(`/apps/${id}/rankings/compare?from=2026-10-20&to=2026-10-10`)
      .expect(400);
  });

  it('refuses a span over 365 days', async () => {
    const id = await seed();

    const response = await api
      .get(`/apps/${id}/rankings/compare?from=2025-10-30&to=2026-10-31`)
      .expect(400);

    expect((response.body as ApiErrorEnvelope).message).toContain(
      'Range must not exceed 365 days',
    );
  });

  it('refuses a malformed date', async () => {
    const id = await seed();

    await api.get(`/apps/${id}/rankings/compare?from=2026-13-01`).expect(400);
  });

  it.each(['2026-W40', '2026-274', '20261001'])(
    'refuses %s, an ISO 8601 form that names no day',
    async (day) => {
      const id = await seed();

      await api.get(`/apps/${id}/rankings/compare?from=${day}`).expect(400);
      await api.get(`/apps/${id}/visibility-history?to=${day}`).expect(400);
    },
  );

  it('answers 404 for an app of another workspace', async () => {
    const foreign = await createApp('compare-foreign', {
      workspaceId: OTHER_WORKSPACE,
    });
    await seedKeyword(foreign.id, OTHER_WORKSPACE, KEYWORDS[0]);

    await api.get(`/apps/${foreign.id}/rankings/compare`).expect(404);
  });

  it('reads the route under the rankings path without shadowing', async () => {
    const id = await seed();

    const series = (await api.get(`/apps/${id}/rankings`).expect(200))
      .body as RankingSeries;

    expect(Array.isArray(series.series)).toBe(true);
  });
});
