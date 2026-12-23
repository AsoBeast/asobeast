import { ConfigService } from '@nestjs/config';
import { Store } from '@prisma/client';
import {
  AlertPayload,
  ReviewNegativePayload,
  ReviewNewPayload,
} from '@asobeast/shared';
import { AlertsDispatcher } from '../alerts/alerts.dispatcher';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { ImplausibleResultError } from '../store-providers/errors';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { ReviewResult } from '../store-providers/types';
import { EMPTY_ANSWER_RETRIES } from '../store-providers/result-plausibility';
import { googlePlayReviewLanguages } from '../store-providers/play-review-languages';
import { WITH_POSTER } from './review-reply.mapper';
import { ReviewInserts } from './review-inserts';
import { ReviewAlerts } from './review-alerts';
import {
  NO_SPIKE_THEMES,
  type ReviewSpikeAlerts,
} from './review-spike-alerts.service';
import { NEW_LANGUAGE_REVIEW_PAGES, ReviewsService } from './reviews.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

const makeReview = (reviewId: string, score = 5): ReviewResult => ({
  reviewId,
  userName: 'User',
  score,
  title: 'Title',
  text: 'Body',
  version: '1.0.0',
  updatedAt: new Date('2026-07-01T00:00:00Z'),
});

const buildDeps = (options: {
  pages: ReviewResult[][];
  existing: string[];
  scoreMax?: number;
  storedAlready?: boolean;
  storedReviewedAt?: Date | null;
  store?: Store;
  stored?: Record<
    string,
    {
      repliedAt: Date | null;
      replyText: string | null;
      reply?: {
        reviewId: string;
        postedAt: Date | null;
        postedText: string | null;
      };
    }
  >;
  listens?: boolean;
  country?: string;
  reviewLanguages?: string[];
  answers?: (languages: readonly string[]) => ReviewResult[];
}) => {
  const storedReviewedAt =
    options.storedReviewedAt === undefined
      ? daysAgo(1)
      : options.storedReviewedAt;
  const answers = options.answers;
  const reviews = jest.fn<
    Promise<ReviewResult[]>,
    [string, string, number, languages?: readonly string[]]
  >(
    answers
      ? (
          _id,
          country,
          _pages,
          languages = googlePlayReviewLanguages(country),
        ) => Promise.resolve(answers(languages))
      : () => Promise.resolve([]),
  );
  options.pages.forEach((page) => reviews.mockResolvedValueOnce(page));
  const created: string[] = [];
  const createManyAndReturn = jest
    .fn<
      Promise<{ reviewId: unknown }[]>,
      [{ data: Record<string, unknown>[] }]
    >()
    .mockImplementation(({ data }) => {
      created.push(...data.map(({ reviewId }) => String(reviewId)));
      return Promise.resolve(data.map(({ reviewId }) => ({ reviewId })));
    });
  const updateMany = jest
    .fn<
      Promise<{ count: number }>,
      [{ where: Record<string, unknown>; data: Record<string, unknown> }]
    >()
    .mockResolvedValue({ count: 0 });
  const replyUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
  const prisma = {
    reviewReply: { updateMany: replyUpdateMany },
    app: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'app1',
        name: 'Mine',
        store: options.store ?? Store.APP_STORE,
        storeAppId: '123',
        country: options.country ?? 'us',
        reviewLanguages: options.reviewLanguages ?? [],
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    review: {
      findMany: jest.fn(() =>
        Promise.resolve(
          [...options.existing, ...created].map((reviewId) => ({
            reviewId,
            repliedAt: options.stored?.[reviewId]?.repliedAt ?? null,
            replyText: options.stored?.[reviewId]?.replyText ?? null,
            reply: options.stored?.[reviewId]?.reply ?? null,
          })),
        ),
      ),
      findFirst: jest.fn((args: { where: { reviewedAt?: unknown } }) => {
        if (!options.storedAlready) return Promise.resolve(null);
        if (args.where.reviewedAt !== undefined && storedReviewedAt === null) {
          return Promise.resolve(null);
        }
        return Promise.resolve({ id: 'r1', reviewedAt: storedReviewedAt });
      }),
      createManyAndReturn,
      updateMany,
    },
  };
  const registry = { get: () => ({ reviews }) };
  const config = { get: jest.fn().mockReturnValue(options.scoreMax ?? 2) };
  const dispatch = jest
    .fn<Promise<void>, [AlertPayload]>()
    .mockResolvedValue(undefined);
  const listensTo = jest
    .fn<Promise<boolean>, [string]>()
    .mockResolvedValue(options.listens ?? false);
  const alerts = { dispatch, listensTo };
  const themesFor = jest.fn().mockResolvedValue(NO_SPIKE_THEMES);
  const record = jest.fn().mockResolvedValue(undefined);
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(0),
    review: prisma.review,
  };
  const client = {
    ...prisma,
    withTransaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
  } as unknown as PrismaService;
  const service = new ReviewsService(
    client,
    registry as unknown as StoreProviderRegistry,
    new ReviewAlerts(
      config as unknown as ConfigService<Env, true>,
      alerts as unknown as AlertsDispatcher,
    ),
    new ReviewInserts(client, {
      themesFor,
      record,
    } as unknown as ReviewSpikeAlerts),
  );
  return {
    service,
    reviews,
    createManyAndReturn,
    updateMany,
    replyUpdateMany,
    dispatch,
    listensTo,
    themesFor,
    record,
    tx,
    findApp: prisma.app.findFirst,
    updateApp: prisma.app.update,
  };
};

