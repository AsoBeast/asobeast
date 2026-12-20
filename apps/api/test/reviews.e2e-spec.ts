import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  addUtcDays,
  ApiErrorEnvelope,
  RatingsHistogram,
  ReviewList,
  ReviewThemes,
  utcDayOf,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ReviewsService } from '../src/reviews/reviews.service';
import { GOOGLE_PLAY_LIB } from '../src/store-providers/google-play.lib';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { asWorkspace } from './helpers/tenancy';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';

describe('ReviewsController (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  const playReviews = jest.fn();

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GOOGLE_PLAY_LIB)
      .useValue({ reviews: playReviews })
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
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seedApp = async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '111',
        country: 'us',
        name: 'Mine',
      },
    });
    await prisma.review.createMany({
      data: [
        {
          appId: created.id,
          reviewId: 'r1',
          score: 5,
          text: 'Love it',
          version: '2.0.0',
          reviewedAt: new Date('2026-07-10T00:00:00Z'),
        },
        {
          appId: created.id,
          reviewId: 'r2',
          score: 1,
          text: 'Broken',
          version: '1.0.0',
          reviewedAt: new Date('2026-07-11T00:00:00Z'),
        },
        {
          appId: created.id,
          reviewId: 'r3',
          score: 1,
          text: 'Crashes',
          version: '2.0.0',
          reviewedAt: new Date('2026-07-12T00:00:00Z'),
        },
      ],
    });
    return created;
  };

  const seedReplies = async (appId: string) => {
    const rows = await prisma.review.findMany({
      where: { appId, reviewId: { in: ['r2', 'r3'] } },
      select: { id: true, reviewId: true },
    });
    const idOf = (reviewId: string) => {
      const row = rows.find((candidate) => candidate.reviewId === reviewId);
      if (!row) throw new Error(`seed review ${reviewId} not found`);
      return row.id;
    };
    await prisma.reviewReply.createMany({
      data: [
        {
          reviewId: idOf('r2'),
          appId,
          workspaceId: DEFAULT_WORKSPACE_ID,
          text: 'Sorry about that',
        },
        {
          reviewId: idOf('r3'),
          appId,
          workspaceId: DEFAULT_WORKSPACE_ID,
          text: 'Fixed in 2.0.1',
          repliedAt: new Date('2026-07-13T00:00:00Z'),
        },
      ],
    });
  };

  const listReviews = async (appId: string, query = '') =>
    (await api.get(`/apps/${appId}/reviews${query}`).expect(200))
      .body as ReviewList;

  const idsOf = (list: ReviewList) =>
    list.reviews.map((review) => review.reviewId);

  it('stores the developer reply state a Google Play sync returns', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.app',
        country: 'us',
        name: 'Play App',
      },
    });
    const replied = new Date('2026-09-02T08:00:00.000Z');
    jest.spyOn(app.get(StoreProviderRegistry), 'get').mockReturnValue({
      store: Store.GOOGLE_PLAY,
      reviews: jest.fn().mockResolvedValue([
        {
          reviewId: 'g1',
          userName: 'a',
          score: 2,
          text: 'Crashes',
          updatedAt: new Date('2026-09-01T10:00:00.000Z'),
          repliedAt: replied,
          replyText: 'Thanks, fixed in 2.1',
        },
        {
          reviewId: 'g2',
          userName: 'b',
          score: 5,
          text: 'Great',
          updatedAt: new Date('2026-09-01T11:00:00.000Z'),
        },
      ]),
    } as unknown as ReturnType<StoreProviderRegistry['get']>);

    await asWorkspace(app, () =>
      app
        .get(ReviewsService)
        .syncReviews({ appId: created.id, pages: 1, backfill: true }),
    );

    const rows = await prisma.review.findMany({
      where: { appId: created.id },
      orderBy: { reviewId: 'asc' },
      select: {
        reviewId: true,
        repliedAt: true,
        replyCheckedAt: true,
        replyText: true,
      },
    });
    expect(rows[0]).toMatchObject({
      reviewId: 'g1',
      repliedAt: replied,
      replyText: 'Thanks, fixed in 2.1',
    });
    expect(rows[0].replyCheckedAt).not.toBeNull();
    expect(rows[1]).toMatchObject({
      reviewId: 'g2',
      repliedAt: null,
      replyText: null,
    });

    const response = await api.get(`/apps/${created.id}/reviews`).expect(200);
    const body = response.body as ReviewList;
    expect(
      body.reviews.map(({ reviewId, repliedAt, replyText }) => ({
        reviewId,
        repliedAt,
        replyText,
      })),
    ).toEqual([
      { reviewId: 'g2', repliedAt: null, replyText: null },
      {
        reviewId: 'g1',
        repliedAt: replied.toISOString(),
        replyText: 'Thanks, fixed in 2.1',
      },
    ]);
  });

  it('fills and refreshes the reply text of a review it already stored', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.edited',
        country: 'us',
        name: 'Play App',
      },
    });
    await prisma.review.create({
      data: { appId: created.id, reviewId: 'g1', score: 2, text: 'Crashes' },
    });
    const syncWith = async (replyText: string) => {
      jest.spyOn(app.get(StoreProviderRegistry), 'get').mockReturnValue({
        store: Store.GOOGLE_PLAY,
        reviews: jest.fn().mockResolvedValue([
          {
            reviewId: 'g1',
            score: 2,
            text: 'Crashes',
            repliedAt: new Date('2026-09-02T08:00:00.000Z'),
            replyText,
          },
        ]),
      } as unknown as ReturnType<StoreProviderRegistry['get']>);
      await asWorkspace(app, () =>
        app
          .get(ReviewsService)
          .syncReviews({ appId: created.id, pages: 1, backfill: true }),
      );
      return prisma.review.findFirstOrThrow({
        where: { appId: created.id, reviewId: 'g1' },
        select: { replyText: true },
      });
    };

    await expect(syncWith('We are on it')).resolves.toEqual({
      replyText: 'We are on it',
    });
    await expect(syncWith('Fixed in 2.1')).resolves.toEqual({
      replyText: 'Fixed in 2.1',
    });
  });

  it('takes the edit of a play review and lists it as updated after the reply', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.updated',
        country: 'us',
        name: 'Play App',
      },
    });
    await prisma.review.create({
      data: {
        appId: created.id,
        reviewId: 'g1',
        score: 1,
        text: 'Crashes on start',
        version: '2.0.0',
        reviewedAt: new Date('2026-09-01T08:00:00.000Z'),
        repliedAt: new Date('2026-09-02T08:00:00.000Z'),
        replyText: 'Fixed in 2.0.1',
      },
    });
    jest.spyOn(app.get(StoreProviderRegistry), 'get').mockReturnValue({
      store: Store.GOOGLE_PLAY,
      reviews: jest.fn().mockResolvedValue([
        {
          reviewId: 'g1',
          score: 5,
          text: 'Works now, thanks',
          version: '2.0.1',
          updatedAt: new Date('2026-09-05T08:00:00.000Z'),
          repliedAt: new Date('2026-09-02T08:00:00.000Z'),
          replyText: 'Fixed in 2.0.1',
        },
      ]),
    } as unknown as ReturnType<StoreProviderRegistry['get']>);

    await asWorkspace(app, () =>
      app
        .get(ReviewsService)
        .syncReviews({ appId: created.id, pages: 1, backfill: true }),
    );

    const updated = await listReviews(created.id, '?replyState=updated');
    expect(updated.reviews).toEqual([
      expect.objectContaining({
        score: 5,
        text: 'Works now, thanks',
        version: '2.0.1',
        reviewedAt: '2026-09-05T08:00:00.000Z',
        repliedAt: '2026-09-02T08:00:00.000Z',
      }),
    ]);
    expect(updated.counts).toEqual({
      needsReply: 0,
      drafted: 0,
      replied: 0,
      updated: 1,
    });
    expect((await listReviews(created.id, '?replyState=replied')).total).toBe(
      0,
    );
    const afterEdit = await listReviews(
      created.id,
      '?replyState=updated&from=2026-09-06',
    );
    expect(afterEdit.total).toBe(0);
    expect(afterEdit.counts?.updated).toBe(0);
  });

  describe('the first reply of a play review', () => {
    const day = (date: string) => new Date(`${date}T08:00:00.000Z`);

    const seedPlayApp = () =>
      prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.GOOGLE_PLAY,
          storeAppId: 'com.example.facts',
          country: 'us',
          name: 'Play App',
        },
      });

    const syncAnswer = async (
      appId: string,
      reviews: {
        reviewId: string;
        score: number;
        updatedAt: Date;
        repliedAt?: Date;
      }[],
    ) => {
      jest.spyOn(app.get(StoreProviderRegistry), 'get').mockReturnValue({
        store: Store.GOOGLE_PLAY,
        reviews: jest
          .fn()
          .mockResolvedValue(
            reviews.map((review) => ({ text: 'Crashes on start', ...review })),
          ),
      } as unknown as ReturnType<StoreProviderRegistry['get']>);
      await asWorkspace(app, () =>
        app
          .get(ReviewsService)
          .syncReviews({ appId, pages: 1, backfill: true }),
      );
      return prisma.review.findMany({
        where: { appId },
        orderBy: { reviewId: 'asc' },
        select: {
          firstReviewedAt: true,
          firstRepliedAt: true,
          scoreAtReply: true,
          score: true,
        },
      });
    };

    const factsAfterSync = async (
      appId: string,
      answer: { score: number; updatedAt: Date; repliedAt?: Date },
    ) => {
      const rows = await syncAnswer(appId, [{ reviewId: 'g1', ...answer }]);
      expect(rows).toHaveLength(1);
      return rows[0];
    };

    it('keeps the first reply and the score it answered through later edits', async () => {
      const { id } = await seedPlayApp();

      await expect(
        factsAfterSync(id, { score: 2, updatedAt: day('2026-09-01') }),
      ).resolves.toEqual({
        firstReviewedAt: day('2026-09-01'),
        firstRepliedAt: null,
        scoreAtReply: null,
        score: 2,
      });

      const answered = {
        firstReviewedAt: day('2026-09-01'),
        firstRepliedAt: day('2026-09-04'),
        scoreAtReply: 1,
      };
      await expect(
        factsAfterSync(id, {
          score: 1,
          updatedAt: day('2026-09-03'),
          repliedAt: day('2026-09-04'),
        }),
      ).resolves.toEqual({ ...answered, score: 1 });
      await expect(
        factsAfterSync(id, {
          score: 5,
          updatedAt: day('2026-09-06'),
          repliedAt: day('2026-09-04'),
        }),
      ).resolves.toEqual({ ...answered, score: 5 });
      await expect(
        factsAfterSync(id, {
          score: 5,
          updatedAt: day('2026-09-06'),
          repliedAt: day('2026-09-08'),
        }),
      ).resolves.toEqual({ ...answered, score: 5 });
    });

    it('keeps the old score when an edit and an older reply arrive together', async () => {
      const { id } = await seedPlayApp();
      await factsAfterSync(id, { score: 1, updatedAt: day('2026-09-01') });

      await expect(
        factsAfterSync(id, {
          score: 5,
          updatedAt: day('2026-09-05'),
          repliedAt: day('2026-09-02'),
        }),
      ).resolves.toEqual({
        firstReviewedAt: day('2026-09-01'),
        firstRepliedAt: day('2026-09-02'),
        scoreAtReply: 1,
        score: 5,
      });
    });

    it('stores answered and unanswered reviews of one answer side by side', async () => {
      const { id } = await seedPlayApp();

      await expect(
        syncAnswer(id, [
          { reviewId: 'g1', score: 4, updatedAt: day('2026-09-01') },
          {
            reviewId: 'g2',
            score: 2,
            updatedAt: day('2026-09-02'),
            repliedAt: day('2026-09-03'),
          },
        ]),
      ).resolves.toEqual([
        {
          firstReviewedAt: day('2026-09-01'),
          firstRepliedAt: null,
          scoreAtReply: null,
          score: 4,
        },
        {
          firstReviewedAt: day('2026-09-02'),
          firstRepliedAt: day('2026-09-03'),
          scoreAtReply: 2,
          score: 2,
        },
      ]);
    });
  });

  it('stores a Google Play review that has a rating and no text next to the others', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.maxmpz.audioplayer.unlock',
        country: 'nl',
        name: 'Poweramp Full Version Unlocker',
      },
    });
    playReviews.mockResolvedValue({
      data: [
        {
          id: 'with-text',
          userName: 'Een Google-gebruiker',
          date: '2026-09-01T10:00:00.000Z',
          score: 4,
          title: null,
          text: 'Works well',
          version: '3.1',
        },
        {
          id: 'rating-only',
          userName: 'Een Google-gebruiker',
          date: '2014-02-12T09:59:24.595Z',
          score: 5,
          title: null,
          version: '2-build-26',
        },
      ],
      nextPaginationToken: null,
    });

    await asWorkspace(app, () =>
      app
        .get(ReviewsService)
        .syncReviews({ appId: created.id, pages: 1, backfill: true }),
    );

    const response = await api.get(`/apps/${created.id}/reviews`).expect(200);
    const body = response.body as ReviewList;
    expect(body.total).toBe(2);
    expect(
      body.reviews.map(({ reviewId, text }) => ({ reviewId, text })),
    ).toEqual([
      { reviewId: 'with-text', text: 'Works well' },
      { reviewId: 'rating-only', text: '' },
    ]);
  });

  it('returns a 404 envelope for an unknown app id', async () => {
    const response = await api.get('/apps/missing/reviews').expect(404);

    const body = response.body as ApiErrorEnvelope;
    expect(body.statusCode).toBe(404);
    expect(body.path).toBe('/apps/missing/reviews');
    expect(typeof body.message).toBe('string');
  });

  it('lists reviews newest first with the version facet', async () => {
    const seeded = await seedApp();

    const response = await api.get(`/apps/${seeded.id}/reviews`).expect(200);

    const body = response.body as ReviewList;
    expect(body.total).toBe(3);
    expect(body.reviews.map((review) => review.reviewId)).toEqual([
      'r3',
      'r2',
      'r1',
    ]);
    expect(body.versions).toEqual(['2.0.0', '1.0.0']);
    for (const review of body.reviews) {
      expect(review).toMatchObject({ repliedAt: null, replyText: null });
    }
  });

  it('lists the version facet newest version first, not alphabetically', async () => {
    const seeded = await seedApp();
    await prisma.review.createMany({
      data: ['3.123.1', '3.95.0', '3.67.0', '450.0.0.24.77', '6.12.2'].map(
        (version, index) => ({
          appId: seeded.id,
          reviewId: `v${index}`,
          score: 4,
          text: 'Fine',
          version,
          reviewedAt: new Date('2026-07-01T00:00:00Z'),
        }),
      ),
    });

    const response = await api.get(`/apps/${seeded.id}/reviews`).expect(200);

    expect((response.body as ReviewList).versions).toEqual([
      '450.0.0.24.77',
      '6.12.2',
      '3.123.1',
      '3.95.0',
      '3.67.0',
      '2.0.0',
      '1.0.0',
    ]);
  });

  it('lists undated reviews after the dated ones and outside the limit', async () => {
    const seeded = await seedApp();
    await prisma.review.create({
      data: {
        appId: seeded.id,
        reviewId: 'r0',
        score: 3,
        text: 'Undated',
        reviewedAt: null,
      },
    });

    const all = await api.get(`/apps/${seeded.id}/reviews`).expect(200);
    expect(
      (all.body as ReviewList).reviews.map((review) => review.reviewId),
    ).toEqual(['r3', 'r2', 'r1', 'r0']);

    const limited = await api
      .get(`/apps/${seeded.id}/reviews`)
      .query({ limit: 3 })
      .expect(200);
    expect(
      (limited.body as ReviewList).reviews.map((review) => review.reviewId),
    ).toEqual(['r3', 'r2', 'r1']);
  });

  it('breaks a reviewedAt tie by descending id at the limit', async () => {
    const seeded = await seedApp();
    const reviewedAt = new Date('2026-07-13T00:00:00Z');
    await prisma.review.createMany({
      data: [
        {
          id: 'review-tie-b',
          appId: seeded.id,
          reviewId: 'tie-b',
          score: 3,
          text: 'Tie B',
          reviewedAt,
        },
        {
          id: 'review-tie-a',
          appId: seeded.id,
          reviewId: 'tie-a',
          score: 3,
          text: 'Tie A',
          reviewedAt,
        },
      ],
    });

    const limited = await api
      .get(`/apps/${seeded.id}/reviews`)
      .query({ limit: 1 })
      .expect(200);
    expect(
      (limited.body as ReviewList).reviews.map((review) => review.reviewId),
    ).toEqual(['tie-b']);
  });

  it('filters by star and version', async () => {
    const seeded = await seedApp();

    const response = await api
      .get(`/apps/${seeded.id}/reviews`)
      .query({ score: 1, version: '2.0.0' })
      .expect(200);

    const body = response.body as ReviewList;
    expect(body.total).toBe(1);
    expect(body.reviews.map((review) => review.reviewId)).toEqual(['r3']);
  });

  const seedSnapshot = async (store: Store, raw: object) => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        storeAppId: store === Store.GOOGLE_PLAY ? 'com.example.app' : '222',
        country: 'us',
        name: 'Snapshotted',
      },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: created.id,
        title: 'Snapshotted',
        description: 'desc',
        raw,
      },
    });
    return created;
  };

  it('reports the ratings distribution for a Play app', async () => {
    const seeded = await seedSnapshot(Store.GOOGLE_PLAY, {
      histogram: { '1': 10, '2': 20, '3': 30, '4': 40, '5': 100 },
    });

    const response = await api
      .get(`/apps/${seeded.id}/reviews/histogram`)
      .expect(200);

    const body = response.body as RatingsHistogram;
    expect(body.available).toBe(true);
    expect(body.counts).toEqual({
      '1': 10,
      '2': 20,
      '3': 30,
      '4': 40,
      '5': 100,
    });
    expect(body.total).toBe(200);
    expect(body.capturedAt).not.toBeNull();
  });

  it('reports no histogram for an App Store app', async () => {
    const seeded = await seedSnapshot(Store.APP_STORE, {
      histogram: { '1': 1, '2': 1, '3': 1, '4': 1, '5': 1 },
    });

    const response = await api
      .get(`/apps/${seeded.id}/reviews/histogram`)
      .expect(200);

    expect(response.body as RatingsHistogram).toEqual({
      available: false,
      counts: null,
      total: null,
      capturedAt: null,
    });
  });

  it('lists every review with its reply state', async () => {
    const seeded = await seedApp();
    await seedReplies(seeded.id);

    const body = await listReviews(seeded.id);

    const byId = Object.fromEntries(
      body.reviews.map((review) => [review.reviewId, review]),
    );
    expect(byId.r1.reply).toBeNull();
    expect(byId.r2.reply).toMatchObject({
      text: 'Sorry about that',
      tone: null,
      model: null,
      generatedAt: null,
      repliedAt: null,
    });
    expect(byId.r3.reply?.repliedAt).toBe('2026-07-13T00:00:00.000Z');
    expect(body.counts).toEqual({
      needsReply: 1,
      drafted: 1,
      replied: 1,
      updated: 0,
    });
  });

  it('filters to the reviews that need a reply', async () => {
    const seeded = await seedApp();
    await seedReplies(seeded.id);

    const body = await listReviews(seeded.id, '?replyState=needs_reply');

    expect(idsOf(body)).toEqual(['r1']);
    expect(body.total).toBe(1);
    expect(body.counts).toEqual({
      needsReply: 1,
      drafted: 1,
      replied: 1,
      updated: 0,
    });
  });

  it('filters to drafted and replied', async () => {
    const seeded = await seedApp();
    await seedReplies(seeded.id);

    expect(idsOf(await listReviews(seeded.id, '?replyState=drafted'))).toEqual([
      'r2',
    ]);
    expect(idsOf(await listReviews(seeded.id, '?replyState=replied'))).toEqual([
      'r3',
    ]);
  });

  it('counts a google play reply the store shows as replied', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.replied',
        country: 'us',
        name: 'Play App',
      },
    });
    await prisma.review.createMany({
      data: [
        {
          appId: created.id,
          reviewId: 'g1',
          score: 2,
          text: 'Crashes',
          repliedAt: new Date('2026-09-02T08:00:00.000Z'),
          replyText: 'Thanks, fixed in 2.1',
        },
        { appId: created.id, reviewId: 'g2', score: 5, text: 'Great' },
      ],
    });

    const body = await listReviews(created.id);
    const replied = await listReviews(created.id, '?replyState=replied');

    expect(body.counts).toEqual({
      needsReply: 1,
      drafted: 0,
      replied: 1,
      updated: 0,
    });
    expect(idsOf(replied)).toEqual(['g1']);
  });

  it('counts a play review the store answered as replied even with an unmarked draft', async () => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.overlap',
        country: 'us',
      },
    });
    const review = await prisma.review.create({
      data: {
        appId: created.id,
        reviewId: 'g1',
        score: 1,
        text: 'Crashes',
        repliedAt: new Date('2026-09-02T08:00:00.000Z'),
        replyText: 'Fixed in 2.1',
      },
    });
    await prisma.reviewReply.create({
      data: {
        reviewId: review.id,
        appId: created.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        text: 'A new reply',
      },
    });

    const body = await listReviews(created.id);

    expect(body.counts).toEqual({
      needsReply: 0,
      drafted: 0,
      replied: 1,
      updated: 0,
    });
    expect(idsOf(await listReviews(created.id, '?replyState=replied'))).toEqual(
      ['g1'],
    );
    expect(idsOf(await listReviews(created.id, '?replyState=drafted'))).toEqual(
      [],
    );
  });

  it('keeps the counts under the star filter', async () => {
    const seeded = await seedApp();
    await seedReplies(seeded.id);

    const body = await listReviews(seeded.id, '?score=1');

    expect(body.counts).toEqual({
      needsReply: 0,
      drafted: 1,
      replied: 1,
      updated: 0,
    });
  });

  it('sorts the lowest scores first on request', async () => {
    const seeded = await seedApp();

    const body = await listReviews(seeded.id, '?sort=lowest');

    expect(idsOf(body)).toEqual(['r3', 'r2', 'r1']);
  });

  it('lists and counts the reviews written on or after a date', async () => {
    const seeded = await seedApp();
    await seedReplies(seeded.id);

    const body = await listReviews(seeded.id, '?from=2026-07-11');

    expect(idsOf(body)).toEqual(['r3', 'r2']);
    expect(body.total).toBe(2);
    expect(body.counts).toEqual({
      needsReply: 0,
      drafted: 1,
      replied: 1,
      updated: 0,
    });
  });

  it('refuses a from that is not a date', async () => {
    const seeded = await seedApp();

    await api.get(`/apps/${seeded.id}/reviews?from=last-week`).expect(400);
    await api.get(`/apps/${seeded.id}/reviews?from=2026-W37`).expect(400);
    await api.get(`/apps/${seeded.id}/reviews?from=20260915`).expect(400);
  });

  it('answers the complaints and praise that stand out, judged against the whole period', async () => {
    const seeded = await seedApp();
    const day = (offset: number) =>
      new Date(Date.UTC(2026, 6, 14 + offset, 0, 0, 0));
    await prisma.review.createMany({
      data: [
        ...Array.from({ length: 5 }, (_, index) => ({
          appId: seeded.id,
          reviewId: `sync-${index}`,
          score: 1,
          text: 'Sync fails',
          version: '2.0.0',
          reviewedAt: day(index),
        })),
        ...Array.from({ length: 12 }, (_, index) => ({
          appId: seeded.id,
          reviewId: `dark-${index}`,
          score: 5,
          text: 'Dark mode',
          version: '2.0.0',
          reviewedAt: day(index),
        })),
      ],
    });
    const themesOf = async (query: Record<string, string | number> = {}) =>
      (
        await api
          .get(`/apps/${seeded.id}/reviews/themes`)
          .query(query)
          .expect(200)
      ).body as ReviewThemes;

    const all = await themesOf();
    const lowRated = await themesOf({ score: 1 });
    const earlier = await themesOf({ from: '2026-08-01' });

    expect(all.negativeScoreMax).toBe(2);
    expect(all.reviews).toBe(20);
    expect(all.themes).toEqual([
      { phrase: 'sync fails', kind: 'complaint', mentions: 5, negative: 5 },
      { phrase: 'dark mode', kind: 'praise', mentions: 12, negative: 0 },
    ]);
    expect(lowRated.reviews).toBe(7);
    expect(lowRated.themes).toEqual([
      { phrase: 'sync fails', kind: 'complaint', mentions: 5, negative: 5 },
    ]);
    expect(earlier).toEqual({ themes: [], reviews: 0, negativeScoreMax: 2 });
    expect((await themesOf({ sort: 'lowest' })).themes).toEqual(all.themes);
  });

  it('offers no spanish function word from short reviews the language guess cannot place', async () => {
    const seeded = await seedApp();
    await prisma.review.createMany({
      data: [
        ...Array.from({ length: 5 }, (_, index) => ({
          appId: seeded.id,
          reviewId: `es-${index}`,
          score: 1,
          text: 'La aplicación se cierra sola. Que mal servicio.',
        })),
        ...Array.from({ length: 12 }, (_, index) => ({
          appId: seeded.id,
          reviewId: `dark-${index}`,
          score: 5,
          text: 'Dark mode',
        })),
      ],
    });

    const { themes } = (
      await api.get(`/apps/${seeded.id}/reviews/themes`).expect(200)
    ).body as ReviewThemes;
    const phrases = themes.map((theme) => theme.phrase);

    expect(phrases).toContain('mal servicio');
    for (const phrase of phrases) {
      expect(phrase).not.toMatch(/^(la|que|se|muy|como) |( que| se| la)$/);
    }
  });

  it('counts the themes of the reviews in a reply state and judges them against the whole period', async () => {
    const seeded = await seedApp();
    await prisma.review.createMany({
      data: [
        ...Array.from({ length: 5 }, (_, index) => ({
          appId: seeded.id,
          reviewId: `sync-${index}`,
          score: 1,
          text: 'Sync fails',
        })),
        ...Array.from({ length: 12 }, (_, index) => ({
          appId: seeded.id,
          reviewId: `dark-${index}`,
          score: 5,
          text: 'Dark mode',
        })),
      ],
    });
    const answered = await prisma.review.findMany({
      where: { appId: seeded.id, reviewId: { in: ['sync-0', 'sync-1'] } },
      select: { id: true },
    });
    await prisma.reviewReply.createMany({
      data: answered.map(({ id }) => ({
        reviewId: id,
        appId: seeded.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        text: 'We are on it',
        repliedAt: new Date('2026-07-20T00:00:00Z'),
      })),
    });

    const replied = (
      await api
        .get(`/apps/${seeded.id}/reviews/themes`)
        .query({ replyState: 'replied' })
        .expect(200)
    ).body as ReviewThemes;

    expect(replied).toEqual({
      themes: [
        { phrase: 'sync fails', kind: 'complaint', mentions: 2, negative: 2 },
      ],
      reviews: 2,
      negativeScoreMax: 2,
    });
  });

  it('answers 404 for the themes of an unknown app and 400 for a bad date', async () => {
    const seeded = await seedApp();

    await api.get('/apps/missing/reviews/themes').expect(404);
    await api.get(`/apps/${seeded.id}/reviews/themes?from=soon`).expect(400);
  });

  it('refuses an unknown reply state or sort', async () => {
    const seeded = await seedApp();

    await api.get(`/apps/${seeded.id}/reviews?replyState=open`).expect(400);
    await api.get(`/apps/${seeded.id}/reviews?sort=oldest`).expect(400);
  });

  describe('themes against the period before', () => {
    const daysAgo = (days: number) => addUtcDays(utcDayOf(Date.now()), -days);
    const noon = (days: number) => new Date(`${daysAgo(days)}T12:00:00.000Z`);
    const from = () => daysAgo(30);

    const written = (
      appId: string,
      count: number,
      text: string,
      days: number,
      version = '2.0.0',
    ) =>
      Array.from({ length: count }, (_, index) => ({
        appId,
        reviewId: `${version}-${text}-${days}-${index}`,
        score: text === 'Dark mode' ? 5 : 1,
        text,
        version,
        reviewedAt: noon(days),
      }));

    const bothPeriods = (appId: string, version?: string) => [
      ...written(appId, 10, 'Sync fails', 5, version),
      ...written(appId, 30, 'Dark mode', 5, version),
      ...written(appId, 8, 'Login broken', 40, version),
      ...written(appId, 32, 'Dark mode', 40, version),
    ];

    const comparedOf = async (
      appId: string,
      query: Record<string, string | number> = {},
    ) =>
      (
        await api
          .get(`/apps/${appId}/reviews/themes`)
          .query({ compare: 'previous', from: from(), ...query })
          .expect(200)
      ).body as ReviewThemes;

    const changesOf = ({ themes }: ReviewThemes) =>
      themes.map(({ phrase, change, periodMentions, previousMentions }) => ({
        phrase,
        change,
        periodMentions,
        previousMentions,
      }));

    const CHANGES = [
      {
        phrase: 'sync fails',
        change: 'new',
        periodMentions: 10,
        previousMentions: 0,
      },
      {
        phrase: 'dark mode',
        change: 'steady',
        periodMentions: 30,
        previousMentions: 32,
      },
    ];

    it('says how each theme changed against the period before', async () => {
      const { id } = await seedApp();
      await prisma.review.createMany({ data: bothPeriods(id) });

      const compared = await comparedOf(id);

      expect(changesOf(compared)).toEqual(CHANGES);
      expect(compared.comparison).toEqual({
        period: { from: daysAgo(30), to: daysAgo(0), reviews: 40 },
        previous: { from: daysAgo(61), to: daysAgo(31), reviews: 40 },
        faded: [
          {
            phrase: 'login broken',
            kind: 'complaint',
            periodMentions: 0,
            previousMentions: 8,
          },
        ],
      });
    });

    it('keeps the comparison when stars and a reply state narrow the list', async () => {
      const { id } = await seedApp();
      await prisma.review.createMany({ data: bothPeriods(id) });
      const replied = await prisma.review.findMany({
        where: { appId: id, text: 'Sync fails' },
        take: 4,
        select: { id: true },
      });
      await prisma.review.updateMany({
        where: { id: { in: replied.map((review) => review.id) } },
        data: { repliedAt: new Date() },
      });

      const all = await comparedOf(id);
      const narrowed = await comparedOf(id, {
        score: 1,
        replyState: 'needs_reply',
      });

      expect(narrowed.themes).toEqual([
        {
          ...CHANGES[0],
          kind: 'complaint',
          mentions: 6,
          negative: 6,
        },
      ]);
      expect(narrowed.comparison).toEqual(all.comparison);
    });

    it('compares reviews of one version only', async () => {
      const { id } = await seedApp();
      await prisma.review.createMany({
        data: [...bothPeriods(id, '2.0.0'), ...bothPeriods(id, '1.9.0')],
      });

      expect(changesOf(await comparedOf(id, { version: '2.0.0' }))).toEqual(
        CHANGES,
      );
    });

    it('answers no comparison under twenty reviews', async () => {
      const { id } = await seedApp();
      await prisma.review.createMany({
        data: [
          ...written(id, 10, 'Sync fails', 5),
          ...written(id, 30, 'Dark mode', 5),
          ...written(id, 19, 'Dark mode', 40),
        ],
      });

      const { comparison, themes } = await comparedOf(id);

      expect(comparison).toBeNull();
      expect(themes).toHaveLength(2);
      for (const theme of themes) {
        expect(Object.keys(theme)).toEqual([
          'phrase',
          'kind',
          'mentions',
          'negative',
        ]);
      }
    });

    it('counts a review of the first day in the period and one a millisecond earlier in the period before', async () => {
      const { id } = await seedApp();
      const firstInstant = new Date(`${from()}T00:00:00.000Z`);
      const [first, last] = written(id, 2, 'Widget', 30);
      await prisma.review.createMany({
        data: [
          ...bothPeriods(id),
          { ...first, reviewedAt: firstInstant },
          { ...last, reviewedAt: new Date(firstInstant.getTime() - 1) },
        ],
      });

      const { comparison } = await comparedOf(id);

      expect(comparison?.period.reviews).toBe(41);
      expect(comparison?.previous.reviews).toBe(41);
    });

    it('answers exactly as before without compare', async () => {
      const { id } = await seedApp();
      await prisma.review.createMany({ data: bothPeriods(id) });

      const { text } = await api
        .get(`/apps/${id}/reviews/themes`)
        .query({ from: from() })
        .expect(200);

      expect(text).not.toMatch(/comparison|change|periodMentions/);
    });

    it('refuses compare without from, an unknown compare, and compare on the list', async () => {
      const { id } = await seedApp();

      await api.get(`/apps/${id}/reviews/themes?compare=previous`).expect(400);
      await api
        .get(`/apps/${id}/reviews/themes?compare=next&from=${from()}`)
        .expect(400);
      await api
        .get(`/apps/${id}/reviews?compare=previous&from=${from()}`)
        .expect(400);
    });

    it('answers no comparison for a first day long ago or after today', async () => {
      const { id } = await seedApp();
      await prisma.review.createMany({ data: bothPeriods(id) });

      for (const day of ['1000-01-01', daysAgo(-1)]) {
        expect((await comparedOf(id, { from: day })).comparison).toBeNull();
      }
    });
  });
});
