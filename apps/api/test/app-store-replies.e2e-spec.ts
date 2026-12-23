import './helpers/enable-store-connect';
import { Store } from '@prisma/client';
import {
  type AppAuditResult,
  replyStateOf,
  type ReviewItem,
  type ReviewList,
  type ReviewReplyPostResult,
  type StoreConnectionItem,
  type StoreConnectionState,
  type WorkspaceReviewList,
} from '@asobeast/shared';
import { ActionsGenerator } from '../src/actions/actions.generator';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { DailyBudgetService } from '../src/jobs/daily-budget.service';
import { REPORTS_ROLE_NEEDED } from '../src/store-connect/asc-report-sync.service';
import { AscReviewReplySync } from '../src/store-connect/asc-review-reply-sync.service';
import { AscReviewsApi } from '../src/store-connect/asc-reviews-api';
import { StoreReportSyncService } from '../src/store-connect/store-report-sync.service';
import { ownerAgent } from './helpers/session';
import {
  answer,
  CONNECTION_REQUEST,
  pauseStoreReports,
  refusal,
  startStoreConnectApp,
  type StoreConnectHarness,
} from './helpers/store-connect-harness';
import { asWorkspace } from './helpers/tenancy';
import { clearRateLimitCounters, obliterateQueues } from './obliterate-queues';

const STORE_APP_ID = '1234567890';
const SECOND_STORE_APP_ID = '2234567890';
const REVIEWED = '2026-09-05T15:12:00.000Z';
const REPLIED = '2026-09-06T09:00:00.000Z';
const EDITED = '2026-09-08T09:00:00.000Z';
const TEXT = 'Fixed in 3.5, please update.';
const POSTED_TEXT = 'Thanks for telling us, version 3.5 fixes the crash.';
const DAY_MS = 86_400_000;
const NEGATIVE_REVIEWS = 6;

const ANSWERED_LIST = /\/customerReviews\?exists\[publishedResponse\]=true/;
const REPORT_REQUESTS = /\/analyticsReportRequests\?/;
const SINGLE_REVIEW = /^\/v1\/customerReviews\//;

const WORDS = {
  rating: 1,
  title: 'Crashes on launch',
  body: 'Every time I open it the app closes.',
  reviewerNickname: 'sleepless',
  createdDate: '2026-09-05T08:12:00-07:00',
  territory: 'USA',
};

interface Answered {
  id?: string;
  words?: Partial<typeof WORDS>;
  responseId?: string;
  text?: string;
  date?: string;
  state?: 'PUBLISHED' | 'PENDING_PUBLISH';
}

const RESPONSE = 'customerReviewResponses';

const answeredPage = (entries: Answered[], next?: string) => ({
  data: entries.map(({ id = 'asc-1', words, responseId = 'resp-1' }) => ({
    type: 'customerReviews',
    id,
    attributes: { ...WORDS, ...words },
    relationships: { response: { data: { type: RESPONSE, id: responseId } } },
  })),
  included: entries.map(
    ({
      responseId = 'resp-1',
      text = TEXT,
      date = REPLIED,
      state = 'PUBLISHED',
    }) => ({
      type: RESPONSE,
      id: responseId,
      attributes: { responseBody: text, lastModifiedDate: date, state },
    }),
  ),
  links: next ? { next } : {},
});

