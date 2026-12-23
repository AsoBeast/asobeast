import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ReviewReplyPostRequest, Store } from '@asobeast/shared';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import {
  AscError,
  AscForbiddenError,
  AscRejectedKeyError,
  AscUnreachableError,
} from '../store-connect/asc-errors';
import type { AscReviewsApi } from '../store-connect/asc-reviews-api';
import { GcsUnreachableError } from '../store-connect/play/gcs-transport';
import { PlayForbiddenError } from '../store-connect/play/play-publisher-api';
import type { PlayPublisherApi } from '../store-connect/play/play-publisher-api';
import type { StoreConnectionService } from '../store-connect/store-connection.service';
import type { AscReviewLocator } from './asc-review-locator.service';
import { KeptReplyChangedError } from './kept-reply-changed.error';
import {
  APP_OUTSIDE_TEAM,
  REPLY_ROLE_NEEDED,
} from './review-reply-post-errors';
import {
  CHANGED_MEANWHILE,
  NO_KEPT_REPLY,
  NOTHING_POSTED,
  OWN_APPS_ONLY,
  PLAY_NO_WITHDRAW,
  POST_STARTS_WITHIN_MS,
  ReviewReplyPoster,
} from './review-reply-poster.service';
import type { ReviewsService } from './reviews.service';
import { StoreReplyChangedError } from './store-reply-changed.error';

const EDITED = new Date('2026-10-20T08:00:00.000Z');

interface Options {
  store?: Store;
  text?: string | null;
  postedAt?: Date | null;
  storeResponseId?: string | null;
  storeReviewId?: string | null;
  replyText?: string | null;
  competitor?: boolean;
  connection?: 'active' | 'rejected' | null;
}

function harness(options: Options = {}) {
  const store = options.store ?? 'APP_STORE';
  const writes: { reply?: unknown; created?: unknown; review?: unknown } = {};
  const tx = {
    reviewReply: {
      upsert: jest.fn((args: { create: unknown; update: unknown }) => {
        writes.reply = args.update;
        writes.created = args.create;
        return Promise.resolve({});
      }),
      updateMany: jest.fn((args: { data: unknown }) => {
        writes.reply = args.data;
        return Promise.resolve({ count: 1 });
      }),
    },
    review: {
      updateMany: jest.fn((args: { data: unknown }) => {
        writes.review = args.data;
        return Promise.resolve({ count: 1 });
      }),
    },
  };
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'app-1',
        store,
        storeAppId: store === 'APP_STORE' ? '1234' : 'com.focus',
        country: 'us',
        isCompetitor: options.competitor ?? false,
      }),
    },
    review: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'rev-1',
        reviewId: 'store-review-1',
        userName: 'Jordan',
        score: 2,
        title: 'Crashes',
        text: 'It crashes',
        reviewedAt: EDITED,
        storeReviewId: options.storeReviewId ?? null,
        repliedAt: options.replyText ? EDITED : null,
        replyText: options.replyText ?? null,
        reply:
          options.text === null
            ? null
            : {
                text: options.text ?? '  Thanks, fixed in 3.5  ',
                storeResponseId: options.storeResponseId ?? null,
                postedAt: options.postedAt ?? null,
              },
      }),
    },
    withTransaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const asc = {
    seesApp: jest.fn().mockResolvedValue(true),
    respond: jest.fn().mockResolvedValue({
      id: 'response-1',
      state: 'PENDING_PUBLISH',
      lastModifiedDate: '',
    }),
    deleteResponse: jest.fn().mockResolvedValue(undefined),
    currentReview: jest.fn().mockResolvedValue({ rating: 2, reply: null }),
  };
  const play = {
    signIn: jest.fn().mockResolvedValue(undefined),
    currentReply: jest.fn().mockResolvedValue({ checked: true, reply: null }),
    reply: jest.fn().mockResolvedValue({ replyText: 'x', lastEdited: EDITED }),
  };
  const opened = <A>(api: A) =>
    options.connection === null
      ? null
      : { status: options.connection ?? 'active', api };
  const connections = {
    openAppStoreReviews: jest.fn(() =>
      Promise.resolve(opened(asc as unknown as AscReviewsApi)),
    ),
    openPlayPublisher: jest.fn(() =>
      Promise.resolve(opened(play as unknown as PlayPublisherApi)),
    ),
    markReplyAccess: jest.fn().mockResolvedValue(undefined),
    markRejected: jest.fn().mockResolvedValue(undefined),
  };
  const locator = { locate: jest.fn().mockResolvedValue('asc-review-9') };
  const reviews = { item: jest.fn().mockResolvedValue({ id: 'rev-1' }) };
  const poster = new ReviewReplyPoster(
    prisma as unknown as PrismaService,
    { require: () => 'ws_1' } as unknown as WorkspaceContext,
    connections as unknown as StoreConnectionService,
    locator as unknown as AscReviewLocator,
    reviews as unknown as ReviewsService,
  );
  return {
    poster,
    prisma,
    asc,
    play,
    connections,
    locator,
    reviews,
    writes,
    tx,
  };
}

