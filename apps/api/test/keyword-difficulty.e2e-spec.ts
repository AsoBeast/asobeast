import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import {
  ApiErrorEnvelope,
  CURRENT_FORMULA_VERSIONS,
  KeywordDifficulty,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const apps = (
  length: number,
  of: (position: number) => Record<string, unknown> = () => ({}),
) =>
  Array.from({ length }, (_, index) => ({
    storeAppId: `store-${index + 1}`,
    title: `Trivia ${index + 1}`,
    ratingCount: 50_000 - index,
    ...of(index + 1),
  }));

describe('KeywordDifficulty (e2e)', () => {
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

  const track = async (text: string, store: Store = Store.APP_STORE) => {
    const tracked = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        storeAppId: 'own',
        country: 'us',
        name: 'Own',
      },
    });
    const keyword = await prisma.keyword.create({
      data: { text, store, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: { appId: tracked.id, keywordId: keyword.id, source: 'MANUAL' },
    });
    return keyword;
  };

  const score = (
    keyword: { id: string; store: Store },
    stats: Prisma.InputJsonObject,
    {
      day = '2026-07-02',
      formulaVersion = CURRENT_FORMULA_VERSIONS[keyword.store],
    } = {},
  ) =>
    prisma.keywordMetric.create({
      data: {
        keywordId: keyword.id,
        date: new Date(day),
        traffic: 5,
        difficulty: 5,
        stats,
        formulaVersion,
      },
    });

  const read = async (keywordId: string) =>
    (await api.get(`/keywords/${keywordId}/difficulty`).expect(200))
      .body as KeywordDifficulty;

  it('answers three tiers for an App Store page from its newest score', async () => {
    const keyword = await track('quiz');
    await score(keyword, { top10: apps(1) }, { day: '2026-07-01' });
    await score(keyword, {
      resultCount: 200,
      top10: apps(10),
      competitors: apps(25),
    });

    const body = await read(keyword.id);

    expect(body).toMatchObject({
      keywordId: keyword.id,
      text: 'quiz',
      signals: ['titleGap'],
      scoredOn: '2026-07-02',
    });
    expect(body.tiers.map(({ top, apps: held }) => [top, held])).toEqual([
      [5, 5],
      [10, 10],
      [20, 20],
    ]);
    expect(body.tiers[2].weakestApp).toEqual({
      storeAppId: 'store-20',
      title: 'Trivia 20',
      ratingCount: 49_981,
      position: 20,
    });
    expect(body).not.toHaveProperty('entryDifficulty100');
    expect(body).not.toHaveProperty('scoreOutdated');
  });

  it('answers no top 20 on Google Play', async () => {
    const keyword = await track('quiz', Store.GOOGLE_PLAY);
    await score(keyword, { resultCount: 30, top10: apps(10) });

    expect((await read(keyword.id)).tiers.map(({ top }) => top)).toEqual([
      5, 10,
    ]);
  });

  it('adds the difficulty without the leader on a brand page', async () => {
    const keyword = await track('geoguessr');
    await score(keyword, {
      resultCount: 30,
      top10: apps(10, (position) =>
        position === 1
          ? { title: 'GeoGuessr', ratingCount: 1_000_000 }
          : { ratingCount: 800 },
      ),
    });

    const body = await read(keyword.id);

    expect(body.entryDifficulty100).toBe(13);
    expect(body.tiers[1].difficulty100).toBe(19);
  });

  it('leaves the brand difficulty out when no other app is on the page', async () => {
    const keyword = await track('geoguessr');
    await score(keyword, {
      resultCount: 1,
      top10: [{ title: 'GeoGuessr', ratingCount: 1_000_000 }],
    });

    expect(await read(keyword.id)).not.toHaveProperty('entryDifficulty100');
  });

  it('judges no signal on a page of six results', async () => {
    const keyword = await track('quiz');
    await score(keyword, {
      resultCount: 6,
      top10: apps(6, () => ({ ratingCount: 3, daysSinceRelease: 3 })),
      competitors: apps(6),
    });

    const body = await read(keyword.id);

    expect(body.tiers.map(({ apps: held }) => held)).toEqual([5, 6]);
    expect(body.signals).toEqual([]);
  });

  it('says when the results were scored with an older formula', async () => {
    const keyword = await track('quiz');
    await score(
      keyword,
      { resultCount: 30, top10: apps(10) },
      { formulaVersion: 'app-store-v1' },
    );

    expect((await read(keyword.id)).scoreOutdated).toBe(true);
  });

  it('answers empty for a keyword without a score', async () => {
    const keyword = await track('quiz');

    expect(await read(keyword.id)).toEqual({
      keywordId: keyword.id,
      text: 'quiz',
      tiers: [],
      signals: [],
      scoredOn: null,
    });
  });

  it('refuses a keyword the workspace does not track', async () => {
    const keyword = await prisma.keyword.create({
      data: { text: 'quiz', store: Store.APP_STORE, country: 'us' },
    });
    await score(keyword, { top10: apps(10) });

    const response = await api
      .get(`/keywords/${keyword.id}/difficulty`)
      .expect(404);

    expect((response.body as ApiErrorEnvelope).message).toBe(
      `Keyword ${keyword.id} not found`,
    );
  });
});
