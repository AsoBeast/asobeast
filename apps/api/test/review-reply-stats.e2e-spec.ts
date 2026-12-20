import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import { ReviewReplyStats, WorkspaceReviewList } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const HOUR_MS = 3_600_000;

const EVERY_APP = '/reviews/reply-stats';
const statsOf = (appId: string) => `/apps/${appId}/reviews/reply-stats`;

type Query = Record<string, string>;

describe('ReviewReplyStatsController (e2e)', () => {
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
      'TRUNCATE TABLE "App", "AppFolder", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const at = (day: string) => new Date(`${day}T08:00:00.000Z`);

  const seedApp = (
    id: string,
    data: Partial<Prisma.AppUncheckedCreateInput> = {},
  ) =>
    prisma.app.create({
      data: {
        id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: `${id}-store`,
        country: 'us',
        name: id,
        ...data,
      },
    });

  const seedReviews = (
    appId: string,
    reviews: (Pick<Prisma.ReviewCreateManyInput, 'id' | 'score'> &
      Partial<Prisma.ReviewCreateManyInput>)[],
  ) =>
    prisma.review.createMany({
      data: reviews.map((review) => ({
        appId,
        reviewId: `${review.id}-store`,
        text: `Text of ${review.id}`,
        ...review,
      })),
    });

  const seedReply = (
    appId: string,
    reviewId: string,
    repliedAt: Date | null = null,
  ) =>
    prisma.reviewReply.create({
      data: {
        reviewId,
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        text: `Reply to ${reviewId}`,
        repliedAt,
      },
    });

  const seedWorkspace = async () => {
    const folder = await prisma.appFolder.create({
      data: { id: 'games', workspaceId: DEFAULT_WORKSPACE_ID, name: 'Games' },
    });
    await seedApp('apple', {
      name: 'Apple App',
      iconUrl: 'https://example.com/apple.png',
      storeAppId: '111',
      country: 'de',
      folderId: folder.id,
    });
    await seedApp('play', {
      store: Store.GOOGLE_PLAY,
      storeAppId: 'com.example.play',
    });
    await seedApp('rival', { isCompetitor: true, primaryAppId: 'apple' });

    await seedReviews('apple', [
      { id: 'a-waiting', score: 1, reviewedAt: at('2026-09-04') },
      { id: 'a-drafted', score: 1, reviewedAt: at('2026-09-03') },
      { id: 'a-marked', score: 5, reviewedAt: at('2026-09-02') },
      { id: 'a-undated', score: 1, reviewedAt: null },
    ]);
    await seedReply('apple', 'a-drafted');
    await seedReply('apple', 'a-marked', at('2026-09-05'));

    await seedReviews('play', [
      { id: 'p-waiting', score: 3, reviewedAt: at('2026-09-06') },
      {
        id: 'p-updated',
        score: 1,
        reviewedAt: at('2026-09-05'),
        repliedAt: at('2026-09-01'),
      },
      {
        id: 'p-replied',
        score: 2,
        reviewedAt: at('2026-08-01'),
        repliedAt: at('2026-08-02'),
      },
      {
        id: 'p-replied-draft',
        score: 1,
        reviewedAt: at('2026-08-03'),
        repliedAt: at('2026-08-04'),
      },
      {
        id: 'p-replied-undated',
        score: 1,
        reviewedAt: null,
        repliedAt: at('2026-08-04'),
      },
    ]);
    await seedReply('play', 'p-replied-draft');

    await seedReviews('rival', [
      { id: 'r-waiting', score: 1, reviewedAt: at('2026-09-07') },
    ]);
  };

  const read = async (
    path: string,
    query: Query = {},
  ): Promise<ReviewReplyStats> =>
    (await api.get(path).query(query).expect(200)).body as ReviewReplyStats;

  const WRITTEN = at('2026-09-10');

  const answeredAfter = (hours: number) => {
    const repliedAt = new Date(WRITTEN.getTime() + hours * HOUR_MS);
    return {
      id: `after-${hours}`,
      score: 1,
      reviewedAt: WRITTEN,
      repliedAt,
      firstReviewedAt: WRITTEN,
      firstRepliedAt: repliedAt,
    };
  };

  const seedAnswered = (appId: string, hours: number[]) =>
    seedReviews(appId, hours.map(answeredAfter));

  it('counts store replies and marks, leaves drafts out', async () => {
    await seedWorkspace();

    expect(await read(statsOf('apple'))).toEqual({
      reviews: 4,
      replied: 1,
      byScore: [
        { score: 5, reviews: 1, replied: 1 },
        { score: 4, reviews: 0, replied: 0 },
        { score: 3, reviews: 0, replied: 0 },
        { score: 2, reviews: 0, replied: 0 },
        { score: 1, reviews: 3, replied: 0 },
      ],
      timedReplies: 0,
      medianReplySeconds: null,
    });
    expect(await read(statsOf('play'))).toMatchObject({
      reviews: 5,
      replied: 4,
    });
  });

  it('agrees with the counts of the list', async () => {
    await seedWorkspace();

    for (const query of [{}, { from: '2026-08-02' }, { from: '2026-09-04' }]) {
      const { counts } = (await api.get('/reviews').query(query).expect(200))
        .body as WorkspaceReviewList;
      const { needsReply, drafted, replied, updated } = counts;

      expect(await read(EVERY_APP, query)).toMatchObject({
        reviews: needsReply + drafted + replied + updated,
        replied: replied + updated,
      });
    }
  });

  it('leaves competitors out of the workspace answer', async () => {
    await seedWorkspace();

    expect(await read(EVERY_APP)).toMatchObject({ reviews: 9, replied: 5 });
    expect(await read(EVERY_APP, { appId: 'rival' })).toMatchObject({
      reviews: 0,
    });
  });

  it('takes the median from five replies on', async () => {
    await seedApp('apple');
    await seedAnswered('apple', [1, 2, 3, 40]);

    expect(await read(statsOf('apple'))).toMatchObject({
      timedReplies: 4,
      medianReplySeconds: null,
    });

    await seedAnswered('apple', [9]);

    expect(await read(statsOf('apple'))).toMatchObject({
      timedReplies: 5,
      medianReplySeconds: 10_800,
    });
  });

  it('takes the middle of two for an even number', async () => {
    await seedApp('apple');
    await seedAnswered('apple', [1, 2, 3, 9, 10, 40]);

    expect(await read(EVERY_APP)).toMatchObject({
      timedReplies: 6,
      medianReplySeconds: 21_600,
    });
  });

  it('moves the rate and never the time when a backlog is marked today', async () => {
    const backlog = Array.from({ length: 10 }, (_, index) => `old-${index}`);
    await seedApp('apple');
    await seedAnswered('apple', [1, 2, 3, 9, 40]);
    await seedReviews(
      'apple',
      backlog.map((id) => ({
        id,
        score: 2,
        reviewedAt: at('2025-09-10'),
        firstReviewedAt: at('2025-09-10'),
      })),
    );
    const before = await read(statsOf('apple'));

    for (const id of backlog) {
      await api
        .patch(`/apps/apple/reviews/${id}/reply`)
        .send({ text: `Answered ${id}`, replied: true })
        .expect(200);
    }

    const after = await read(statsOf('apple'));
    expect(before).toMatchObject({ reviews: 15, replied: 5 });
    expect(after).toMatchObject({
      reviews: 15,
      replied: 15,
      timedReplies: before.timedReplies,
      medianReplySeconds: before.medianReplySeconds,
    });
  });

  it('leaves out a reply older than its review and a reply with an unknown date', async () => {
    await seedApp('apple');
    await seedAnswered('apple', [1, 2, 3, 9, 40, -5]);
    await seedReviews('apple', [
      { id: 'unknown', score: 2, reviewedAt: WRITTEN, repliedAt: WRITTEN },
      {
        id: 'unknown-review-date',
        score: 2,
        reviewedAt: WRITTEN,
        repliedAt: WRITTEN,
        firstRepliedAt: WRITTEN,
      },
    ]);

    expect(await read(statsOf('apple'))).toMatchObject({
      reviews: 8,
      replied: 8,
      timedReplies: 5,
      medianReplySeconds: 10_800,
    });
  });

  it.each<[string, Query, number, number]>([
    ['the first day', { from: '2026-09-05' }, 2, 1],
    ['one app', { appId: 'apple' }, 4, 1],
    ['several apps', { appId: 'apple,play' }, 9, 5],
    ['the store', { store: 'GOOGLE_PLAY' }, 5, 4],
    ['the folder', { folderId: 'games' }, 4, 1],
    ['the folder and the day', { folderId: 'games', from: '2026-09-03' }, 2, 0],
  ])('follows %s', async (_, query, reviews, replied) => {
    await seedWorkspace();

    expect(await read(EVERY_APP, query)).toMatchObject({ reviews, replied });
  });

  it('starts at midnight UTC of the first day', async () => {
    await seedApp('apple');
    await seedReviews('apple', [
      {
        id: 'before',
        score: 1,
        reviewedAt: new Date('2026-09-04T23:59:59.999Z'),
      },
      { id: 'at', score: 1, reviewedAt: new Date('2026-09-05T00:00:00.000Z') },
    ]);

    expect(await read(statsOf('apple'), { from: '2026-09-05' })).toMatchObject({
      reviews: 1,
    });
  });

  it('leaves out undated reviews once a day is given', async () => {
    await seedWorkspace();

    expect(await read(EVERY_APP, { from: '2000-01-01' })).toMatchObject({
      reviews: 7,
      replied: 4,
    });
    expect(await read(EVERY_APP)).toMatchObject({ reviews: 9, replied: 5 });
  });

  it.each<[string, Query]>([
    ['app', { appId: 'nope' }],
    ['folder', { folderId: 'nope' }],
  ])('answers zeros for an unknown %s filter', async (_, query) => {
    await seedWorkspace();

    expect(await read(EVERY_APP, query)).toMatchObject({
      reviews: 0,
      replied: 0,
      timedReplies: 0,
      medianReplySeconds: null,
    });
  });

  it('answers 404 for an unknown app', async () => {
    await api.get(statsOf('nope')).expect(404);
  });

  it('answers 400 for a day that does not exist and an unknown store', async () => {
    await seedApp('apple');

    await api.get(statsOf('apple')).query({ from: '2026-02-30' }).expect(400);
    await api.get(EVERY_APP).query({ from: '2026-13-01' }).expect(400);
    await api.get(EVERY_APP).query({ store: 'WINDOWS' }).expect(400);
  });
});
