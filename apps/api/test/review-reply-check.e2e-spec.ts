import './helpers/enable-store-connect';
import { Store } from '@prisma/client';
import type { ApiErrorEnvelope } from '@asobeast/shared';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { APP_OUTSIDE_TEAM } from '../src/reviews/review-reply-post-errors';
import { StoreConnectionService } from '../src/store-connect/store-connection.service';
import { CHANGED_MEANWHILE } from '../src/reviews/review-reply-poster.service';
import { ownerAgent } from './helpers/session';
import {
  answer,
  CONNECTION_REQUEST,
  gcsAnswer,
  pauseStoreReports,
  PLAY_CONNECTION_REQUEST,
  refusal,
  startStoreConnectApp,
  type StoreConnectHarness,
} from './helpers/store-connect-harness';
import { clearRateLimitCounters, obliterateQueues } from './obliterate-queues';

const DRAFT = 'Thanks for telling us, version 3.5 fixes the crash.';
const THEIRS = 'A teammate answered this in the store.';
const SEEN = new Date('2026-10-01T08:00:00.000Z');
const LIVE = '2026-10-21T08:00:00.000Z';
const ASC_REVIEW_ID = '00000028-b08c-0014-729e-fbd500000001';
const RESPONSE_LINK = { type: 'customerReviewResponses', id: 'response-9' };
const CANDIDATE = {
  type: 'customerReviews',
  id: ASC_REVIEW_ID,
  attributes: {
    rating: 1,
    title: 'Crashes on launch',
    body: 'Every time I open it the app closes.',
    reviewerNickname: 'sleepless',
    createdDate: '2026-09-05T08:12:00-07:00',
    territory: 'USA',
  },
};
const ANSWERED_CANDIDATE = {
  ...CANDIDATE,
  relationships: { response: { data: RESPONSE_LINK } },
};
const SINGLE_APPLE_READ = /customerReviews\/[^/?]+\?include=response/;
const GOOGLE_REVIEW = /androidpublisher/;

interface Target {
  store: Store;
  appId: string;
  reviewId: string;
}