describe('ReviewsService.syncReviews', () => {
  it('asks the provider once for every requested page', async () => {
    const { service, reviews } = buildDeps({
      pages: [[makeReview('a'), makeReview('b')]],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 2, backfill: true });

    expect(reviews.mock.calls).toEqual([['123', 'us', 2, []]]);
  });

  it('inserts and returns only reviews not already stored', async () => {
    const { service, createManyAndReturn } = buildDeps({
      pages: [[makeReview('a'), makeReview('b')]],
      existing: ['a'],
    });

    const inserted = await service.syncReviews({
      appId: 'app1',
      pages: 1,
      backfill: false,
    });

    expect(inserted.map((review) => review.reviewId)).toEqual(['b']);
    expect(createManyAndReturn).toHaveBeenCalledTimes(1);
    const data = createManyAndReturn.mock.calls[0][0].data;
    expect(data.map((row) => row.reviewId)).toEqual(['b']);
  });

  it('stores a rating only review with its empty text', async () => {
    const ratingOnly = { ...makeReview('a', 5), text: '' };
    const { service, createManyAndReturn } = buildDeps({
      pages: [[ratingOnly, makeReview('b')]],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    const data = createManyAndReturn.mock.calls[0][0].data;
    expect(data.map((row) => [row.reviewId, row.text])).toEqual([
      ['a', ''],
      ['b', 'Body'],
    ]);
  });

  it('deduplicates the same review across pages', async () => {
    const { service, createManyAndReturn } = buildDeps({
      pages: [[makeReview('a'), makeReview('a'), makeReview('c')]],
      existing: [],
    });

    const inserted = await service.syncReviews({
      appId: 'app1',
      pages: 2,
      backfill: true,
    });

    expect(inserted.map((review) => review.reviewId)).toEqual(['a', 'c']);
    const data = createManyAndReturn.mock.calls[0][0].data;
    expect(data.map((row) => row.reviewId)).toEqual(['a', 'c']);
  });

  it('skips the insert when every review already exists', async () => {
    const { service, createManyAndReturn } = buildDeps({
      pages: [[makeReview('a')]],
      existing: ['a'],
    });

    const inserted = await service.syncReviews({
      appId: 'app1',
      pages: 1,
      backfill: false,
    });

    expect(inserted).toEqual([]);
    expect(createManyAndReturn).not.toHaveBeenCalled();
  });

  it('records reply state on new and already stored Google Play reviews it fetched', async () => {
    const replied = new Date('2026-09-02T08:00:00.000Z');
    const { service, createManyAndReturn, updateMany } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [
        [
          makeReview('new'),
          { ...makeReview('known-now-replied'), repliedAt: replied },
        ],
      ],
      existing: ['known-now-replied'],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    const [row] = createManyAndReturn.mock.calls[0][0].data;
    expect(row).toMatchObject({ reviewId: 'new', repliedAt: null });
    expect(row.replyCheckedAt).toBeInstanceOf(Date);
    const [firstUpdate] = updateMany.mock.calls[0];
    expect(firstUpdate.where).toEqual({
      appId: 'app1',
      reviewId: { in: ['known-now-replied'] },
    });
    expect(firstUpdate.data.replyCheckedAt).toBeInstanceOf(Date);
    expect(updateMany).toHaveBeenNthCalledWith(2, {
      where: { appId: 'app1', reviewId: 'known-now-replied' },
      data: { repliedAt: replied },
    });
  });

  it('stores the reply text of a new google play review', async () => {
    const { service, createManyAndReturn } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [
        [
          {
            ...makeReview('new'),
            repliedAt: new Date('2026-09-02T08:00:00.000Z'),
            replyText: 'Thanks, fixed in 2.1',
          },
        ],
      ],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({
      replyText: 'Thanks, fixed in 2.1',
    });
  });

  it('refreshes the reply text of a known review', async () => {
    const replied = new Date('2026-09-02T08:00:00.000Z');
    const { service, updateMany } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [
        [
          {
            ...makeReview('known'),
            repliedAt: replied,
            replyText: 'Thanks, fixed in 2.1',
          },
        ],
      ],
      existing: ['known'],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(updateMany).toHaveBeenCalledTimes(2);
    expect(updateMany).toHaveBeenLastCalledWith({
      where: { appId: 'app1', reviewId: 'known' },
      data: { repliedAt: replied, replyText: 'Thanks, fixed in 2.1' },
    });
  });

  it('writes nothing more for a known reply that did not change', async () => {
    const replied = new Date('2026-09-02T08:00:00.000Z');
    const { service, updateMany } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [
        [{ ...makeReview('known'), repliedAt: replied, replyText: 'Same' }],
      ],
      existing: ['known'],
      stored: { known: { repliedAt: replied, replyText: 'Same' } },
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany.mock.calls[0][0].data.replyCheckedAt).toBeInstanceOf(
      Date,
    );
  });

  it('refreshes only the text of a reply edited in the console', async () => {
    const replied = new Date('2026-09-02T08:00:00.000Z');
    const { service, updateMany } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [
        [{ ...makeReview('known'), repliedAt: replied, replyText: 'Edited' }],
      ],
      existing: ['known'],
      stored: { known: { repliedAt: replied, replyText: 'First' } },
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(updateMany).toHaveBeenLastCalledWith({
      where: { appId: 'app1', reviewId: 'known' },
      data: { replyText: 'Edited' },
    });
  });

  it('ends a post that was replaced in play console, whatever the page showed before', async () => {
    const postedAt = new Date('2026-09-02T08:00:00.000Z');
    const repliedAt = new Date('2026-09-03T08:00:00.000Z');
    const reply = { reviewId: 'rev-1', postedAt, postedText: 'Mine' };
    const page = [{ ...makeReview('known'), repliedAt, replyText: 'Theirs' }];
    const { service, replyUpdateMany } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [page],
      existing: ['known'],
      stored: { known: { repliedAt, replyText: 'Theirs', reply } },
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(replyUpdateMany).toHaveBeenCalledWith({
      where: { reviewId: 'rev-1', postedAt },
      data: expect.objectContaining({
        postedAt: null,
        postedText: null,
        storeResponseId: null,
      }) as object,
    });
  });

  it('stores no reply text for an app store review', async () => {
    const { service, createManyAndReturn } = buildDeps({
      pages: [[{ ...makeReview('a'), replyText: 'Ignored' }]],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({
      replyText: null,
    });
  });

  it('records no reply state for App Store reviews', async () => {
    const { service, createManyAndReturn, updateMany } = buildDeps({
      pages: [[makeReview('a')]],
      existing: ['b'],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({
      repliedAt: null,
      replyCheckedAt: null,
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('finishes without asking the store once the app was deleted', async () => {
    const prisma = {
      app: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const registry = { get: jest.fn() };
    const service = new ReviewsService(
      prisma as unknown as PrismaService,
      registry as unknown as StoreProviderRegistry,
      new ReviewAlerts(
        { get: jest.fn() } as unknown as ConfigService<Env, true>,
        { dispatch: jest.fn() } as unknown as AlertsDispatcher,
      ),
      new ReviewInserts(
        prisma as unknown as PrismaService,
        {} as ReviewSpikeAlerts,
      ),
    );

    await expect(
      service.syncReviews({ appId: 'deleted', pages: 1, backfill: false }),
    ).resolves.toEqual([]);
    expect(registry.get).not.toHaveBeenCalled();
  });
});

describe('ReviewsService silent block detection', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function settled<T>(promise: Promise<T>): Promise<T> {
    const [result] = await Promise.all([promise, jest.runAllTimersAsync()]);
    return result;
  }

  it('refuses an empty feed for an app that already has stored reviews', async () => {
    const { service, reviews, createManyAndReturn } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
    });

    await expect(
      settled(
        service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
      ),
    ).rejects.toMatchObject({
      constructor: ImplausibleResultError,
      retryable: true,
    });

    expect(reviews).toHaveBeenCalledTimes(1 + EMPTY_ANSWER_RETRIES.APP_STORE);
    expect(reviews).toHaveBeenLastCalledWith('123', 'us', 1, []);
    expect(createManyAndReturn).not.toHaveBeenCalled();
  });

  it('keeps the stored reviews when an expected feed is still empty on the last attempt', async () => {
    const { service, reviews, createManyAndReturn, dispatch } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
    });

    await expect(
      settled(
        service.syncReviews({ appId: 'app1', pages: 1, backfill: false }, true),
      ),
    ).resolves.toEqual([]);

    expect(reviews).toHaveBeenCalledTimes(1 + EMPTY_ANSWER_RETRIES.APP_STORE);
    expect(createManyAndReturn).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('asks no new review subscriber when an empty feed settles on the last attempt', async () => {
    const { service, listensTo } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
      listens: true,
    });

    await settled(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }, true),
    );

    expect(listensTo).not.toHaveBeenCalled();
  });

  it('refuses an expected empty google play feed on the last attempt too', async () => {
    const { service } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
      store: Store.GOOGLE_PLAY,
    });

    await expect(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }, true),
    ).rejects.toMatchObject({
      constructor: ImplausibleResultError,
      retryable: false,
    });
  });

  it('asks again when an expected feed comes back empty', async () => {
    const { service, reviews } = buildDeps({
      pages: [[], [], [makeReview('a')]],
      existing: [],
      storedAlready: true,
    });

    const inserted = await settled(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
    );

    expect(inserted.map((review) => review.reviewId)).toEqual(['a']);
    expect(reviews).toHaveBeenCalledTimes(3);
  });

  it('asks an empty backfill again as a whole before accepting it', async () => {
    const { service, reviews } = buildDeps({
      pages: [[], [makeReview('a'), makeReview('b')]],
      existing: [],
      storedAlready: false,
    });

    const inserted = await settled(
      service.syncReviews({ appId: 'app1', pages: 3, backfill: true }),
    );

    expect(inserted.map((review) => review.reviewId)).toEqual(['a', 'b']);
    expect(reviews.mock.calls).toEqual([
      ['123', 'us', 3, []],
      ['123', 'us', 3, []],
    ]);
  });

  it('refuses an expected empty google play feed at once, as a soft block', async () => {
    const { service, reviews } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
      store: Store.GOOGLE_PLAY,
    });

    await expect(
      settled(
        service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
      ),
    ).rejects.toMatchObject({
      constructor: ImplausibleResultError,
      retryable: false,
    });
    expect(reviews).toHaveBeenCalledTimes(1);
  });

  it('asks once when no review is expected', async () => {
    const { service, reviews } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
      storedReviewedAt: daysAgo(365),
    });

    await settled(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
    );

    expect(reviews).toHaveBeenCalledTimes(1);
  });

  it('accepts an empty feed for an app that has never had a review', async () => {
    const { service } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: false,
    });

    await expect(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
    ).resolves.toEqual([]);
  });

  it('accepts an empty feed for an app whose newest review predates the lookback window', async () => {
    const { service, createManyAndReturn } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
      storedReviewedAt: daysAgo(365),
    });

    await expect(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
    ).resolves.toEqual([]);

    expect(createManyAndReturn).not.toHaveBeenCalled();
  });

  it('accepts an empty feed for an app whose stored reviews carry no date', async () => {
    const { service, createManyAndReturn } = buildDeps({
      pages: [[]],
      existing: [],
      storedAlready: true,
      storedReviewedAt: null,
    });

    await expect(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
    ).resolves.toEqual([]);

    expect(createManyAndReturn).not.toHaveBeenCalled();
  });
});