describe('App Store replies from App Store Connect (e2e)', () => {
  let harness: StoreConnectHarness;
  let owner: Awaited<ReturnType<typeof ownerAgent>>;
  let appId: string;
  let reviewId: string;

  const createApp = async (
    storeAppId: string,
    overrides: { store?: Store; isCompetitor?: boolean } = {},
  ) =>
    (
      await harness.prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.APP_STORE,
          storeAppId,
          country: 'us',
          name: 'Focus',
          ...overrides,
        },
      })
    ).id;

  const createReview = async (
    ownerAppId: string,
    storeId: string,
    overrides: { reviewedAt?: Date; userName?: string } = {},
  ) =>
    (
      await harness.prisma.review.create({
        data: {
          appId: ownerAppId,
          reviewId: storeId,
          userName: WORDS.reviewerNickname,
          score: WORDS.rating,
          title: WORDS.title,
          text: WORDS.body,
          reviewedAt: new Date(REVIEWED),
          ...overrides,
        },
      })
    ).id;

  const serveApps = (...ids: string[]) =>
    harness.asc.on(
      'GET',
      /^\/v1\/apps\?filter/,
      answer({ data: ids.map((id) => ({ type: 'apps', id })) }),
    );

  const connect = async () => {
    await owner
      .put('/store-connections/APP_STORE')
      .send(CONNECTION_REQUEST)
      .expect(200);
    harness.asc.reset();
    serveApps(STORE_APP_ID);
  };

  const serve = (...entries: Answered[]) =>
    harness.asc.on('GET', ANSWERED_LIST, answer(answeredPage(entries)));

  const sync = async () => {
    const summary = await asWorkspace(harness.app, () =>
      harness.app.get(StoreReportSyncService).run('APP_STORE', true),
    );
    if (!summary) throw new Error('the sync did not run');
    return summary;
  };

  const synced = async (...entries: Answered[]) => {
    serve(...entries);
    return sync();
  };

  const rowOf = (id = reviewId) =>
    harness.prisma.review.findUniqueOrThrow({
      where: { id },
      include: { reply: true },
    });

  const listOf = async (id = appId) =>
    (await owner.get(`/apps/${id}/reviews`).expect(200)).body as ReviewList;

  const shown = async (): Promise<ReviewItem> => {
    const item = (await listOf()).reviews.find(({ id }) => id === reviewId);
    if (!item) throw new Error('the review is gone');
    return item;
  };

  const shownState = async () => replyStateOf(await shown());

  const connection = async (): Promise<StoreConnectionItem> =>
    (
      (await owner.get('/store-connections').expect(200))
        .body as StoreConnectionState
    ).connections[0];

  const appleCalls = (pattern: RegExp) =>
    harness.asc.requests.filter(({ path }) => pattern.test(path));

  const replyPath = () => `/apps/${appId}/reviews/${reviewId}/reply`;

  const postReply = async (text = POSTED_TEXT) => {
    await owner.patch(replyPath()).send({ text }).expect(200);
    return (await owner.post(`${replyPath()}/post`).expect(200))
      .body as ReviewReplyPostResult;
  };

  const withdraw = () => owner.delete(`${replyPath()}/post`).expect(200);

  const scriptPosting = () =>
    harness.asc
      .on(
        'GET',
        /\/customerReviews\?filter/,
        answer({ data: [{ id: 'asc-1', attributes: WORDS }], links: {} }),
      )
      .on(
        'POST',
        /customerReviewResponses/,
        answer(
          {
            data: {
              type: RESPONSE,
              id: 'resp-posted',
              attributes: { state: 'PENDING_PUBLISH' },
            },
          },
          201,
        ),
      )
      .on('DELETE', /customerReviewResponses/, answer(null, 204));

  const changeDuringRead = (change: () => Promise<unknown>) => {
    const original = Object.getOwnPropertyDescriptor(
      AscReviewsApi.prototype,
      'answeredReviews',
    )?.value as AscReviewsApi['answeredReviews'];
    jest
      .spyOn(AscReviewsApi.prototype, 'answeredReviews')
      .mockImplementationOnce(async function (
        this: AscReviewsApi,
        ...args: Parameters<AscReviewsApi['answeredReviews']>
      ) {
        await change();
        return original.apply(this, args);
      });
  };

  const unchangedBy = async (run: () => Promise<unknown>) => {
    const before = await rowOf();
    await run();
    const after = await rowOf();
    expect({ ...after, replyCheckedAt: null }).toEqual({
      ...before,
      replyCheckedAt: null,
    });
    return after;
  };

  beforeAll(async () => {
    harness = await startStoreConnectApp();
    owner = await ownerAgent(harness.app);
  }, 60_000);

  beforeEach(async () => {
    harness.asc.reset();
    await harness.prisma.storeConnection.deleteMany({});
    await harness.prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    await obliterateQueues(harness.app);
    await pauseStoreReports(harness.app);
    await clearRateLimitCounters(harness.app);
    appId = await createApp(STORE_APP_ID);
    reviewId = await createReview(appId, 'rss-1');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    harness.app.get(AscReviewReplySync).maxPages = 10;
  });

  afterAll(async () => {
    await harness.prisma.storeConnection.deleteMany({});
    await obliterateQueues(harness.app);
    await harness.app.close();
    await harness.prisma.$disconnect();
  });

  describe('reading', () => {
    beforeEach(connect);

    it('a reply written in App Store Connect shows on the review', async () => {
      const before = await listOf();

      await expect(synced({})).resolves.toMatchObject({ replies: 1 });

      expect(await shown()).toMatchObject({
        replyText: TEXT,
        repliedAt: REPLIED,
      });
      await expect(shownState()).resolves.toBe('replied');
      const after = await listOf();
      expect(after.counts).toEqual({
        ...before.counts,
        needsReply: (before.counts?.needsReply ?? 0) - 1,
        replied: (before.counts?.replied ?? 0) + 1,
      });
      await expect(rowOf()).resolves.toMatchObject({
        storeReviewId: 'asc-1',
        firstRepliedAt: new Date(REPLIED),
        scoreAtReply: 1,
      });
      await expect(connection()).resolves.toMatchObject({
        status: 'active',
        reviewAccess: 'allowed',
      });
    });

    it('a second sync changes nothing', async () => {
      await synced({});
      const first = await rowOf();

      const after = await unchangedBy(async () =>
        expect(await synced({})).toMatchObject({
          replies: 0,
          repliesCleared: 0,
        }),
      );

      expect(Number(after.replyCheckedAt)).toBeGreaterThan(
        Number(first.replyCheckedAt),
      );
    });

    it('an edited reply replaces the stored one', async () => {
      await synced({});

      await synced({ text: 'Fixed in 3.6.', date: EDITED });

      await expect(rowOf()).resolves.toMatchObject({
        replyText: 'Fixed in 3.6.',
        repliedAt: new Date(EDITED),
        firstRepliedAt: new Date(REPLIED),
        scoreAtReply: 1,
      });
    });

    it('follows the kept id after the customer changed the words', async () => {
      await synced({});

      await synced({
        words: { rating: 5, title: 'Works', body: 'Thank you.' },
        text: 'Glad it works.',
        date: EDITED,
      });

      await expect(shown()).resolves.toMatchObject({
        replyText: 'Glad it works.',
      });
    });

    it('two equal reviews stay as they are', async () => {
      const twinId = await createReview(appId, 'rss-2');

      await expect(synced({})).resolves.toMatchObject({ replies: 0 });

      for (const id of [reviewId, twinId]) {
        await expect(rowOf(id)).resolves.toMatchObject({
          repliedAt: null,
          storeReviewId: null,
        });
      }
    });

    it('a reply older than the review never reads as updated', async () => {
      await synced({ date: '2026-09-01T09:00:00.000Z' });

      await expect(shownState()).resolves.toBe('replied');
      const queue = (await owner.get('/reviews').expect(200))
        .body as WorkspaceReviewList;
      expect(queue.counts).toMatchObject({ replied: 1, updated: 0 });
      await expect(rowOf()).resolves.toMatchObject({
        repliedAt: new Date(REVIEWED),
        firstRepliedAt: null,
        scoreAtReply: null,
      });
    });

    it("the owner's mark survives", async () => {
      await owner.patch(replyPath()).send({ replied: true }).expect(200);
      await harness.prisma.review.update({
        where: { id: reviewId },
        data: { storeReviewId: 'asc-1' },
      });
      harness.asc.on('GET', SINGLE_REVIEW, answer({ data: { id: 'asc-1' } }));

      await unchangedBy(() => synced());
      await unchangedBy(() => synced());

      expect(appleCalls(SINGLE_REVIEW)).toHaveLength(0);
      await expect(shownState()).resolves.toBe('replied');
    });
  });

  describe('clearing', () => {
    beforeEach(async () => {
      await connect();
      await synced({});
      harness.asc.requests.length = 0;
    });

    it('a reply deleted in App Store Connect is cleared', async () => {
      harness.asc.on(
        'GET',
        SINGLE_REVIEW,
        answer({ data: { type: 'customerReviews', id: 'asc-1' } }),
      );

      await expect(synced()).resolves.toMatchObject({
        replies: 0,
        repliesCleared: 1,
      });

      expect(appleCalls(SINGLE_REVIEW).map(({ path }) => path)).toEqual([
        '/v1/customerReviews/asc-1?include=response',
      ]);
      await expect(shownState()).resolves.toBe('needs_reply');
      await expect(rowOf()).resolves.toMatchObject({
        repliedAt: null,
        replyText: null,
        firstRepliedAt: null,
        scoreAtReply: null,
        storeReviewId: 'asc-1',
      });
    });

    it('keeps a reply whose edit waits to be published', async () => {
      harness.asc.on(
        'GET',
        SINGLE_REVIEW,
        answer({ data: answeredPage([{}]).data[0] }),
      );

      await unchangedBy(() => synced());

      expect(appleCalls(SINGLE_REVIEW)).toHaveLength(1);
    });

    it('keeps the reply of a review the customer deleted', async () => {
      harness.asc.on('GET', SINGLE_REVIEW, refusal(404, 'NOT_FOUND'));

      await unchangedBy(() => synced());

      expect(appleCalls(SINGLE_REVIEW)).toHaveLength(1);
    });

    it('clears nothing after a partial read', async () => {
      harness.app.get(AscReviewReplySync).maxPages = 1;
      harness.asc.on(
        'GET',
        ANSWERED_LIST,
        answer(
          answeredPage(
            [],
            `https://api.appstoreconnect.apple.com/v1/apps/${STORE_APP_ID}/customerReviews?cursor=2`,
          ),
        ),
      );

      await unchangedBy(sync);

      expect(appleCalls(SINGLE_REVIEW)).toHaveLength(0);
    });

    it('clears nothing when a later page fails', async () => {
      harness.asc
        .on(
          'GET',
          ANSWERED_LIST,
          answer(
            answeredPage(
              [],
              `https://api.appstoreconnect.apple.com/v1/apps/${STORE_APP_ID}/customerReviews?cursor=2`,
            ),
          ),
        )
        .on(
          'GET',
          /customerReviews\?cursor=2/,
          refusal(400, 'PARAMETER_ERROR'),
        );

      await unchangedBy(sync);

      expect(appleCalls(SINGLE_REVIEW)).toHaveLength(0);
    });
  });

  describe('with a reply posted from here', () => {
    beforeEach(async () => {
      await connect();
      scriptPosting();
    });

    const publishedPost = async () => {
      await postReply();
      const posted = await rowOf();
      const published = {
        responseId: 'resp-posted',
        text: POSTED_TEXT,
        date: posted.repliedAt?.toISOString(),
      };
      return { posted, published };
    };

    it('a pending post becomes published', async () => {
      const { posted, published } = await publishedPost();

      await expect(synced(published)).resolves.toMatchObject({ replies: 1 });

      const { post } = (await shown()).reply ?? {};
      expect(post).toMatchObject({
        state: 'published',
        postedAt: posted.reply?.postedAt?.toISOString(),
        postedText: POSTED_TEXT,
        postedBy: 'owner@example.com',
      });
    });

    it('a pending post missing from the list stays', async () => {
      await postReply();

      await unchangedBy(() => synced());

      expect(appleCalls(SINGLE_REVIEW)).toHaveLength(0);
      expect((await shown()).reply?.post?.state).toBe('pending');
    });

    it('a published post deleted in App Store Connect is cleared and keeps the draft', async () => {
      const { published } = await publishedPost();
      await synced(published);
      harness.asc.on('GET', SINGLE_REVIEW, answer({ data: { id: 'asc-1' } }));

      await expect(synced()).resolves.toMatchObject({ repliesCleared: 1 });

      const review = await shown();
      expect(review).toMatchObject({ repliedAt: null, replyText: null });
      expect(review.reply).toMatchObject({ text: POSTED_TEXT, post: null });
      expect(replyStateOf(review)).toBe('drafted');
    });

    it('a reply replaced in App Store Connect takes over', async () => {
      const { published } = await publishedPost();
      const later = new Date(Date.now() + DAY_MS).toISOString();

      await synced({ ...published, text: 'See version 3.6.', date: later });

      const review = await shown();
      expect(review).toMatchObject({
        replyText: 'See version 3.6.',
        repliedAt: later,
      });
      expect(review.reply).toMatchObject({ text: POSTED_TEXT, post: null });
    });

    it('a withdrawn reply does not come back', async () => {
      const { published } = await publishedPost();
      await synced(published);
      await withdraw();

      await unchangedBy(() => synced(published));
      await expect(shownState()).resolves.toBe('drafted');

      await synced({ ...published, responseId: 'resp-new' });
      await expect(shownState()).resolves.toBe('replied');
    });

    it('a withdrawn and discarded reply does not come back', async () => {
      const { published } = await publishedPost();
      await synced(published);
      await withdraw();
      await owner.delete(replyPath()).expect(204);

      await unchangedBy(() => synced(published));
      await expect(shownState()).resolves.toBe('needs_reply');

      await synced({ ...published, responseId: 'resp-new' });
      await expect(shownState()).resolves.toBe('replied');
    });

    it('a post after a withdrawal forgets the withdrawn reply', async () => {
      await postReply();
      await withdraw();
      expect((await rowOf()).withdrawnResponseId).toBe('resp-posted');

      await postReply('Another answer.');

      expect((await rowOf()).withdrawnResponseId).toBeNull();
    });

    it('a post made during the read wins', async () => {
      serve({ id: 'asc-1', text: 'An older reply.' });
      changeDuringRead(() => postReply());

      await expect(sync()).resolves.toMatchObject({ replies: 0 });

      const review = await shown();
      expect(review.replyText).toBe(POSTED_TEXT);
      expect(review.reply?.post).toMatchObject({
        postedText: POSTED_TEXT,
        state: 'pending',
      });
    });

    it('a post withdrawn during the read stays withdrawn', async () => {
      const { published } = await publishedPost();
      serve({ ...published, text: 'See version 3.6.', date: '2099-01-01' });
      changeDuringRead(withdraw);

      await expect(sync()).resolves.toMatchObject({ replies: 0 });

      await expect(rowOf()).resolves.toMatchObject({
        repliedAt: null,
        replyText: null,
        reply: { postedAt: null, storeResponseId: 'resp-posted' },
      });
    });
  });

  describe('roles', () => {
    beforeEach(connect);

    it('a key without the role keeps the connection and the funnel', async () => {
      harness.asc.on('GET', ANSWERED_LIST, refusal(403, 'FORBIDDEN_ERROR')).on(
        'GET',
        REPORT_REQUESTS,
        answer({
          data: ['ONGOING', 'ONE_TIME_SNAPSHOT'].map((accessType) => ({
            type: 'analyticsReportRequests',
            id: accessType,
            attributes: { accessType, stoppedDueToInactivity: false },
          })),
        }),
      );

      await unchangedBy(sync);

      await expect(connection()).resolves.toMatchObject({
        status: 'active',
        reviewAccess: 'forbidden',
        lastError: null,
      });
      expect(
        appleCalls(/\/analyticsReportRequests\/ONGOING\/reports/).length,
      ).toBeGreaterThan(0);
    });

    it('a Customer Support key reads replies', async () => {
      harness.asc.on('GET', REPORT_REQUESTS, refusal(403, 'FORBIDDEN_ERROR'));

      await synced({});

      await expect(connection()).resolves.toMatchObject({
        status: 'active',
        reviewAccess: 'allowed',
        lastError: REPORTS_ROLE_NEEDED,
      });
      await expect(shownState()).resolves.toBe('replied');
    });

    it('an app outside the team is skipped', async () => {
      const secondId = await createApp(SECOND_STORE_APP_ID);
      const secondReviewId = await createReview(secondId, 'rss-second');
      serveApps(SECOND_STORE_APP_ID);
      harness.asc.on('GET', ANSWERED_LIST, ({ path }) =>
        path.includes(STORE_APP_ID)
          ? refusal(403, 'FORBIDDEN_ERROR')
          : answer(answeredPage([{}])),
      );

      await unchangedBy(sync);

      await expect(rowOf(secondReviewId)).resolves.toMatchObject({
        replyText: TEXT,
      });
      await expect(connection()).resolves.toMatchObject({
        reviewAccess: 'allowed',
      });
    });

    it('verify forgets whether the key may read reviews', async () => {
      await synced({});
      harness.asc.on('GET', /^\/v1\/apps\?/, answer({ data: [] }));

      await owner.post('/store-connections/APP_STORE/verify').expect(200);

      await expect(connection()).resolves.toMatchObject({
        reviewAccess: 'unknown',
      });
    });
  });

  it('only own App Store apps are read', async () => {
    await createApp('3234567890', { isCompetitor: true });
    await createApp('com.focus', { store: Store.GOOGLE_PLAY });
    await connect();

    await synced({});

    expect(appleCalls(/customerReviews/).map(({ path }) => path)).toEqual([
      expect.stringMatching(`^/v1/apps/${STORE_APP_ID}/customerReviews\\?`),
    ]);
  });

  it('audit and Action Center stay Google Play only', async () => {
    const playId = await createApp('com.focus', { store: Store.GOOGLE_PLAY });
    const reviewedAt = new Date(Date.now() - DAY_MS);
    for (const id of [appId, playId]) {
      await harness.prisma.appSnapshot.create({
        data: {
          appId: id,
          title: 'Focus',
          description: 'Focus timer',
          ratingAvg: 4.2,
          ratingCount: 900,
          raw: {},
        },
      });
      for (let index = 0; index < NEGATIVE_REVIEWS; index += 1) {
        await harness.prisma.review.create({
          data: {
            appId: id,
            reviewId: `negative-${index}`,
            userName: `user-${index}`,
            score: 1,
            text: `It closes after ${index} minutes.`,
            reviewedAt,
            replyCheckedAt: new Date(),
          },
        });
      }
    }
    const budget = await harness.app
      .get(DailyBudgetService, { strict: false })
      .estimate();
    await asWorkspace(harness.app, () =>
      harness.app
        .get(ActionsGenerator, { strict: false })
        .generateForWorkspace(budget),
    );

    const actions = await harness.prisma.actionItem.findMany({
      where: { rule: 'reviews.reply_negative' },
    });
    expect(actions.map((action) => action.appId)).toEqual([playId]);
    const checksOf = async (id: string) =>
      (
        (await owner.get(`/apps/${id}/audit`).expect(200))
          .body as AppAuditResult
      ).factors.flatMap(({ checks }) => checks.map((check) => check.id));
    await expect(checksOf(playId)).resolves.toContain('ratings-responses');
    await expect(checksOf(appId)).resolves.not.toContain('ratings-responses');
  });

  it('an app without a connection is unchanged', async () => {
    serve({});

    await unchangedBy(() =>
      asWorkspace(harness.app, () =>
        harness.app.get(StoreReportSyncService).run('APP_STORE', true),
      ),
    );

    expect(harness.asc.requests).toEqual([]);
    await expect(shownState()).resolves.toBe('needs_reply');
  });
});