describe('Checking the store before a reply is posted (e2e)', () => {
  let harness: StoreConnectHarness;
  let owner: Awaited<ReturnType<typeof ownerAgent>>;
  let appStore: Target;
  let play: Target;

  const replyPath = ({ appId, reviewId }: Target) =>
    `/apps/${appId}/reviews/${reviewId}/reply`;

  const post = (target: Target, body: object = { onlyIfUnchanged: true }) =>
    owner.post(`${replyPath(target)}/post`).send(body);

  const refused = async (target: Target, status = 409) =>
    (await post(target).expect(status)).body as ApiErrorEnvelope;

  const rewrite = (target: Target, text: string) =>
    owner.patch(replyPath(target)).send({ text }).expect(200);

  const rowOf = ({ reviewId }: Target) =>
    harness.prisma.review.findUniqueOrThrow({
      where: { id: reviewId },
      include: { reply: true },
    });

  const seedReview = async (
    store: Store,
    storeAppId: string,
    storeReviewId: string,
  ): Promise<Target> => {
    const app = await harness.prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        storeAppId,
        country: 'us',
        name: `${store} app`,
      },
    });
    const review = await harness.prisma.review.create({
      data: {
        appId: app.id,
        reviewId: storeReviewId,
        userName: 'sleepless',
        score: 1,
        title: 'Crashes on launch',
        text: 'Every time I open it the app closes.',
        reviewedAt: new Date('2026-09-05T15:12:00Z'),
      },
    });
    await harness.prisma.reviewReply.create({
      data: {
        reviewId: review.id,
        appId: app.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        text: DRAFT,
      },
    });
    return { store, appId: app.id, reviewId: review.id };
  };

  const storedReply = ({ reviewId }: Target, replyText: string) =>
    harness.prisma.review.update({
      where: { id: reviewId },
      data: {
        repliedAt: SEEN,
        firstRepliedAt: SEEN,
        scoreAtReply: 1,
        replyText,
      },
    });

  const appleHolds = (text: string | null) =>
    harness.asc.on(
      'GET',
      SINGLE_APPLE_READ,
      answer(
        text === null
          ? { data: CANDIDATE }
          : {
              data: ANSWERED_CANDIDATE,
              included: [
                {
                  ...RESPONSE_LINK,
                  attributes: {
                    responseBody: text,
                    lastModifiedDate: LIVE,
                    state: 'PUBLISHED',
                  },
                },
              ],
            },
      ),
    );

  const googleHolds = (text: string | null, at = LIVE) =>
    harness.gcs.on(
      'GET',
      GOOGLE_REVIEW,
      gcsAnswer({
        comments: [
          { userComment: { text: 'Every time', starRating: 1 } },
          ...(text === null
            ? []
            : [
                {
                  developerComment: {
                    text,
                    lastModified: {
                      seconds: String(Date.parse(at) / 1_000),
                      nanos: 5,
                    },
                  },
                },
              ]),
        ],
      }),
    );

  const googleRefuses = (status: number) =>
    harness.gcs.on(
      'GET',
      GOOGLE_REVIEW,
      gcsAnswer({ error: { message: 'No.' } }, status),
    );

  const storeHolds = ({ store }: Target, text: string | null) =>
    store === Store.APP_STORE ? appleHolds(text) : googleHolds(text);

  const duringRead = ({ store }: Target, change: () => Promise<unknown>) => {
    const connections = harness.app.get(StoreConnectionService);
    const opener =
      store === Store.APP_STORE ? 'openAppStoreReviews' : 'openPlayPublisher';
    const open = connections[opener].bind(connections);
    jest.spyOn(connections, opener).mockImplementationOnce(async () => {
      await change();
      return open();
    });
  };

  const sentReplies = ({ store }: Target) =>
    store === Store.APP_STORE
      ? harness.asc.requests.filter(({ method }) => method === 'POST')
      : harness.gcs.requests.filter(({ url }) => url.endsWith(':reply'));

  const singleReads = ({ store }: Target) =>
    store === Store.APP_STORE
      ? harness.asc.requests.filter(({ path }) => SINGLE_APPLE_READ.test(path))
      : harness.gcs.requests.filter(
          ({ method, url }) => method === 'GET' && GOOGLE_REVIEW.test(url),
        );

  beforeAll(async () => {
    harness = await startStoreConnectApp();
    owner = await ownerAgent(harness.app);
  }, 60_000);

  beforeEach(async () => {
    await harness.prisma.storeConnection.deleteMany({});
    await harness.prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    await obliterateQueues(harness.app);
    await pauseStoreReports(harness.app);
    await clearRateLimitCounters(harness.app);
    appStore = await seedReview(Store.APP_STORE, '1234567890', 'rss-1');
    play = await seedReview(Store.GOOGLE_PLAY, 'com.focus', 'gp-1');
    await owner
      .put('/store-connections/APP_STORE')
      .send(CONNECTION_REQUEST)
      .expect(200);
    await owner
      .put('/store-connections/GOOGLE_PLAY')
      .send(PLAY_CONNECTION_REQUEST)
      .expect(200);
    harness.asc.reset();
    harness.gcs.reset();
    harness.asc
      .on('GET', /customerReviews/, answer({ data: [CANDIDATE], links: {} }))
      .on(
        'POST',
        /customerReviewResponses/,
        answer(
          {
            data: {
              type: 'customerReviewResponses',
              id: 'response-1',
              attributes: { state: 'PENDING_PUBLISH' },
            },
          },
          201,
        ),
      );
    harness.gcs.on('POST', /:reply$/, (request) =>
      gcsAnswer({
        result: {
          replyText: (request.json as { replyText: string }).replyText,
          lastEdited: { seconds: '1792584000' },
        },
      }),
    );
  });

  afterAll(async () => {
    await harness.prisma.storeConnection.deleteMany({});
    await obliterateQueues(harness.app);
    await harness.app.close();
    await harness.prisma.$disconnect();
  });

  describe.each(['APP_STORE', 'GOOGLE_PLAY'] as const)('%s', (store) => {
    const target = () => (store === 'APP_STORE' ? appStore : play);

    it('stores a reply it did not know, posts nothing and replaces it on a second press', async () => {
      storeHolds(target(), THEIRS);

      const { storeReply } = await refused(target());

      expect(storeReply).toMatchObject({
        code: 'STORE_REPLY_CHANGED',
        text: THEIRS,
        review: {
          id: target().reviewId,
          replyText: THEIRS,
          repliedAt: LIVE,
        },
      });
      expect(sentReplies(target())).toHaveLength(0);
      expect(await rowOf(target())).toMatchObject({
        replyText: THEIRS,
        repliedAt: new Date(LIVE),
        replyCheckedAt: expect.any(Date) as Date,
        firstRepliedAt: new Date(LIVE),
        scoreAtReply: 1,
        reply: { text: DRAFT, postedAt: null },
      });

      await post(target()).expect(200);
      expect(sentReplies(target())).toHaveLength(1);
      expect(await rowOf(target())).toMatchObject({ replyText: DRAFT });
    });

    it('leaves the first reply facts unknown when the stars changed during the read', async () => {
      storeHolds(target(), THEIRS);
      duringRead(target(), () =>
        harness.prisma.review.update({
          where: { id: target().reviewId },
          data: { score: 5 },
        }),
      );

      await refused(target());

      expect(await rowOf(target())).toMatchObject({
        score: 5,
        replyText: THEIRS,
        repliedAt: new Date(LIVE),
        firstRepliedAt: null,
        scoreAtReply: null,
      });
    });

    it('does not call a reply removed when the draft was discarded during the read', async () => {
      storeHolds(target(), THEIRS);
      duringRead(target(), () => owner.delete(replyPath(target())).expect(204));

      const { storeReply, message } = await refused(target());

      expect(storeReply).toBeUndefined();
      expect(message).toBe(CHANGED_MEANWHILE);
      expect(sentReplies(target())).toHaveLength(0);
      expect(await rowOf(target())).toMatchObject({
        replyText: null,
        reply: null,
      });

      await rewrite(target(), DRAFT);
      expect((await refused(target())).storeReply).toMatchObject({
        text: THEIRS,
      });
    });

    it('keeps the first reply facts when the known reply was replaced', async () => {
      await storedReply(target(), 'An older reply');
      storeHolds(target(), THEIRS);

      await refused(target());

      expect(await rowOf(target())).toMatchObject({
        replyText: THEIRS,
        firstRepliedAt: SEEN,
      });
    });

    it('posts when the store holds the reply it knows', async () => {
      await storedReply(target(), THEIRS);
      storeHolds(target(), ` ${THEIRS.replace(' ', '\n\n')} `);

      await post(target()).expect(200);

      expect(sentReplies(target())).toHaveLength(1);
    });

    it('posts when the store already holds the text being sent', async () => {
      storeHolds(target(), DRAFT);

      await post(target()).expect(200);
    });

    it('answers 409 with no text when the known reply was removed', async () => {
      await storedReply(target(), THEIRS);
      storeHolds(target(), null);

      const { storeReply } = await refused(target());

      expect(storeReply).toMatchObject({
        code: 'STORE_REPLY_CHANGED',
        text: null,
      });
      expect(sentReplies(target())).toHaveLength(0);
      expect(await rowOf(target())).toMatchObject({
        repliedAt: null,
        replyText: null,
        firstRepliedAt: null,
        reply: { text: DRAFT },
      });
      await post(target()).expect(200);
    });

    it('posts nothing when the saved text is not the one the person read', async () => {
      await rewrite(target(), 'A half written note');

      const { keptReply } = (
        await post(target(), { shownText: DRAFT }).expect(409)
      ).body as ApiErrorEnvelope;

      expect(keptReply).toMatchObject({
        code: 'KEPT_REPLY_CHANGED',
        text: 'A half written note',
        review: {
          id: target().reviewId,
          reply: { text: 'A half written note' },
        },
      });
      expect(sentReplies(target())).toHaveLength(0);
      await post(target(), { shownText: 'A half written note' }).expect(200);
    });

    it('says when the saved reply was discarded meanwhile', async () => {
      await owner.delete(replyPath(target())).expect(204);

      const { keptReply } = (
        await post(target(), { shownText: DRAFT }).expect(409)
      ).body as ApiErrorEnvelope;

      expect(keptReply).toMatchObject({ text: null });
      expect(sentReplies(target())).toHaveLength(0);
    });

    it('posts nothing over a stored reply the page did not show', async () => {
      await storedReply(target(), THEIRS);
      storeHolds(target(), THEIRS);

      const { storeReply } = (
        await post(target(), {
          onlyIfUnchanged: true,
          shownText: DRAFT,
          shownStoreReply: null,
        }).expect(409)
      ).body as ApiErrorEnvelope;

      expect(storeReply).toMatchObject({
        code: 'STORE_REPLY_CHANGED',
        text: THEIRS,
      });
      expect(sentReplies(target())).toHaveLength(0);
      await post(target(), {
        onlyIfUnchanged: true,
        shownText: DRAFT,
        shownStoreReply: THEIRS,
      }).expect(200);
      expect(sentReplies(target())).toHaveLength(1);
    });

    it('takes a shown text of null as none', async () => {
      await post(target(), { shownText: null }).expect(200);
      expect(sentReplies(target())).toHaveLength(1);
    });

    it('refuses shown values that are no text', async () => {
      await post(target(), { shownText: 5 }).expect(400);
      await post(target(), { shownStoreReply: 5 }).expect(400);
      expect(sentReplies(target())).toHaveLength(0);
    });

    it('does not read the store without the flag', async () => {
      storeHolds(target(), THEIRS);

      await owner.post(`${replyPath(target())}/post`).expect(200);
      await post(target(), { onlyIfUnchanged: false }).expect(200);

      expect(singleReads(target())).toHaveLength(0);
      expect(sentReplies(target())).toHaveLength(2);
    });

    it('refuses a flag that is not a boolean', async () => {
      await post(target(), { onlyIfUnchanged: 'yes' }).expect(400);

      expect(sentReplies(target())).toHaveLength(0);
    });
  });

  it('updates its own App Store reply while it is pending and not served', async () => {
    appleHolds(null);

    await post(appStore).expect(200);
    await rewrite(appStore, 'A better answer.');
    await post(appStore).expect(200);

    expect(sentReplies(appStore)).toHaveLength(2);
  });

  it('finds the review once more when the kept App Store id is gone', async () => {
    await harness.prisma.review.update({
      where: { id: appStore.reviewId },
      data: { storeReviewId: 'gone' },
    });
    appleHolds(THEIRS);
    harness.asc.on('GET', /customerReviews\/gone/, refusal(404, 'NOT_FOUND'));

    const { storeReply } = await refused(appStore);

    expect(storeReply?.text).toBe(THEIRS);
    expect(await rowOf(appStore)).toMatchObject({
      storeReviewId: ASC_REVIEW_ID,
      replyText: THEIRS,
    });
    expect(singleReads(appStore)).toHaveLength(2);
  });

  it('posts nothing when Apple links a response it does not include', async () => {
    harness.asc.on(
      'GET',
      SINGLE_APPLE_READ,
      answer({ data: ANSWERED_CANDIDATE }),
    );

    await post(appStore).expect(502);

    expect(sentReplies(appStore)).toHaveLength(0);
  });

  it("names the app's team when the read is refused", async () => {
    harness.asc.on('GET', SINGLE_APPLE_READ, refusal(403, 'FORBIDDEN_ERROR'));

    const { message } = await refused(appStore, 403);

    expect(message).toBe(APP_OUTSIDE_TEAM);
    expect(sentReplies(appStore)).toHaveLength(0);
  });

  it.each([400, 404])(
    'posts when Google cannot show the review (%s)',
    async (status) => {
      googleRefuses(status);

      await post(play).expect(200);

      expect(sentReplies(play)).toHaveLength(1);
    },
  );

  it.each([
    [403, 403],
    [429, 429],
    [500, 502],
  ])(
    'posts nothing when the Google read answers %s',
    async (status, expected) => {
      googleRefuses(status);

      const { storeReply } = await refused(play, expected);

      expect(storeReply).toBeUndefined();
      expect(sentReplies(play)).toHaveLength(0);
    },
  );

  it('knows its own reply after the public page put an older one back', async () => {
    googleHolds(null);
    await post(play).expect(200);
    await storedReply(play, 'The reply before ours');
    googleHolds(DRAFT, '2026-10-30T08:00:00.000Z');
    await rewrite(play, 'A better answer.');

    await post(play).expect(200);

    expect(sentReplies(play)).toHaveLength(2);
  });

  it('knows its own reply when Google changed its text', async () => {
    googleHolds(null);
    await post(play).expect(200);
    const { repliedAt } = await rowOf(play);
    googleHolds('Thanks, stripped of its markup', repliedAt?.toISOString());
    await rewrite(play, 'A better answer.');

    await post(play).expect(200);
  });

  it('keeps the mark of the owner through a 409', async () => {
    await owner.patch(replyPath(play)).send({ replied: true }).expect(200);
    const marked = (await rowOf(play)).reply?.repliedAt;
    googleHolds(THEIRS);

    await refused(play);

    expect(marked).toBeInstanceOf(Date);
    expect((await rowOf(play)).reply?.repliedAt).toEqual(marked);
  });
});