describe('ReviewsService negative review alerts', () => {
  it('dispatches only for new reviews at or below the threshold', async () => {
    const { service, dispatch } = buildDeps({
      pages: [[makeReview('a', 1), makeReview('b', 3), makeReview('c', 2)]],
      existing: [],
      scoreMax: 2,
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(dispatch).toHaveBeenCalledTimes(2);
    const scores = dispatch.mock.calls.map(
      ([payload]) => (payload as ReviewNegativePayload).review.score,
    );
    expect(scores).toEqual([1, 2]);
  });

  it('stays silent during a backfill', async () => {
    const { service, dispatch } = buildDeps({
      pages: [[makeReview('a', 1)]],
      existing: [],
      scoreMax: 2,
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: true });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('dispatches a one star rating without text with an empty text', async () => {
    const { service, dispatch } = buildDeps({
      pages: [[{ ...makeReview('a', 1), text: '' }]],
      existing: [],
      scoreMax: 2,
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    const payload = dispatch.mock.calls[0][0] as ReviewNegativePayload;
    expect(payload.review).toMatchObject({ score: 1, text: '' });
  });

  it('truncates the dispatched review text to 500 characters', async () => {
    const long = makeReview('a', 1);
    long.text = 'x'.repeat(600);
    const { service, dispatch } = buildDeps({
      pages: [[long]],
      existing: [],
      scoreMax: 2,
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    const payload = dispatch.mock.calls[0][0] as ReviewNegativePayload;
    expect(payload.review.text).toHaveLength(500);
  });
});

describe('ReviewsService new review alerts', () => {
  const sync = (service: ReviewsService, backfill = false) =>
    service.syncReviews({ appId: 'app1', pages: 1, backfill });
  const newAlerts = (dispatch: jest.Mock) =>
    dispatch.mock.calls
      .map(([payload]) => payload as AlertPayload)
      .filter(
        (payload): payload is ReviewNewPayload =>
          payload.event === 'review.new',
      );

  it('raises a new review after the negative ones, in the order stored', async () => {
    const { service, dispatch, listensTo } = buildDeps({
      pages: [[makeReview('a', 5), makeReview('b', 3), makeReview('c', 2)]],
      existing: [],
      scoreMax: 2,
      listens: true,
    });

    await sync(service);

    expect(
      dispatch.mock.calls.map(([payload]) => [
        payload.event,
        (payload as ReviewNewPayload).review.score,
      ]),
    ).toEqual([
      ['review.negative', 2],
      ['review.new', 5],
      ['review.new', 3],
      ['review.new', 2],
    ]);
    expect(listensTo).toHaveBeenCalledTimes(1);
    expect(listensTo).toHaveBeenCalledWith('review.new');
    expect(newAlerts(dispatch)[0]).toMatchObject({
      app: { id: 'app1', name: 'Mine' },
      review: {
        score: 5,
        title: 'Title',
        text: 'Body',
        version: '1.0.0',
        reviewedAt: '2026-07-01T00:00:00.000Z',
        author: 'User',
      },
    });
  });

  it('alerts only the reviews this sync actually stored', async () => {
    const { service, dispatch, createManyAndReturn } = buildDeps({
      pages: [[makeReview('a', 1), makeReview('b', 5)]],
      existing: [],
      scoreMax: 2,
      listens: true,
    });
    createManyAndReturn.mockResolvedValueOnce([{ reviewId: 'b' }]);

    const inserted = await sync(service);

    expect(inserted.map((review) => review.reviewId)).toEqual(['b']);
    expect(dispatch.mock.calls.map(([payload]) => payload.event)).toEqual([
      'review.new',
    ]);
  });

  it('builds no new review when nobody listens', async () => {
    const { service, dispatch, listensTo } = buildDeps({
      pages: [[makeReview('a', 5), makeReview('b', 3), makeReview('c', 2)]],
      existing: [],
      scoreMax: 2,
    });

    await sync(service);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0].event).toBe('review.negative');
    expect(listensTo).toHaveBeenCalledTimes(1);
  });

  it('raises nothing for an edit of a stored review', async () => {
    const { service, dispatch } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [[{ ...makeReview('known'), updatedAt: new Date() }]],
      existing: ['known'],
      listens: true,
    });

    await sync(service);

    expect(newAlerts(dispatch)).toEqual([]);
  });

  it('stays silent and asks nobody during a backfill', async () => {
    const { service, dispatch, listensTo } = buildDeps({
      pages: [[makeReview('a', 5)]],
      existing: [],
      listens: true,
    });

    await sync(service, true);

    expect(dispatch).not.toHaveBeenCalled();
    expect(listensTo).not.toHaveBeenCalled();
  });

  it('names no author when the store gave none', async () => {
    const { service, dispatch } = buildDeps({
      pages: [[{ ...makeReview('a', 5), userName: undefined }]],
      existing: [],
      listens: true,
    });

    await sync(service);

    expect(newAlerts(dispatch)[0].review.author).toBeNull();
  });

  it('cuts a long review to 500 characters', async () => {
    const { service, dispatch } = buildDeps({
      pages: [[{ ...makeReview('a', 5), text: 'x'.repeat(600) }]],
      existing: [],
      listens: true,
    });

    await sync(service);

    expect(newAlerts(dispatch)[0].review.text).toHaveLength(500);
  });

  it('keeps dispatching after one dispatch fails', async () => {
    const { service, dispatch } = buildDeps({
      pages: [[makeReview('a', 5), makeReview('b', 4)]],
      existing: [],
      listens: true,
    });
    dispatch.mockRejectedValueOnce(new Error('outbox down'));

    await expect(sync(service)).resolves.toHaveLength(2);

    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(newAlerts(dispatch)[1].review.score).toBe(4);
  });

  it('dispatches anyway when the subscribers cannot be read', async () => {
    const { service, dispatch, listensTo } = buildDeps({
      pages: [[makeReview('a', 1), makeReview('b', 5)]],
      existing: [],
      scoreMax: 2,
    });
    listensTo.mockRejectedValueOnce(new Error('database down'));

    await expect(sync(service)).resolves.toHaveLength(2);

    expect(dispatch.mock.calls.map(([payload]) => payload.event)).toEqual([
      'review.negative',
      'review.new',
      'review.new',
    ]);
  });
});

describe('ReviewsService.list', () => {
  it("embeds the owner's reply and the four counts", async () => {
    const updatedAt = new Date('2026-10-01T00:00:00.000Z');
    const tx = {
      review: {
        findMany: jest
          .fn<Promise<unknown[]>, [Record<string, unknown>]>()
          .mockResolvedValueOnce([
            {
              id: 'rev-1',
              reviewId: 'r1',
              userName: null,
              score: 1,
              title: null,
              text: 'Crashes',
              version: '1.0.0',
              reviewedAt: null,
              repliedAt: null,
              replyText: null,
              reply: {
                reviewId: 'rev-1',
                appId: 'app1',
                workspaceId: 'ws_1',
                text: 'Sorry about that',
                tone: 'angry',
                model: null,
                generatedAt: null,
                repliedAt: null,
                createdAt: updatedAt,
                updatedAt,
              },
            },
          ])
          .mockResolvedValueOnce([{ version: '1.0.0' }]),
        count: jest
          .fn()
          .mockResolvedValueOnce(1)
          .mockResolvedValueOnce(4)
          .mockResolvedValueOnce(1)
          .mockResolvedValueOnce(2)
          .mockResolvedValueOnce(3),
      },
    };
    const prisma = {
      app: { findFirst: jest.fn().mockResolvedValue({ id: 'app1' }) },
      review: {
        fields: {
          repliedAt: {
            modelName: 'Review',
            name: 'repliedAt',
            typeName: 'DateTime',
            isList: false,
          },
        },
      },
      withTransaction: jest.fn((run: (client: typeof tx) => unknown) =>
        run(tx),
      ),
    };
    const service = new ReviewsService(
      prisma as unknown as PrismaService,
      {} as StoreProviderRegistry,
      new ReviewAlerts({} as ConfigService<Env, true>, {} as AlertsDispatcher),
      new ReviewInserts(
        prisma as unknown as PrismaService,
        {} as ReviewSpikeAlerts,
      ),
    );

    const list = await service.list('app1', {
      limit: 50,
      sort: 'newest',
      replyState: 'drafted',
    });

    expect(list.counts).toEqual({
      needsReply: 4,
      drafted: 1,
      replied: 2,
      updated: 3,
    });
    expect(list.reviews[0].reply).toEqual({
      text: 'Sorry about that',
      tone: null,
      model: null,
      generatedAt: null,
      updatedAt: updatedAt.toISOString(),
      repliedAt: null,
      post: null,
    });
    expect(tx.review.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        AND: [
          { appId: 'app1' },
          { repliedAt: null, reply: { is: { repliedAt: null } } },
        ],
      },
      include: { reply: { include: WITH_POSTER } },
    });
  });
});

describe('ReviewsService review spikes', () => {
  it('judges the reviews a daily sync inserted in the insert transaction', async () => {
    const { service, record, tx } = buildDeps({
      pages: [[makeReview('a'), makeReview('b')]],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(tx, {
      app: expect.objectContaining({
        id: 'app1',
        name: 'Mine',
        country: 'us',
      }) as object,
      inserted: [
        expect.objectContaining({ reviewId: 'a' }),
        expect.objectContaining({ reviewId: 'b' }),
      ],
      themes: NO_SPIKE_THEMES,
      now: expect.any(Date) as Date,
    });
  });

  it('judges spikes outside a backfill only', async () => {
    const backfill = buildDeps({ pages: [[makeReview('a')]], existing: [] });

    await backfill.service.syncReviews({
      appId: 'app1',
      pages: 1,
      backfill: true,
    });

    expect(backfill.themesFor).not.toHaveBeenCalled();
    expect(backfill.record).not.toHaveBeenCalled();
    expect(backfill.createManyAndReturn).toHaveBeenCalledTimes(1);
  });

  it('judges nothing for a sync that inserted nothing', async () => {
    const known = buildDeps({ pages: [[makeReview('a')]], existing: ['a'] });

    await known.service.syncReviews({
      appId: 'app1',
      pages: 1,
      backfill: false,
    });

    expect(known.record).not.toHaveBeenCalled();
  });

  it('selects the app icon for the spike', async () => {
    const { service, findApp } = buildDeps({
      pages: [[makeReview('a')]],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(findApp).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ iconUrl: true }) as object,
      }),
    );
  });

  it('stores the spike before any review alert is dispatched', async () => {
    const { service, record, dispatch } = buildDeps({
      pages: [[makeReview('a', 1)]],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(dispatch).toHaveBeenCalled();
    expect(record.mock.invocationCallOrder[0]).toBeLessThan(
      dispatch.mock.invocationCallOrder[0],
    );
  });
});

describe('ReviewsService a review language new to the app', () => {
  const titled = (reviewId: string, score: number): ReviewResult => ({
    ...makeReview(reviewId, score),
    title: reviewId,
  });
  const BY_LANGUAGE: Record<string, ReviewResult[]> = {
    en: [titled('en-old', 1), titled('en-new', 1)],
    nl: [titled('nl-1', 1), titled('nl-2', 5)],
    fr: [titled('fr-1', 1)],
  };
  const answers = (languages: readonly string[]) =>
    languages.flatMap((language) => BY_LANGUAGE[language] ?? []);
  const belgianPlayApp = (
    reviewLanguages: string[] = [],
    answer: (languages: readonly string[]) => ReviewResult[] = answers,
  ) =>
    buildDeps({
      store: Store.GOOGLE_PLAY,
      country: 'be',
      pages: [],
      existing: ['en-old'],
      storedAlready: true,
      listens: true,
      reviewLanguages,
      answers: answer,
    });
  const reviewIds = (alerts: AlertPayload[]) =>
    alerts.map(
      (alert) =>
        (alert as ReviewNewPayload | ReviewNegativePayload).review.title,
    );

  it('reads the new languages silently after the daily sync of the known ones', async () => {
    const { service, reviews, dispatch, themesFor, record, updateApp } =
      belgianPlayApp();

    const inserted = await service.syncReviews({
      appId: 'app1',
      pages: 1,
      backfill: false,
    });

    expect(reviews.mock.calls).toEqual([
      ['123', 'be', 1, ['en']],
      ['123', 'be', NEW_LANGUAGE_REVIEW_PAGES, ['nl']],
      ['123', 'be', NEW_LANGUAGE_REVIEW_PAGES, ['fr']],
    ]);
    expect(inserted.map((review) => review.reviewId)).toEqual(['en-new']);
    expect(
      new Set(reviewIds(dispatch.mock.calls.map(([alert]) => alert))),
    ).toEqual(new Set(['en-new']));
    expect(themesFor).toHaveBeenCalledTimes(1);
    expect((themesFor.mock.calls[0] as unknown[])[1] as ReviewResult[]).toEqual(
      [titled('en-new', 1)],
    );
    expect(record).toHaveBeenCalledTimes(1);
    expect(updateApp).toHaveBeenCalledWith({
      where: { id: 'app1' },
      data: { reviewLanguages: ['en', 'nl', 'fr'] },
    });
  });

  it('reads no new language and records nothing when the daily sync fails', async () => {
    const { service, reviews, updateApp } = belgianPlayApp();
    reviews.mockImplementation((_id, _country, pages, languages = []) =>
      pages === 1
        ? Promise.reject(new Error('store unreachable'))
        : Promise.resolve(answers(languages)),
    );

    await expect(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
    ).rejects.toThrow('store unreachable');

    expect(reviews).toHaveBeenCalledTimes(1);
    expect(updateApp).not.toHaveBeenCalled();
  });

  it('keeps a new language unsynced while its silent read finds no review', async () => {
    const { service, reviews, dispatch, updateApp } = belgianPlayApp(
      [],
      (languages) =>
        languages.length === 1 && languages[0] === 'fr'
          ? []
          : answers(languages),
    );

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(reviews.mock.calls[0]).toEqual(['123', 'be', 1, ['en']]);
    expect(updateApp).toHaveBeenCalledTimes(1);
    expect(updateApp).toHaveBeenCalledWith({
      where: { id: 'app1' },
      data: { reviewLanguages: ['en', 'nl'] },
    });
    expect(
      new Set(reviewIds(dispatch.mock.calls.map(([alert]) => alert))),
    ).toEqual(new Set(['en-new']));
  });

  it('alerts as usual once every language was synced', async () => {
    const { service, reviews, dispatch, updateApp } = belgianPlayApp([
      'en',
      'nl',
      'fr',
    ]);

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(reviews.mock.calls).toEqual([['123', 'be', 1, ['en', 'nl', 'fr']]]);
    expect(
      new Set(reviewIds(dispatch.mock.calls.map(([alert]) => alert))),
    ).toEqual(new Set(['en-new', 'nl-1', 'nl-2', 'fr-1']));
    expect(updateApp).not.toHaveBeenCalled();
  });

  it('reads only the language the app has not synced yet', async () => {
    const { service, reviews } = belgianPlayApp(['en', 'nl']);

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(reviews.mock.calls).toEqual([
      ['123', 'be', 1, ['en', 'nl']],
      ['123', 'be', NEW_LANGUAGE_REVIEW_PAGES, ['fr']],
    ]);
  });

  it('counts the first language of a storefront as synced for an app from before', async () => {
    const { service, reviews } = buildDeps({
      store: Store.GOOGLE_PLAY,
      pages: [],
      existing: [],
      answers,
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(reviews.mock.calls).toEqual([['123', 'us', 1, ['en']]]);
  });

  it('never reads a new language for an app store app', async () => {
    const { service, reviews, updateApp } = buildDeps({
      store: Store.APP_STORE,
      country: 'be',
      pages: [[makeReview('a')]],
      existing: [],
    });

    await service.syncReviews({ appId: 'app1', pages: 1, backfill: false });

    expect(reviews.mock.calls).toEqual([['123', 'be', 1, []]]);
    expect(updateApp).not.toHaveBeenCalled();
  });

  it('reads every language once in the backfill of an import and records them', async () => {
    const { service, reviews, dispatch, updateApp } = belgianPlayApp();

    await service.syncReviews({ appId: 'app1', pages: 3, backfill: true });

    expect(reviews.mock.calls).toEqual([['123', 'be', 3, ['en', 'nl', 'fr']]]);
    expect(dispatch).not.toHaveBeenCalled();
    expect(updateApp).toHaveBeenCalledWith({
      where: { id: 'app1' },
      data: { reviewLanguages: ['en', 'nl', 'fr'] },
    });
  });

  it('stores and alerts the known languages when a new language read fails', async () => {
    const { service, reviews, dispatch, createManyAndReturn, updateApp } =
      belgianPlayApp(['en']);
    reviews.mockImplementation((_id, _country, _pages, languages = []) =>
      languages.length === 1 && languages[0] === 'nl'
        ? Promise.reject(new Error('store unreachable'))
        : Promise.resolve(answers(languages)),
    );

    await expect(
      service.syncReviews({ appId: 'app1', pages: 1, backfill: false }),
    ).rejects.toThrow('store unreachable');

    expect(createManyAndReturn).toHaveBeenCalled();
    expect(
      new Set(reviewIds(dispatch.mock.calls.map(([alert]) => alert))),
    ).toEqual(new Set(['en-new']));
    expect(updateApp).not.toHaveBeenCalled();
  });
});
