import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import {
  AscError,
  AscForbiddenError,
  AscRateLimitedError,
  AscRejectedKeyError,
  AscUnreachableError,
} from './asc-errors';
import {
  ASC_ANSWERED_REVIEW_MAX_PAGES,
  ASC_REMOVED_REPLY_CHECKS,
  AscReviewReplySync,
} from './asc-review-reply-sync.service';
import type { AscAnsweredReview } from './asc-reviews-api';
import type { StoreConnectionService } from './store-connection.service';

const REVIEWED = new Date('2026-09-05T15:12:00.000Z');
const REPLIED = new Date('2026-09-06T09:00:00.000Z');
const TEXT = 'Fixed in 3.5, please update.';
const ANY_DATE = expect.any(Date) as Date;

interface Row {
  id: string;
  storeReviewId: string | null;
  userName: string | null;
  score: number;
  title: string | null;
  text: string;
  reviewedAt: Date | null;
  repliedAt: Date | null;
  replyText: string | null;
  replyCheckedAt: Date | null;
  reply: {
    postedAt: Date | null;
    postedText: string | null;
    postState: string | null;
    storeResponseId: string | null;
  } | null;
}

const row = (id: string, overrides: Partial<Row> = {}): Row => ({
  id,
  storeReviewId: null,
  userName: id,
  score: 1,
  title: 'Crashes on launch',
  text: 'It closes.',
  reviewedAt: REVIEWED,
  repliedAt: null,
  replyText: null,
  replyCheckedAt: null,
  reply: null,
  ...overrides,
});

const answeredRow = (id: string, overrides: Partial<Row> = {}): Row =>
  row(id, {
    storeReviewId: `asc-${id}`,
    repliedAt: REPLIED,
    replyText: TEXT,
    ...overrides,
  });

const answered = (
  id: string,
  overrides: Partial<AscAnsweredReview> = {},
): AscAnsweredReview => ({
  id: `asc-${id}`,
  rating: 1,
  title: 'Crashes on launch',
  body: 'It closes.',
  reviewerNickname: id,
  createdDate: '2026-09-05T08:12:00-07:00',
  territory: 'USA',
  reply: {
    responseId: `resp-${id}`,
    text: TEXT,
    repliedAt: REPLIED,
    state: 'PUBLISHED',
  },
  ...overrides,
});

const APP = { id: 'app_1', storeAppId: '111', country: 'us' };
const SECOND_APP = { id: 'app_2', storeAppId: '222', country: 'de' };

const forbidden = () => new AscForbiddenError('no', 403, 'FORBIDDEN_ERROR');

const VISIBLE = new Set([APP.storeAppId, SECOND_APP.storeAppId]);

interface Options {
  status?: 'active' | 'rejected' | null;
  apps?: (typeof APP)[];
  rows?: Row[];
  reviews?: AscAnsweredReview[];
  complete?: boolean;
}

interface UpdateArgs {
  where: Record<string, unknown>;
  data: Record<string, unknown>;
}