describe('ReviewReplyPoster', () => {
  it('refuses a review without kept text before opening a connection', async () => {
    const { poster, connections } = harness({ text: null });

    const refusal = poster.post('app-1', 'rev-1', 'user-1');
    await expect(refusal).rejects.toBeInstanceOf(BadRequestException);
    await expect(refusal).rejects.toThrow(NO_KEPT_REPLY);
    expect(connections.openAppStoreReviews).not.toHaveBeenCalled();
  });

  it('holds the text to the store limit before any request', async () => {
    const { poster, connections } = harness({
      store: 'GOOGLE_PLAY',
      text: 'a'.repeat(351),
    });

    await expect(poster.post('app-1', 'rev-1', 'user-1')).rejects.toThrow(
      'at most 350 characters',
    );
    expect(connections.openPlayPublisher).not.toHaveBeenCalled();
  });

  it('refuses the review of a competitor', async () => {
    const { poster, connections } = harness({ competitor: true });

    await expect(poster.post('app-1', 'rev-1', 'user-1')).rejects.toThrow(
      OWN_APPS_ONLY,
    );
    expect(connections.openAppStoreReviews).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown app or review', async () => {
    const { poster, prisma } = harness();
    prisma.review.findFirst.mockResolvedValueOnce(null);
    await expect(poster.post('app-1', 'gone', 'user-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    prisma.app.findFirst.mockResolvedValueOnce(null);
    await expect(poster.post('gone', 'rev-1', 'user-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each([
    ['without a connection', null, 'Connect App Store Connect in Integrations'],
    [
      'for a rejected connection',
      'rejected' as const,
      'refused the connected key',
    ],
  ])('answers 409 %s', async (_, connection, message) => {
    const { poster, asc } = harness({ connection });

    const refusal = poster.post('app-1', 'rev-1', 'user-1');
    await expect(refusal).rejects.toBeInstanceOf(ConflictException);
    await expect(refusal).rejects.toThrow(message);
    expect(asc.respond).not.toHaveBeenCalled();
  });

  it('locates an app store review, responds with the kept text and records the post', async () => {
    const { poster, asc, locator, writes, connections } = harness();

    await expect(poster.post('app-1', 'rev-1', 'user-1')).resolves.toEqual({
      review: { id: 'rev-1' },
    });

    expect(locator.locate).toHaveBeenCalledWith(
      asc,
      expect.objectContaining({
        id: 'app-1',
        storeAppId: '1234',
        country: 'us',
      }),
      expect.objectContaining({ id: 'rev-1', storeReviewId: null }),
    );
    expect(asc.respond).toHaveBeenCalledWith(
      'asc-review-9',
      'Thanks, fixed in 3.5',
    );
    expect(writes.reply).toMatchObject({
      postedText: 'Thanks, fixed in 3.5',
      postState: 'pending',
      storeResponseId: 'response-1',
      postedByUserId: 'user-1',
    });
    expect(writes.reply).not.toHaveProperty('storeReviewId');
    const { postedAt, repliedAt } = writes.reply as Record<string, Date>;
    expect(postedAt).toBeInstanceOf(Date);
    expect(repliedAt).toBe(postedAt);
    expect(writes.review).toEqual({
      repliedAt: postedAt,
      replyText: 'Thanks, fixed in 3.5',
      withdrawnResponseId: null,
    });
    expect(connections.markReplyAccess).toHaveBeenCalledWith(
      'APP_STORE',
      'allowed',
    );
  });

  it('keeps the post on a reply discarded while it was being posted', async () => {
    const { poster, writes } = harness();

    await poster.post('app-1', 'rev-1', 'user-1');

    expect(writes.created).toMatchObject({
      reviewId: 'rev-1',
      appId: 'app-1',
      workspaceId: 'ws_1',
      text: 'Thanks, fixed in 3.5',
      postedText: 'Thanks, fixed in 3.5',
      storeResponseId: 'response-1',
    });
  });

  it('locates the review again when the remembered app store id is gone', async () => {
    const { poster, asc, locator, writes } = harness({
      storeReviewId: 'asc-stale',
    });
    locator.locate
      .mockResolvedValueOnce('asc-stale')
      .mockResolvedValueOnce('asc-fresh');
    asc.respond.mockRejectedValueOnce(new AscError('gone', 404, 'NOT_FOUND'));

    await poster.post('app-1', 'rev-1', 'user-1');

    const [, , relocated] = locator.locate.mock.lastCall as [
      unknown,
      unknown,
      { storeReviewId: string | null },
    ];
    expect(relocated.storeReviewId).toBeNull();
    expect(asc.respond).toHaveBeenLastCalledWith(
      'asc-fresh',
      'Thanks, fixed in 3.5',
    );
    expect(writes.reply).not.toHaveProperty('storeReviewId');
  });

  it('does not locate again after a 404 on a review it just located', async () => {
    const { poster, asc, locator } = harness();
    asc.respond.mockRejectedValueOnce(new AscError('gone', 404, 'NOT_FOUND'));

    await expect(
      poster.post('app-1', 'rev-1', 'user-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(locator.locate).toHaveBeenCalledTimes(1);
  });

  it('answers the post even when recording the reply access fails', async () => {
    const { poster, connections } = harness();
    connections.markReplyAccess.mockRejectedValueOnce(new Error('db down'));

    await expect(poster.post('app-1', 'rev-1', 'user-1')).resolves.toEqual({
      review: { id: 'rev-1' },
    });
  });

  it('records a response apple already published as published', async () => {
    const { poster, asc, writes } = harness();
    asc.respond.mockResolvedValueOnce({
      id: 'response-1',
      state: 'PUBLISHED',
      lastModifiedDate: '',
    });

    await poster.post('app-1', 'rev-1', 'user-1');

    expect(writes.reply).toMatchObject({ postState: 'published' });
  });

  it('replies to a google play review by its store id and records the post as published', async () => {
    const { poster, play, writes, locator } = harness({ store: 'GOOGLE_PLAY' });

    await poster.post('app-1', 'rev-1', 'user-1');

    expect(play.reply).toHaveBeenCalledWith(
      'com.focus',
      'store-review-1',
      'Thanks, fixed in 3.5',
    );
    expect(locator.locate).not.toHaveBeenCalled();
    expect(writes.reply).toMatchObject({
      postedAt: EDITED,
      repliedAt: EDITED,
      postState: 'published',
      storeResponseId: null,
    });
    expect(writes.review).toEqual({
      repliedAt: EDITED,
      replyText: 'Thanks, fixed in 3.5',
      withdrawnResponseId: null,
    });
  });

  it('records the first reply and its score only while the store shows none', async () => {
    const { poster, tx } = harness({ store: 'GOOGLE_PLAY' });

    await poster.post('app-1', 'rev-1', 'user-1');

    expect(tx.review.updateMany.mock.calls.map(([args]) => args)).toEqual([
      {
        where: { id: 'rev-1', appId: 'app-1', repliedAt: null, score: 2 },
        data: { firstRepliedAt: EDITED, scoreAtReply: 2 },
      },
      {
        where: { id: 'rev-1', appId: 'app-1' },
        data: {
          repliedAt: EDITED,
          replyText: 'Thanks, fixed in 3.5',
          withdrawnResponseId: null,
        },
      },
    ]);
  });

  it.each([
    ['APP_STORE' as const, new AscForbiddenError('no', 403, 'FORBIDDEN_ERROR')],
    ['GOOGLE_PLAY' as const, new PlayForbiddenError('no', 403)],
  ])(
    'turns a missing %s role into 403 and remembers it',
    async (store, error) => {
      const { poster, asc, play, connections, tx } = harness({ store });
      asc.respond.mockRejectedValueOnce(error);
      play.reply.mockRejectedValueOnce(error);

      const refusal = poster.post('app-1', 'rev-1', 'user-1');
      await expect(refusal).rejects.toBeInstanceOf(ForbiddenException);
      await expect(refusal).rejects.toThrow(REPLY_ROLE_NEEDED[store]);
      expect(connections.markReplyAccess).toHaveBeenCalledWith(
        store,
        'forbidden',
      );
      expect(connections.markRejected).not.toHaveBeenCalled();
      expect(tx.reviewReply.upsert).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['post', 'respond'],
    ['withdraw', 'deleteResponse'],
  ] as const)(
    'names the team of an app the key cannot see on a %s and marks nothing',
    async (action, call) => {
      const { poster, asc, connections, tx } = harness({
        postedAt: EDITED,
        storeResponseId: 'response-1',
      });
      asc[call].mockRejectedValueOnce(
        new AscForbiddenError('no', 403, 'FORBIDDEN_ERROR'),
      );
      asc.seesApp.mockResolvedValueOnce(false);

      const refusal = poster[action]('app-1', 'rev-1', 'user-1');
      await expect(refusal).rejects.toBeInstanceOf(ForbiddenException);
      await expect(refusal).rejects.toThrow(APP_OUTSIDE_TEAM);
      expect(asc.seesApp).toHaveBeenCalledWith('1234');
      expect(connections.markReplyAccess).not.toHaveBeenCalled();
      expect(connections.markRejected).not.toHaveBeenCalled();
      expect(tx.review.updateMany).not.toHaveBeenCalled();
    },
  );

  it('asks for the app only after a role refusal', async () => {
    const { poster, asc } = harness();
    await poster.post('app-1', 'rev-1', 'user-1');
    asc.respond.mockRejectedValueOnce(new AscError('no', 409, 'ENTITY_ERROR'));
    await expect(
      poster.post('app-1', 'rev-1', 'user-1'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    expect(asc.seesApp).not.toHaveBeenCalled();
  });

  it('turns a rejected key into 422 and marks the connection rejected', async () => {
    const { poster, asc, connections, tx } = harness();
    asc.respond.mockRejectedValueOnce(
      new AscRejectedKeyError('revoked', 401, 'NOT_AUTHORIZED'),
    );

    await expect(
      poster.post('app-1', 'rev-1', 'user-1'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(connections.markRejected).toHaveBeenCalledWith(
      'APP_STORE',
      expect.stringContaining('refused this key'),
    );
    expect(connections.markReplyAccess).not.toHaveBeenCalled();
    expect(tx.reviewReply.upsert).not.toHaveBeenCalled();
  });

  describe('when the store holds another reply', () => {
    const THEIRS = 'A teammate answered';

    const refusedWith = async (count: number, replyText: string | null) => {
      const { poster, asc, reviews, tx } = harness();
      asc.currentReview.mockResolvedValueOnce({
        rating: 2,
        reply: {
          responseId: 'response-9',
          text: THEIRS,
          repliedAt: EDITED,
          state: 'PUBLISHED',
        },
      });
      tx.review.updateMany.mockResolvedValueOnce({ count });
      const review = { id: 'rev-1', replyText };
      reviews.item.mockResolvedValueOnce(review);

      const refusal: unknown = await poster
        .post('app-1', 'rev-1', 'user-1', { onlyIfUnchanged: true })
        .catch((error: unknown) => error);

      expect(asc.respond).not.toHaveBeenCalled();
      expect(tx.reviewReply.upsert).not.toHaveBeenCalled();
      return { refusal, review };
    };

    it.each([
      ['this write', 1],
      ['a sync that came first', 0],
    ])('shows it when %s stored it', async (_, count) => {
      const { refusal, review } = await refusedWith(count, THEIRS);

      expect(refusal).toBeInstanceOf(StoreReplyChangedError);
      expect((refusal as StoreReplyChangedError).detail).toEqual({
        code: 'STORE_REPLY_CHANGED',
        text: THEIRS,
        review,
      });
    });

    it.each([
      ['no reply', null],
      ['another reply', 'An older answer'],
    ])('asks to try again when the review holds %s', async (_, replyText) => {
      const { refusal } = await refusedWith(0, replyText);

      expect(refusal).toBeInstanceOf(ConflictException);
      expect((refusal as ConflictException).message).toBe(CHANGED_MEANWHILE);
    });
  });

  describe('when the page showed something else', () => {
    const SHOWN = 'Thanks, fixed in 3.5';

    const refusalOf = async (
      options: Options,
      request: ReviewReplyPostRequest,
      review: object,
    ) => {
      const { poster, asc, play, reviews, connections, tx } = harness(options);
      reviews.item.mockResolvedValueOnce(review);

      const refusal: unknown = await poster
        .post('app-1', 'rev-1', 'user-1', request)
        .catch((error: unknown) => error);

      expect(connections.openAppStoreReviews).not.toHaveBeenCalled();
      expect(connections.openPlayPublisher).not.toHaveBeenCalled();
      expect(asc.respond).not.toHaveBeenCalled();
      expect(play.reply).not.toHaveBeenCalled();
      expect(tx.reviewReply.upsert).not.toHaveBeenCalled();
      return refusal;
    };

    it.each([
      ['another text', 'Do not send this', 'Do not send this'],
      ['another line break', 'Thanks,\nfixed in 3.5', 'Thanks,\nfixed in 3.5'],
      ['no text', '  ', null],
      ['no reply', null, null],
    ])('posts nothing when the kept reply holds %s', async (_, text, found) => {
      const review = { id: 'rev-1', reply: text === null ? null : { text } };

      const refusal = await refusalOf({ text }, { shownText: SHOWN }, review);

      expect(refusal).toBeInstanceOf(KeptReplyChangedError);
      expect((refusal as KeptReplyChangedError).detail).toEqual({
        code: 'KEPT_REPLY_CHANGED',
        text: found,
        review,
      });
    });

    it.each([
      ['a reply the page did not show', 'A teammate answered', null],
      ['another reply', 'A teammate answered', 'An older answer'],
      ['no reply any more', null, 'An older answer'],
    ])(
      'posts nothing when the store is known to hold %s',
      async (_, replyText, shownStoreReply) => {
        const review = { id: 'rev-1', replyText };

        const refusal = await refusalOf(
          { store: 'GOOGLE_PLAY', replyText },
          { shownText: SHOWN, shownStoreReply },
          review,
        );

        expect(refusal).toBeInstanceOf(StoreReplyChangedError);
        expect((refusal as StoreReplyChangedError).detail).toEqual({
          code: 'STORE_REPLY_CHANGED',
          text: replyText,
          review,
        });
      },
    );

    it.each([
      ['the same store reply', 'Their\r\nanswer', 'Their\nanswer'],
      ['no store reply', null, null],
      ['the text being sent as the store reply', SHOWN, null],
    ])(
      'posts when the page showed %s',
      async (_, replyText, shownStoreReply) => {
        const { poster, asc } = harness({ replyText });

        await poster.post('app-1', 'rev-1', 'user-1', {
          shownText: `${SHOWN} `,
          shownStoreReply,
        });

        expect(asc.respond).toHaveBeenCalledWith('asc-review-9', SHOWN);
      },
    );
  });

  describe('when the store is slow', () => {
    beforeEach(() => jest.useFakeTimers({ now: EDITED }));
    afterEach(() => jest.useRealTimers());

    const readsFor = (ms: number, read: jest.Mock) =>
      read.mockImplementation(() => {
        jest.setSystemTime(EDITED.getTime() + ms);
        return Promise.resolve({ checked: true, reply: null, rating: 2 });
      });

    it('posts nothing when reading the review left no time to post it', async () => {
      const apple = harness();
      readsFor(POST_STARTS_WITHIN_MS + 1, apple.asc.currentReview);
      const google = harness({ store: 'GOOGLE_PLAY' });

      await expect(
        apple.poster.post('app-1', 'rev-1', 'user-1', {
          onlyIfUnchanged: true,
        }),
      ).rejects.toThrow('App Store Connect answered too slowly');
      jest.setSystemTime(EDITED);
      readsFor(POST_STARTS_WITHIN_MS + 1, google.play.currentReply);
      await expect(
        google.poster.post('app-1', 'rev-1', 'user-1', {
          onlyIfUnchanged: true,
        }),
      ).rejects.toThrow('Google Play answered too slowly');

      expect(apple.asc.respond).not.toHaveBeenCalled();
      expect(google.play.reply).not.toHaveBeenCalled();
    });

    it('posts nothing when signing in to google left no time to post it', async () => {
      const { poster, play } = harness({ store: 'GOOGLE_PLAY' });
      play.signIn.mockImplementation(() => {
        jest.setSystemTime(EDITED.getTime() + POST_STARTS_WITHIN_MS + 1);
        return Promise.resolve();
      });

      await expect(poster.post('app-1', 'rev-1', 'user-1')).rejects.toThrow(
        'Google Play answered too slowly',
      );
      expect(play.reply).not.toHaveBeenCalled();
    });

    it('never says a reply may be posted when only the sign in got no answer', async () => {
      const { poster, play } = harness({ store: 'GOOGLE_PLAY' });
      play.signIn.mockRejectedValue(new GcsUnreachableError('timeout'));

      const refusal: unknown = await poster
        .post('app-1', 'rev-1', 'user-1')
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(Error);
      expect((refusal as Error).message).not.toMatch(/may/);
      expect(play.reply).not.toHaveBeenCalled();
    });

    it('posts when the review was read in time', async () => {
      const { poster, asc } = harness();
      readsFor(POST_STARTS_WITHIN_MS, asc.currentReview);

      await poster.post('app-1', 'rev-1', 'user-1', { onlyIfUnchanged: true });

      expect(asc.respond).toHaveBeenCalled();
    });

    it('says the reply may be posted when the store never answered the post', async () => {
      const apple = harness();
      apple.asc.respond.mockRejectedValue(new AscUnreachableError('timeout'));
      const google = harness({ store: 'GOOGLE_PLAY' });
      google.play.reply.mockRejectedValue(new GcsUnreachableError('timeout'));

      for (const { poster } of [apple, google]) {
        await expect(poster.post('app-1', 'rev-1', 'user-1')).rejects.toThrow(
          'so the reply may be posted already',
        );
      }
    });
  });

  it('withdraws an app store response, clears both halves and keeps the response id', async () => {
    const { poster, asc, writes } = harness({
      postedAt: EDITED,
      storeResponseId: 'response-1',
    });

    await poster.withdraw('app-1', 'rev-1');

    expect(asc.deleteResponse).toHaveBeenCalledWith('response-1');
    expect(writes.reply).toEqual({
      postedAt: null,
      postedText: null,
      postState: null,
      postedByUserId: null,
      repliedAt: null,
    });
    expect(writes.review).toEqual({
      repliedAt: null,
      replyText: null,
      firstRepliedAt: null,
      scoreAtReply: null,
      withdrawnResponseId: 'response-1',
    });
  });

  it('refuses to withdraw a google play reply with 409', async () => {
    const { poster, connections } = harness({
      store: 'GOOGLE_PLAY',
      postedAt: EDITED,
    });

    await expect(poster.withdraw('app-1', 'rev-1')).rejects.toThrow(
      PLAY_NO_WITHDRAW,
    );
    expect(connections.openPlayPublisher).not.toHaveBeenCalled();
  });

  it('answers 404 when nothing was posted', async () => {
    const { poster, asc } = harness();

    const refusal = poster.withdraw('app-1', 'rev-1');
    await expect(refusal).rejects.toBeInstanceOf(NotFoundException);
    await expect(refusal).rejects.toThrow(NOTHING_POSTED);
    expect(asc.deleteResponse).not.toHaveBeenCalled();
  });
});
