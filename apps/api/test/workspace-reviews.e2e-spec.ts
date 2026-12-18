import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import {
  ApiErrorEnvelope,
  REVIEW_LIST_APPS_MAX,
  REVIEW_REPLY_STATES,
  REVIEW_SORTS,
  ReviewReplyCounts,
  ReviewReplyState,
  WorkspaceReviewList,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const COUNT_OF_STATE: Record<ReviewReplyState, keyof ReviewReplyCounts> = {
  needs_reply: 'needsReply',
  drafted: 'drafted',
  replied: 'replied',
  updated: 'updated',
};

const NO_REVIEWS: WorkspaceReviewList = {
  reviews: [],
  nextCursor: null,
  counts: { needsReply: 0, drafted: 0, replied: 0, updated: 0 },
};

type Query = Record<string, string | number>;

describe('WorkspaceReviewsController (e2e)', () => {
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

  const list = async (query: Query = {}) =>
    (await api.get('/reviews').query(query).expect(200))
      .body as WorkspaceReviewList;

  const idsOf = (body: WorkspaceReviewList) =>
    body.reviews.map((review) => review.id);

  const walk = async (query: Query) => {
    const pages: string[][] = [];
    let cursor: string | null = null;
    do {
      const page: WorkspaceReviewList = await list({
        ...query,
        ...(cursor ? { cursor } : {}),
      });
      pages.push(idsOf(page));
      cursor = page.nextCursor;
    } while (cursor !== null && pages.length < 20);
    return pages;
  };

  it("lists every own app's reviews with the app they belong to and no competitor's", async () => {
    await seedWorkspace();

    const body = await list();

    expect(idsOf(body)).toEqual([
      'p-waiting',
      'p-updated',
      'a-waiting',
      'a-drafted',
      'a-marked',
      'p-replied-draft',
      'p-replied',
      'p-replied-undated',
      'a-undated',
    ]);
    expect(body.nextCursor).toBeNull();
    expect(body.reviews[3]).toMatchObject({
      id: 'a-drafted',
      reviewId: 'a-drafted-store',
      reply: { text: 'Reply to a-drafted' },
      app: {
        id: 'apple',
        name: 'Apple App',
        iconUrl: 'https://example.com/apple.png',
        store: 'APP_STORE',
        storeAppId: '111',
        country: 'de',
      },
    });
    expect(Object.keys(body.reviews[3].app)).toHaveLength(6);
  });

  it('answers the queue: needs reply and updated, lowest first', async () => {
    await seedWorkspace();

    const body = await list({
      replyState: 'needs_reply,updated',
      sort: 'lowest',
    });

    expect(idsOf(body)).toEqual([
      'p-updated',
      'a-waiting',
      'a-undated',
      'p-waiting',
    ]);
  });

  it.each<[string, Query]>([
    ['no other filter', {}],
    ['a star', { score: 1 }],
    ['a first day', { from: '2026-09-03' }],
    ['a store', { store: 'GOOGLE_PLAY' }],
  ])(
    'counts each state as the list of that state under %s',
    async (_, query) => {
      await seedWorkspace();

      const { counts } = await list(query);

      for (const state of REVIEW_REPLY_STATES) {
        const listed = await list({ ...query, replyState: state });
        expect([state, counts[COUNT_OF_STATE[state]]]).toEqual([
          state,
          listed.reviews.length,
        ]);
      }
    },
  );

  it('counts and lists alike at the very instant a reply or the first day starts', async () => {
    await seedApp('play', { store: Store.GOOGLE_PLAY });
    const midnight = new Date('2026-09-03T00:00:00.000Z');
    await seedReviews('play', [
      { id: 'r1', score: 1, reviewedAt: midnight, repliedAt: midnight },
      { id: 'r2', score: 1, reviewedAt: midnight },
      { id: 'r3', score: 1, reviewedAt: new Date(midnight.getTime() - 1) },
    ]);

    const replied = await list({ from: '2026-09-03', replyState: 'replied' });

    expect(idsOf(replied)).toEqual(['r1']);
    expect(idsOf(await list({ from: '2026-09-03' }))).toEqual(['r2', 'r1']);
    expect(replied.counts).toEqual({
      needsReply: 1,
      drafted: 0,
      replied: 1,
      updated: 0,
    });
  });

  it('keeps the counts of every state under a reply state filter', async () => {
    await seedWorkspace();

    const all = await list();
    const drafted = await list({ replyState: 'drafted' });
    const secondPage = await list({
      limit: 2,
      cursor: (await list({ limit: 2 })).nextCursor ?? '',
    });

    expect(all.counts).toEqual({
      needsReply: 3,
      drafted: 1,
      replied: 4,
      updated: 1,
    });
    expect(idsOf(drafted)).toEqual(['a-drafted']);
    expect(drafted.counts).toEqual(all.counts);
    expect(secondPage.counts).toEqual(all.counts);
  });

  it('filters by app, store and folder together', async () => {
    await seedWorkspace();

    expect(
      idsOf(
        await list({ appId: 'apple,play', store: 'GOOGLE_PLAY', score: 2 }),
      ),
    ).toEqual(['p-replied']);
    expect(
      idsOf(await list({ appId: 'apple,play', folderId: 'games', score: 5 })),
    ).toEqual(['a-marked']);
    expect(
      await list({ appId: 'apple', store: 'GOOGLE_PLAY', folderId: 'games' }),
    ).toEqual(NO_REVIEWS);
  });

  it.each(REVIEW_SORTS)(
    'pages through equal scores and missing dates by %s without losing one',
    async (sort) => {
      await seedApp('apple');
      await seedApp('play', { store: Store.GOOGLE_PLAY });
      await seedReviews('apple', [
        { id: 'r1', score: 1, reviewedAt: at('2026-09-01') },
        { id: 'r3', score: 1, reviewedAt: at('2026-09-01') },
        { id: 'r5', score: 1, reviewedAt: null },
        { id: 'r7', score: 4, reviewedAt: at('2026-09-01') },
      ]);
      await seedReviews('play', [
        { id: 'r2', score: 1, reviewedAt: at('2026-09-01') },
        { id: 'r4', score: 1, reviewedAt: null },
        { id: 'r6', score: 4, reviewedAt: null },
      ]);

      const whole = idsOf(await list({ sort, limit: 200 }));
      const pages = await walk({ sort, limit: 2 });

      expect([...whole].sort()).toEqual([
        'r1',
        'r2',
        'r3',
        'r4',
        'r5',
        'r6',
        'r7',
      ]);
      expect(pages.map((page) => page.length)).toEqual([2, 2, 2, 1]);
      expect(pages.flat()).toEqual(whole);
    },
  );

  it('ends with no cursor when the last page is full', async () => {
    await seedApp('apple');
    await seedReviews('apple', [
      { id: 'r1', score: 1, reviewedAt: at('2026-09-01') },
      { id: 'r2', score: 1, reviewedAt: at('2026-09-02') },
    ]);

    expect(await walk({ limit: 1 })).toEqual([['r2'], ['r1']]);
    expect((await list({ limit: 2 })).nextCursor).toBeNull();
  });

  it('a reply written between two pages moves nothing', async () => {
    await seedWorkspace();
    const query = { replyState: 'needs_reply', sort: 'lowest', limit: 1 };
    const first = await list(query);
    expect(idsOf(first)).toEqual(['a-waiting']);

    await seedReply('apple', 'a-waiting', at('2026-09-08'));
    const second = await list({ ...query, cursor: first.nextCursor ?? '' });

    expect(idsOf(second)).toEqual(['a-undated']);
    expect(second.counts).toMatchObject({ needsReply: 2, replied: 5 });
  });

  it('leaves undated reviews out once a first day is set, and last without one', async () => {
    await seedWorkspace();

    const since = await list({ from: '2026-09-04', replyState: 'needs_reply' });
    const anyTime = await list({ replyState: 'needs_reply' });

    expect(idsOf(since)).toEqual(['p-waiting', 'a-waiting']);
    expect(since.counts.needsReply).toBe(2);
    expect(idsOf(anyTime)).toEqual(['p-waiting', 'a-waiting', 'a-undated']);
  });

  it.each<[string, Query]>([
    ['an unknown app', { appId: 'missing' }],
    ['a competitor', { appId: 'rival' }],
    ['an unknown folder', { folderId: 'missing' }],
  ])('answers an empty list for %s', async (_, query) => {
    await seedWorkspace();

    expect(await list(query)).toEqual(NO_REVIEWS);
  });

  it.each<[string, string, Query]>([
    ['a cursor it did not write', 'cursor', { cursor: 'abc' }],
    ['a cursor that is too long', 'cursor', { cursor: 'a'.repeat(201) }],
    ['an unknown state', 'replyState', { replyState: 'needs_reply,nope' }],
    ['an unknown store', 'store', { store: 'AMAZON' }],
    ['six stars', 'score', { score: 6 }],
    ['a day that does not exist', 'from', { from: '2026-13-01' }],
    ['a limit past the most', 'limit', { limit: 201 }],
    ['an unknown sort', 'sort', { sort: 'oldest' }],
    ['a folder id that is too long', 'folderId', { folderId: 'f'.repeat(65) }],
    ['an app id that is too long', 'appId', { appId: 'a'.repeat(65) }],
    [
      'too many apps',
      'appId',
      {
        appId: Array.from(
          { length: REVIEW_LIST_APPS_MAX + 1 },
          (_, index) => `app-${index}`,
        ).join(','),
      },
    ],
  ])('refuses %s', async (_, field, query) => {
    const response = await api.get('/reviews').query(query).expect(400);

    expect(
      JSON.stringify((response.body as ApiErrorEnvelope).message),
    ).toContain(field);
  });

  it('answers a workspace with no apps', async () => {
    expect(await list()).toEqual(NO_REVIEWS);
  });
});