function harness({
  status = 'active',
  apps = [APP],
  rows = [],
  reviews = [],
  complete = true,
}: Options = {}) {
  const updateMany = () =>
    jest
      .fn<Promise<{ count: number }>, [UpdateArgs]>()
      .mockResolvedValue({ count: 1 });
  const tx = {
    review: { updateMany: updateMany() },
    reviewReply: { updateMany: updateMany() },
  };
  const prisma = {
    app: { findMany: jest.fn().mockResolvedValue(apps) },
    review: {
      findMany: jest.fn().mockResolvedValue(rows),
      updateMany: updateMany(),
    },
    storeConnection: { updateMany: updateMany() },
    withTransaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const api = {
    answeredReviews: jest.fn().mockResolvedValue({ reviews, complete }),
    hasResponse: jest.fn().mockResolvedValue(false),
  };
  const connections = {
    openAppStoreReviews: jest
      .fn()
      .mockResolvedValue(status && { id: 'conn_1', status, api }),
  };
  const sync = new AscReviewReplySync(
    prisma as unknown as PrismaService,
    connections as unknown as StoreConnectionService,
  );
  const accessWrites = () =>
    prisma.storeConnection.updateMany.mock.calls.map(([args]) => args);
  return { sync, prisma, tx, api, accessWrites };
}

describe('AscReviewReplySync', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
  });

  afterEach(() => warn.mockRestore());

  it.each([null, 'rejected' as const])(
    'reads nothing without a usable connection: %s',
    async (status) => {
      const { sync, prisma } = harness({ status });

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 0,
      });
      expect(prisma.app.findMany).not.toHaveBeenCalled();
    },
  );

  it('asks for own App Store apps the key can see, at home only', async () => {
    const { sync, prisma, api } = harness({ apps: [SECOND_APP] });

    await sync.run(VISIBLE);

    expect(prisma.app.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          store: 'APP_STORE',
          isCompetitor: false,
          storeAppId: { in: ['111', '222'] },
        },
        orderBy: { createdAt: 'asc' },
      }),
    );
    expect(api.answeredReviews).toHaveBeenCalledWith('222', {
      territory: 'DEU',
      maxPages: 10,
    });
    expect(ASC_ANSWERED_REVIEW_MAX_PAGES).toBe(10);
  });

  it('reads the rows before it asks Apple', async () => {
    const { sync, prisma, api } = harness();

    await sync.run(VISIBLE);

    expect(prisma.review.findMany.mock.invocationCallOrder[0]).toBeLessThan(
      api.answeredReviews.mock.invocationCallOrder[0],
    );
  });

  describe('the review access', () => {
    it('records that the key may read reviews, once', async () => {
      const { sync, accessWrites } = harness({ apps: [APP, SECOND_APP] });

      await sync.run(VISIBLE);

      expect(accessWrites()).toEqual([
        { where: { id: 'conn_1' }, data: { reviewAccess: 'allowed' } },
      ]);
    });

    it('records a missing role and asks for no other app', async () => {
      const { sync, api, accessWrites } = harness({ apps: [APP, SECOND_APP] });
      api.answeredReviews.mockRejectedValue(forbidden());

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 0,
      });
      expect(api.answeredReviews).toHaveBeenCalledTimes(1);
      expect(accessWrites()).toEqual([
        { where: { id: 'conn_1' }, data: { reviewAccess: 'forbidden' } },
      ]);
    });

    it('skips one refused app after another answered', async () => {
      const { sync, api, accessWrites } = harness({ apps: [APP, SECOND_APP] });
      api.answeredReviews
        .mockResolvedValueOnce({ reviews: [], complete: true })
        .mockRejectedValueOnce(forbidden());

      await sync.run(VISIBLE);

      expect(accessWrites()).toEqual([
        { where: { id: 'conn_1' }, data: { reviewAccess: 'allowed' } },
      ]);
    });

    it('learns nothing from an app that just left the team and goes on', async () => {
      const { sync, api, accessWrites } = harness({ apps: [APP, SECOND_APP] });
      api.answeredReviews.mockRejectedValue(
        new AscError('gone', 404, 'NOT_FOUND'),
      );

      await sync.run(VISIBLE);

      expect(api.answeredReviews).toHaveBeenCalledTimes(2);
      expect(accessWrites()).toEqual([]);
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('goes on after one app failed', async () => {
    const { sync, api } = harness({ apps: [APP, SECOND_APP] });
    api.answeredReviews.mockRejectedValueOnce(new AscError('down', 500, null));

    await sync.run(VISIBLE);

    expect(api.answeredReviews).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('app_1'),
      expect.any(Error),
    );
  });

  it.each([
    new AscRateLimitedError('slow', 429, null),
    new AscRejectedKeyError('no', 401, 'NOT_AUTHORIZED'),
  ])('stops on %s', async (error) => {
    const { sync, api } = harness({ apps: [APP, SECOND_APP] });
    api.answeredReviews.mockRejectedValue(error);

    await expect(sync.run(VISIBLE)).rejects.toBe(error);
    expect(api.answeredReviews).toHaveBeenCalledTimes(1);
  });

  describe('storing', () => {
    it('writes a new reply with the state it read as its guard', async () => {
      const { sync, tx } = harness({
        rows: [row('r1')],
        reviews: [answered('r1')],
      });

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 1,
        cleared: 0,
      });

      expect(tx.review.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'r1',
          appId: 'app_1',
          repliedAt: null,
          reply: { is: null },
        },
        data: {
          repliedAt: REPLIED,
          replyText: TEXT,
          storeReviewId: 'asc-r1',
          replyCheckedAt: ANY_DATE,
        },
      });
      expect(tx.review.updateMany).toHaveBeenCalledWith({
        where: { id: 'r1', appId: 'app_1', score: 1 },
        data: { firstRepliedAt: REPLIED, scoreAtReply: 1 },
      });
      expect(tx.reviewReply.updateMany).not.toHaveBeenCalled();
    });

    it('publishes a pending post only with the post it read', async () => {
      const post = {
        postedAt: REPLIED,
        postedText: TEXT,
        postState: 'pending',
        storeResponseId: 'resp-r1',
      };
      const { sync, tx } = harness({
        rows: [answeredRow('r1', { reply: post })],
        reviews: [answered('r1')],
      });

      await expect(sync.run(VISIBLE)).resolves.toMatchObject({ changed: 1 });

      expect(tx.review.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'r1',
          appId: 'app_1',
          repliedAt: REPLIED,
          reply: { is: { postedAt: REPLIED, storeResponseId: 'resp-r1' } },
        },
        data: { storeReviewId: 'asc-r1', replyCheckedAt: ANY_DATE },
      });
      expect(tx.reviewReply.updateMany).toHaveBeenCalledWith({
        where: { reviewId: 'r1' },
        data: { postState: 'published' },
      });
    });

    it('stamps unchanged reviews in one write', async () => {
      const { sync, prisma, tx } = harness({
        rows: [answeredRow('r1'), answeredRow('r2'), row('r3')],
        reviews: [answered('r1'), answered('r2')],
      });

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 0,
      });

      expect(tx.review.updateMany).not.toHaveBeenCalled();
      expect(prisma.review.updateMany.mock.calls).toEqual([
        [
          {
            where: { appId: 'app_1', id: { in: ['r1', 'r2'] } },
            data: { replyCheckedAt: ANY_DATE },
          },
        ],
      ]);
    });

    it('keeps the id of a review whose reply cannot be read, without counting it', async () => {
      const { sync, tx } = harness({
        rows: [row('r1')],
        reviews: [answered('r1', { reply: null })],
      });

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 0,
      });
      expect(tx.review.updateMany.mock.calls[0][0].data).toEqual({
        storeReviewId: 'asc-r1',
        replyCheckedAt: ANY_DATE,
      });
    });

    it('does not count a write another change stopped', async () => {
      const { sync, tx } = harness({
        rows: [
          answeredRow('r1', {
            reply: {
              postedAt: REPLIED,
              postedText: 'Older',
              postState: 'published',
              storeResponseId: 'resp-r1',
            },
          }),
        ],
        reviews: [answered('r1')],
      });
      tx.review.updateMany.mockResolvedValue({ count: 0 });

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 0,
      });
      expect(tx.review.updateMany).toHaveBeenCalledTimes(1);
      expect(tx.reviewReply.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('clearing', () => {
    it('clears a reply apple no longer has and keeps the id', async () => {
      const { sync, api, tx } = harness({ rows: [answeredRow('r1')] });

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 1,
      });

      expect(api.hasResponse).toHaveBeenCalledWith('asc-r1');
      expect(tx.review.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'r1',
          appId: 'app_1',
          repliedAt: REPLIED,
          reply: { is: null },
        },
        data: {
          repliedAt: null,
          replyText: null,
          firstRepliedAt: null,
          scoreAtReply: null,
          replyCheckedAt: ANY_DATE,
        },
      });
      expect(tx.reviewReply.updateMany).not.toHaveBeenCalled();
    });

    it.each([
      ['posted from here', REPLIED, 1],
      ['only marked by the owner', null, 0],
    ])(
      'clears the post columns of a reply %s',
      async (_, postedAt, replyWrites) => {
        const { sync, tx } = harness({
          rows: [
            answeredRow('r1', {
              reply: {
                postedAt,
                postedText: postedAt && TEXT,
                postState: postedAt && 'published',
                storeResponseId: postedAt && 'resp-r1',
              },
            }),
          ],
        });

        await expect(sync.run(VISIBLE)).resolves.toMatchObject({ cleared: 1 });
        expect(tx.reviewReply.updateMany).toHaveBeenCalledTimes(replyWrites);
      },
    );

    it.each([
      ['apple still links a response', true],
      ['the customer deleted the review', new AscError('gone', 404, null)],
    ])('keeps a reply while %s', async (_, outcome) => {
      const { sync, api, tx } = harness({ rows: [answeredRow('r1')] });
      if (outcome === true) api.hasResponse.mockResolvedValue(true);
      else api.hasResponse.mockRejectedValue(outcome);

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 0,
      });
      expect(tx.review.updateMany.mock.calls[0][0].data).toEqual({
        replyCheckedAt: ANY_DATE,
      });
    });

    it.each([
      new AscError('down', 500, null),
      new AscForbiddenError('no', 403, 'FORBIDDEN_ERROR'),
    ])(
      'keeps a reply apple will not show and checks the next: %s',
      async (error) => {
        const { sync, api, tx } = harness({
          rows: [answeredRow('r1'), answeredRow('r2')],
        });
        api.hasResponse.mockRejectedValueOnce(error);

        await expect(sync.run(VISIBLE)).resolves.toEqual({
          changed: 0,
          cleared: 1,
        });
        expect(tx.review.updateMany.mock.calls[0][0].data).toEqual({
          replyCheckedAt: ANY_DATE,
        });
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('review r1'));
      },
    );

    it('asks for no other review once apple stops answering', async () => {
      const { sync, api } = harness({
        rows: [answeredRow('r1'), answeredRow('r2')],
      });
      api.hasResponse.mockRejectedValue(new AscUnreachableError('timeout'));

      await sync.run(VISIBLE);

      expect(api.hasResponse).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('app_1'),
        expect.any(Error),
      );
    });

    it('asks for no reply it cannot clear', async () => {
      const pending = {
        postedAt: REPLIED,
        postedText: TEXT,
        postState: 'pending',
        storeResponseId: 'resp-1',
      };
      const { sync, api } = harness({
        rows: [
          row('without-reply', { storeReviewId: 'asc-1' }),
          answeredRow('without-id', { storeReviewId: null }),
          answeredRow('pending', { reply: pending }),
          answeredRow('listed'),
        ],
        reviews: [answered('listed', { reply: null })],
      });

      await sync.run(VISIBLE);

      expect(api.hasResponse).not.toHaveBeenCalled();
    });

    it('checks at most 20 missing replies, the longest unchecked first', async () => {
      const day = (index: number) => new Date(Date.UTC(2026, 9, index));
      const { sync, api } = harness({
        rows: [
          ...Array.from({ length: 24 }, (_, index) =>
            answeredRow(`r${24 - index}`, { replyCheckedAt: day(24 - index) }),
          ),
          answeredRow('never'),
        ],
      });
      api.hasResponse.mockResolvedValue(true);

      await sync.run(VISIBLE);

      expect(ASC_REMOVED_REPLY_CHECKS).toBe(20);
      expect(api.hasResponse.mock.calls.flat()).toEqual([
        'asc-never',
        ...Array.from({ length: 19 }, (_, index) => `asc-r${index + 1}`),
      ]);
    });

    it('clears nothing when the list was cut', async () => {
      const { sync, api } = harness({
        rows: [answeredRow('r1')],
        complete: false,
      });

      await expect(sync.run(VISIBLE)).resolves.toEqual({
        changed: 0,
        cleared: 0,
      });
      expect(api.hasResponse).not.toHaveBeenCalled();
    });
  });
});
