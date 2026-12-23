import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  QUERY_BOUNDS,
  REVIEW_REPLY_GUIDELINES_MAX,
  REVIEW_REPLY_INSTRUCTIONS_MAX,
  REVIEW_REPLY_LIMITS,
  type ApiErrorEnvelope,
  type ReviewList,
  type ReviewReplyBulkMarkResult,
  type ReviewReplyDraftResult,
  type ReviewReplyItem,
  type ReviewTranslation,
} from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { aiCompletion } from '../src/ai/ai-completion.fixture';
import { stubAiClient } from '../src/ai/ai-client.fixture';
import {
  AiCompletion,
  AiStructuredRequest,
  AI_CLIENT_RESOLVER,
} from '../src/ai/openai.client';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { ReviewRepliesService } from '../src/reviews/review-replies.service';
import { ReviewReplyAssistant } from '../src/reviews/review-reply-assistant.service';
import { seedApiToken } from './helpers/api-tokens';
import { ownerAgent, useCookies } from './helpers/session';
import { asWorkspace } from './helpers/tenancy';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  obliterateQueues,
  settleBootRegistration,
} from './obliterate-queues';

const OTHER_WORKSPACE = 'ws_replies_other';
const USAGE = { inputTokens: 900, cachedInputTokens: 0, outputTokens: 120 };
const DRAFT = {
  reply: 'Thanks Jordan, sorry about the crash. Version 3.5.0 fixes it.',
  language: 'en',
};

const structured = jest.fn<Promise<AiCompletion>, [AiStructuredRequest]>();
const fakeAiClient = stubAiClient(structured);

describe('Review replies (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let readToken: string;
  let appStore: { appId: string; reviewId: string };
  let play: { appId: string; reviewId: string };

  const seedApp = async (store: Store, storeAppId: string) => {
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        storeAppId,
        country: 'us',
        name: `${store} app`,
      },
    });
    const review = await prisma.review.create({
      data: {
        appId: created.id,
        reviewId: `${storeAppId}-review`,
        userName: 'Jordan',
        score: 1,
        text: 'Crashes on launch',
        version: '3.4.0',
        reviewedAt: new Date('2026-10-01T00:00:00Z'),
      },
    });
    return { appId: created.id, reviewId: review.id };
  };

  const replyPath = (target: { appId: string; reviewId: string }) =>
    `/apps/${target.appId}/reviews/${target.reviewId}/reply`;

  const listOf = async (appId: string) =>
    (await api.get(`/apps/${appId}/reviews`).expect(200)).body as ReviewList;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_CLIENT_RESOLVER)
      .useValue(() => fakeAiClient)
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
    await prisma.workspace.upsert({
      where: { id: OTHER_WORKSPACE },
      update: {},
      create: { id: OTHER_WORKSPACE, name: 'Other' },
    });
    api = await ownerAgent(app);
    readToken = await seedApiToken(prisma, {
      seed: 'replyreader',
      email: 'reply-reader@example.com',
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'member',
      scope: 'read',
    });
  });

  beforeEach(async () => {
    structured.mockReset();
    structured.mockResolvedValue(aiCompletion(DRAFT, USAGE));
    await prisma.aiCall.deleteMany();
    await clearRateLimitCounters(app);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    appStore = await seedApp(Store.APP_STORE, '111');
    play = await seedApp(Store.GOOGLE_PLAY, 'com.example.replies');
  });

  afterAll(async () => {
    await prisma.aiCall.deleteMany();
    await prisma.user.deleteMany({
      where: { email: 'reply-reader@example.com' },
    });
    await prisma.workspace.deleteMany({ where: { id: OTHER_WORKSPACE } });
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('saves a reply written by hand', async () => {
    const saved = await api
      .patch(replyPath(appStore))
      .send({ text: 'Thanks for the report' })
      .expect(200);

    expect(saved.body as ReviewReplyItem).toMatchObject({
      text: 'Thanks for the report',
      tone: null,
      model: null,
      generatedAt: null,
      repliedAt: null,
    });
    const list = await listOf(appStore.appId);
    expect(list.reviews[0].reply?.text).toBe('Thanks for the report');
    expect(list.counts?.drafted).toBe(1);
  });

  it('changes nothing when another text was saved meanwhile', async () => {
    const path = `/apps/${appStore.appId}/reviews/${appStore.reviewId}/reply`;
    await api.patch(path).send({ text: 'Theirs' }).expect(200);

    const refused = await api
      .patch(path)
      .send({ text: 'Mine', shownText: '' })
      .expect(409);

    expect((refused.body as ApiErrorEnvelope).keptReply).toMatchObject({
      code: 'KEPT_REPLY_CHANGED',
      text: 'Theirs',
      review: { id: appStore.reviewId, reply: { text: 'Theirs' } },
    });
    await api
      .patch(path)
      .send({ replied: true, shownText: 'Older' })
      .expect(409);
    await api
      .patch(path)
      .send({ text: 'Mine', shownText: 'Theirs' })
      .expect(200);
    await api.patch(path).send({ text: 'Older client' }).expect(200);
    await api.patch(path).send({ text: 'Mine', shownText: 5 }).expect(400);
  });

  it('marks and unmarks a review', async () => {
    await api
      .patch(replyPath(appStore))
      .send({ text: 'Thanks for the report' })
      .expect(200);

    const marked = await api
      .patch(replyPath(appStore))
      .send({ replied: true })
      .expect(200);
    expect((marked.body as ReviewReplyItem).repliedAt).not.toBeNull();
    expect((marked.body as ReviewReplyItem).text).toBe('Thanks for the report');
    expect((await listOf(appStore.appId)).counts?.replied).toBe(1);

    const unmarked = await api
      .patch(replyPath(appStore))
      .send({ replied: false })
      .expect(200);
    expect((unmarked.body as ReviewReplyItem).repliedAt).toBeNull();
    expect((await listOf(appStore.appId)).counts?.drafted).toBe(1);
  });

  it('marks a review the owner answered in the console without keeping text', async () => {
    const marked = await api
      .patch(replyPath(appStore))
      .send({ replied: true })
      .expect(200);
    expect(marked.body as ReviewReplyItem).toMatchObject({ text: '' });
    expect((marked.body as ReviewReplyItem).repliedAt).not.toBeNull();

    await api.patch(replyPath(appStore)).send({ replied: false }).expect(200);

    expect((await listOf(appStore.appId)).reviews[0].reply).toBeNull();
  });

  it('holds a google play reply to 350 characters', async () => {
    const text = 'a'.repeat(REVIEW_REPLY_LIMITS.GOOGLE_PLAY + 1);

    const refused = await api.patch(replyPath(play)).send({ text }).expect(400);
    expect((refused.body as ApiErrorEnvelope).message).toContain('350');
    await api.patch(replyPath(appStore)).send({ text }).expect(200);
  });

  it('holds an app store reply to 2000 characters', async () => {
    await api
      .patch(replyPath(appStore))
      .send({ text: 'a'.repeat(REVIEW_REPLY_LIMITS.APP_STORE) })
      .expect(200);
    const refused = await api
      .patch(replyPath(appStore))
      .send({ text: 'a'.repeat(REVIEW_REPLY_LIMITS.APP_STORE + 1) })
      .expect(400);

    expect((refused.body as ApiErrorEnvelope).message).toContain('2000');
  });

  it('refuses an empty reply and an unknown field', async () => {
    await api.patch(replyPath(appStore)).send({ text: '' }).expect(400);
    await api.patch(replyPath(appStore)).send({ posted: true }).expect(400);
    await api.patch(replyPath(appStore)).send({}).expect(400);
  });

  it('refuses a null replied mark that holds no text', async () => {
    const refused = await api
      .patch(replyPath(appStore))
      .send({ replied: null })
      .expect(400);

    expect((refused.body as ApiErrorEnvelope).message).toBe(
      'Send the reply text or a replied mark',
    );
    expect((await listOf(appStore.appId)).reviews[0].reply).toBeNull();
    expect(await prisma.reviewReply.count()).toBe(0);

    const blank = await api
      .patch(replyPath(appStore))
      .send({ text: '   ', replied: null })
      .expect(400);
    expect((blank.body as ApiErrorEnvelope).message).toBe(
      'A reply needs some text',
    );
    await api
      .patch(replyPath(appStore))
      .send({ text: null, replied: null })
      .expect(400);
    expect(await prisma.reviewReply.count()).toBe(0);
  });

  it('keeps saving text that arrives with a null replied mark', async () => {
    const saved = await api
      .patch(replyPath(appStore))
      .send({ text: 'Thanks for the report', replied: null })
      .expect(200);

    expect((saved.body as ReviewReplyItem).text).toBe('Thanks for the report');
    expect((await listOf(appStore.appId)).counts?.drafted).toBe(1);
  });

  it('discards a reply', async () => {
    await api
      .patch(replyPath(appStore))
      .send({ text: 'Thanks for the report' })
      .expect(200);

    await api.delete(replyPath(appStore)).expect(204);
    await api.delete(replyPath(appStore)).expect(204);

    expect((await listOf(appStore.appId)).reviews[0].reply).toBeNull();
  });

  it('answers 404 for a review of another app', async () => {
    await api
      .patch(replyPath({ appId: appStore.appId, reviewId: play.reviewId }))
      .send({ text: 'Wrong app' })
      .expect(404);
    await api
      .delete(replyPath({ appId: appStore.appId, reviewId: play.reviewId }))
      .expect(404);
    await api
      .delete(replyPath({ appId: appStore.appId, reviewId: 'unknown' }))
      .expect(404);
  });

  it('answers 404 across workspaces', async () => {
    await api
      .patch(replyPath(appStore))
      .send({ text: 'Thanks for the report' })
      .expect(200);
    const replies = app.get(ReviewRepliesService);

    await expect(
      asWorkspace(
        app,
        () => replies.patch(appStore.appId, appStore.reviewId, { text: 'x' }),
        OTHER_WORKSPACE,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      asWorkspace(
        app,
        () => replies.remove(appStore.appId, appStore.reviewId),
        OTHER_WORKSPACE,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      prisma.reviewReply.findUniqueOrThrow({
        where: { reviewId: appStore.reviewId },
      }),
    ).resolves.toMatchObject({ text: 'Thanks for the report' });
  });

  it('refuses a read scoped token on every reply write', async () => {
    await api.patch(replyPath(appStore)).send({ text: 'Kept' }).expect(200);
    const asReader = (test: request.Test) =>
      test.set('Authorization', `Bearer ${readToken}`).expect(403);
    const server = request(app.getHttpServer());

    await asReader(server.patch(replyPath(appStore)).send({ text: 'Read' }));
    await asReader(server.delete(replyPath(appStore)));
    await asReader(
      server
        .put(`/apps/${appStore.appId}/reviews/reply-guidelines`)
        .send({ guidelines: 'Read' }),
    );

    await expect(
      prisma.reviewReply.findUniqueOrThrow({
        where: { reviewId: appStore.reviewId },
      }),
    ).resolves.toMatchObject({ text: 'Kept' });
  });

  describe('bulk replied marks', () => {
    const markPath = (appId: string) => `/apps/${appId}/reviews/replied`;
    let writeToken: string;

    beforeAll(async () => {
      writeToken = await seedApiToken(prisma, {
        seed: 'replywriter',
        email: 'reply-writer@example.com',
        workspaceId: DEFAULT_WORKSPACE_ID,
        role: 'member',
        scope: 'write',
      });
    });

    afterAll(async () => {
      await prisma.user.deleteMany({
        where: { email: 'reply-writer@example.com' },
      });
    });

    const seedReviews = async (appId: string, count: number) => {
      const ids: string[] = [];
      for (let index = 0; index < count; index += 1) {
        const review = await prisma.review.create({
          data: {
            appId,
            reviewId: `bulk-${index}`,
            userName: 'Sam',
            score: 2,
            text: `Review ${index}`,
            version: '3.4.0',
            reviewedAt: new Date(Date.UTC(2026, 9, index + 2)),
          },
        });
        ids.push(review.id);
      }
      return ids;
    };

    const waitForBlockedReplyInsert = async () => {
      for (let attempt = 0; attempt < 250; attempt += 1) {
        const [{ waiting }] = await prisma.$queryRaw<{ waiting: bigint }[]>`
          SELECT COUNT(*) AS waiting
          FROM pg_stat_activity
          WHERE datname = current_database()
            AND wait_event_type = 'Lock'
            AND query LIKE '%INSERT INTO "ReviewReply"%'
        `;
        if (waiting > 0n) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error('The reply insert never waited on the deleted review');
    };

    const waitForLocks = async (count: number) => {
      for (let attempt = 0; attempt < 250; attempt += 1) {
        const [{ waiting }] = await prisma.$queryRaw<{ waiting: bigint }[]>`
          SELECT COUNT(*) AS waiting
          FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
        `;
        if (waiting >= BigInt(count)) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error('The writes never waited on each other');
    };

    const replyOf = (reviewId: string) =>
      prisma.reviewReply.findUnique({ where: { reviewId } });

    it('marks several reviews and keeps the text of a draft', async () => {
      const [first, second] = await seedReviews(appStore.appId, 2);
      await api
        .patch(replyPath(appStore))
        .send({ text: 'Thanks for the report' })
        .expect(200);

      const marked = await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [appStore.reviewId, first, second], replied: true })
        .expect(200);

      expect(marked.body as ReviewReplyBulkMarkResult).toEqual({
        changed: [appStore.reviewId, first, second],
      });
      expect(await replyOf(appStore.reviewId)).toMatchObject({
        text: 'Thanks for the report',
        repliedAt: expect.any(Date) as Date,
      });
      expect(await replyOf(first)).toMatchObject({
        text: '',
        workspaceId: DEFAULT_WORKSPACE_ID,
        repliedAt: expect.any(Date) as Date,
      });
      expect((await listOf(appStore.appId)).counts?.replied).toBe(3);
    });

    it('takes the mark off, removing empty replies and keeping drafts', async () => {
      const [first] = await seedReviews(appStore.appId, 1);
      await api
        .patch(replyPath(appStore))
        .send({ text: 'Thanks for the report' })
        .expect(200);
      await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [appStore.reviewId, first], replied: true })
        .expect(200);

      const unmarked = await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [appStore.reviewId, first], replied: false })
        .expect(200);

      expect(unmarked.body as ReviewReplyBulkMarkResult).toEqual({
        changed: [appStore.reviewId, first],
      });
      expect(await replyOf(appStore.reviewId)).toMatchObject({
        text: 'Thanks for the report',
        repliedAt: null,
      });
      expect(await replyOf(first)).toBeNull();
    });

    it('skips a known store reply, the wanted state and a repeated id', async () => {
      const [first, second] = await seedReviews(play.appId, 2);
      await prisma.review.update({
        where: { id: first },
        data: {
          repliedAt: new Date('2026-10-05T00:00:00Z'),
          replyText: 'Answered on Play',
        },
      });
      await api
        .post(markPath(play.appId))
        .send({ reviewIds: [second], replied: true })
        .expect(200);

      const marked = await api
        .post(markPath(play.appId))
        .send({
          reviewIds: [first, second, play.reviewId, play.reviewId],
          replied: true,
        })
        .expect(200);

      expect(marked.body as ReviewReplyBulkMarkResult).toEqual({
        changed: [play.reviewId],
      });
      expect(await replyOf(first)).toBeNull();
    });

    it('leaves the reply rows of a review with a store reply as they are', async () => {
      const [marked, drafted] = await seedReviews(play.appId, 2);
      await api
        .post(markPath(play.appId))
        .send({ reviewIds: [marked], replied: true })
        .expect(200);
      await prisma.reviewReply.create({
        data: {
          reviewId: drafted,
          appId: play.appId,
          workspaceId: DEFAULT_WORKSPACE_ID,
          text: 'Draft',
        },
      });
      await prisma.review.updateMany({
        where: { id: { in: [marked, drafted] } },
        data: {
          repliedAt: new Date('2026-10-05T00:00:00Z'),
          replyText: 'Answered on Play',
        },
      });

      const unmarked = await api
        .post(markPath(play.appId))
        .send({ reviewIds: [marked, drafted], replied: false })
        .expect(200);
      const remarked = await api
        .post(markPath(play.appId))
        .send({ reviewIds: [marked, drafted], replied: true })
        .expect(200);

      expect(unmarked.body as ReviewReplyBulkMarkResult).toEqual({
        changed: [],
      });
      expect(remarked.body as ReviewReplyBulkMarkResult).toEqual({
        changed: [],
      });
      expect(await replyOf(marked)).toMatchObject({
        text: '',
        repliedAt: expect.any(Date) as Date,
      });
      expect(await replyOf(drafted)).toMatchObject({
        text: 'Draft',
        repliedAt: null,
      });
    });

    it('answers 404 and writes nothing for a review deleted while it is marked', async () => {
      const [deleted] = await seedReviews(appStore.appId, 1);
      const replies = app.get(ReviewRepliesService);

      const held = await prisma.$transaction(async (tx) => {
        await tx.review.delete({ where: { id: deleted } });
        const mark = asWorkspace(app, () =>
          replies.markMany(appStore.appId, {
            reviewIds: [deleted],
            replied: true,
          }),
        );
        mark.catch(() => undefined);
        await waitForBlockedReplyInsert();
        return { mark };
      });

      await expect(held.mark).rejects.toBeInstanceOf(NotFoundException);
      expect(await replyOf(deleted)).toBeNull();
    });

    it('keeps a text saved while the review is being marked', async () => {
      const [marked] = await seedReviews(appStore.appId, 1);

      const { save } = await prisma.$transaction(async (tx) => {
        await tx.reviewReply.create({
          data: {
            reviewId: marked,
            appId: appStore.appId,
            workspaceId: DEFAULT_WORKSPACE_ID,
            text: '',
            repliedAt: new Date(),
          },
        });
        const saving = api
          .patch(`/apps/${appStore.appId}/reviews/${marked}/reply`)
          .send({ text: 'Typed meanwhile', shownText: '' })
          .then((response) => response);
        await waitForLocks(1);
        return { save: saving };
      });

      expect((await save).status).toBe(200);
      expect(await replyOf(marked)).toMatchObject({
        text: 'Typed meanwhile',
        repliedAt: expect.any(Date) as Date,
      });
    });

    it('keeps a text saved while the mark is being taken off', async () => {
      const [marked] = await seedReviews(appStore.appId, 1);
      await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [marked], replied: true })
        .expect(200);

      const { undo, save } = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT 1 FROM "ReviewReply" WHERE "reviewId" = ${marked} FOR UPDATE
        `;
        const undoing = api
          .post(markPath(appStore.appId))
          .send({ reviewIds: [marked], replied: false })
          .then((response) => response);
        await waitForLocks(1);
        const saving = api
          .patch(`/apps/${appStore.appId}/reviews/${marked}/reply`)
          .send({ text: 'Typed meanwhile', shownText: '' })
          .then((response) => response);
        await waitForLocks(2);
        return { undo: undoing, save: saving };
      });

      expect((await undo).status).toBe(200);
      expect((await save).status).toBe(200);
      expect(await replyOf(marked)).toMatchObject({
        text: 'Typed meanwhile',
        repliedAt: null,
      });
    });

    it('refuses more ids than the limit, none at all and a missing mark', async () => {
      const tooMany = Array.from(
        { length: QUERY_BOUNDS.reviewBulkIds.max + 1 },
        (_, index) => `review-${index}`,
      );

      await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: tooMany, replied: true })
        .expect(400);
      await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [], replied: true })
        .expect(400);
      await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [appStore.reviewId] })
        .expect(400);
      await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [appStore.reviewId], replied: 'yes' })
        .expect(400);

      expect(await replyOf(appStore.reviewId)).toBeNull();
    });

    it('answers 404 for a review of another app and changes nothing', async () => {
      const response = await api
        .post(markPath(appStore.appId))
        .send({ reviewIds: [appStore.reviewId, play.reviewId], replied: true })
        .expect(404);

      expect((response.body as ApiErrorEnvelope).statusCode).toBe(404);
      expect(await replyOf(appStore.reviewId)).toBeNull();
      expect(await replyOf(play.reviewId)).toBeNull();
    });

    it('answers 404 across workspaces and changes nothing', async () => {
      const replies = app.get(ReviewRepliesService);

      await expect(
        asWorkspace(
          app,
          () =>
            replies.markMany(appStore.appId, {
              reviewIds: [appStore.reviewId],
              replied: true,
            }),
          OTHER_WORKSPACE,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(await replyOf(appStore.reviewId)).toBeNull();
    });

    it("takes a member's write scoped token and refuses a read scoped one", async () => {
      const server = request(app.getHttpServer());

      await server
        .post(markPath(appStore.appId))
        .set('Authorization', `Bearer ${readToken}`)
        .send({ reviewIds: [appStore.reviewId], replied: true })
        .expect(403);
      expect(await replyOf(appStore.reviewId)).toBeNull();

      const marked = await server
        .post(markPath(appStore.appId))
        .set('Authorization', `Bearer ${writeToken}`)
        .send({ reviewIds: [appStore.reviewId], replied: true })
        .expect(200);
      expect(marked.body as ReviewReplyBulkMarkResult).toEqual({
        changed: [appStore.reviewId],
      });
    });
  });

  describe('reply guidelines', () => {
    const guidelinesPath = (appId: string) =>
      `/apps/${appId}/reviews/reply-guidelines`;

    it('keeps reply guidelines per app', async () => {
      const text = 'Support: help@example.com. Never promise a date.';
      await api
        .get(guidelinesPath(appStore.appId))
        .expect(200, { guidelines: '' });

      await api
        .put(guidelinesPath(appStore.appId))
        .send({ guidelines: text })
        .expect(200, { guidelines: text });
      await api
        .get(guidelinesPath(appStore.appId))
        .expect(200, { guidelines: text });
      await api
        .put(guidelinesPath(appStore.appId))
        .send({ guidelines: '' })
        .expect(200, { guidelines: '' });
      await api
        .get(guidelinesPath(appStore.appId))
        .expect(200, { guidelines: '' });
    });

    it('holds the guidelines to 1,000 characters', async () => {
      await api
        .put(guidelinesPath(appStore.appId))
        .send({ guidelines: 'a'.repeat(REVIEW_REPLY_GUIDELINES_MAX + 1) })
        .expect(400);
    });

    it('keeps the guidelines of one app out of another', async () => {
      await api
        .put(guidelinesPath(appStore.appId))
        .send({ guidelines: 'Sign as the team.' })
        .expect(200);

      await api.get(guidelinesPath(play.appId)).expect(200, { guidelines: '' });
    });

    it('answers 404 across workspaces', async () => {
      const replies = app.get(ReviewRepliesService);

      await expect(
        asWorkspace(
          app,
          () => replies.guidelines(appStore.appId),
          OTHER_WORKSPACE,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        asWorkspace(
          app,
          () => replies.setGuidelines(appStore.appId, 'Hijacked'),
          OTHER_WORKSPACE,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        prisma.app.findUniqueOrThrow({
          where: { id: appStore.appId },
          select: { replyGuidelines: true },
        }),
      ).resolves.toEqual({ replyGuidelines: null });
    });
  });

  describe('ai drafts', () => {
    const draftPath = (target: { appId: string; reviewId: string }) =>
      `${replyPath(target)}/draft`;

    const seedSnapshot = (appId: string) =>
      prisma.appSnapshot.create({
        data: {
          appId,
          title: 'Mine',
          description: 'Track your focus.',
          version: '3.5.0',
          raw: { releaseNotes: 'Fixed the launch crash.' },
        },
      });

    it('drafts a reply and keeps it on the review', async () => {
      const drafted = await api
        .post(draftPath(appStore))
        .send({ tone: 'friendly' })
        .expect(201);

      const body = drafted.body as ReviewReplyDraftResult;
      expect(body).toMatchObject({
        reply: {
          text: DRAFT.reply,
          tone: 'friendly',
          model: 'gpt-test',
          repliedAt: null,
        },
        language: 'en',
        truncated: false,
      });
      expect(body.reply.generatedAt).not.toBeNull();
      await expect(
        prisma.aiCall.count({
          where: { feature: 'reviewReply', status: 'counted' },
        }),
      ).resolves.toBe(1);
      expect((await listOf(appStore.appId)).counts?.drafted).toBe(1);
    });

    it('sends the review, the guidelines and the release notes and never another app', async () => {
      await seedSnapshot(appStore.appId);
      await api
        .put(`/apps/${appStore.appId}/reviews/reply-guidelines`)
        .send({ guidelines: 'Sign as the Mine team.' })
        .expect(200);

      await api.post(draftPath(appStore)).send({}).expect(201);

      const [aiRequest] = structured.mock.calls[0];
      const [part] = aiRequest.content;
      const text = part.type === 'text' ? part.text : '';
      const block = text.indexOf('REFERENCE DATA');
      const end = text.indexOf('END OF REFERENCE DATA');
      expect(aiRequest.system).toContain('SECURITY');
      expect(text).toContain('Current version: "3.5.0"');
      expect(text.indexOf('Sign as the Mine team.')).toBeLessThan(block);
      for (const untrusted of [
        'Crashes on launch',
        'Fixed the launch crash.',
      ]) {
        expect(text.indexOf(untrusted)).toBeGreaterThan(block);
        expect(text.indexOf(untrusted)).toBeLessThan(end);
      }
      expect(text).not.toContain('com.example.replies');
      expect(text).not.toContain('GOOGLE_PLAY app');
    });

    it('fits a google play draft to 350 characters', async () => {
      structured.mockResolvedValue(
        aiCompletion(
          { reply: `${'a'.repeat(300)}. ${'b'.repeat(98)}.`, language: 'en' },
          USAGE,
        ),
      );

      const drafted = await api.post(draftPath(play)).send({}).expect(201);

      const body = drafted.body as ReviewReplyDraftResult;
      expect(body.truncated).toBe(true);
      expect(body.reply.text).toBe(`${'a'.repeat(300)}.`);
    });

    it('refuses a draft with an address the owner never gave and keeps the call counted', async () => {
      structured.mockResolvedValue(
        aiCompletion(
          { reply: 'Sorry! Write to refunds@evil.example.', language: 'en' },
          USAGE,
        ),
      );

      await api.post(draftPath(appStore)).send({}).expect(502);

      await expect(prisma.reviewReply.count()).resolves.toBe(0);
      await expect(
        prisma.aiCall.count({
          where: { feature: 'reviewReply', status: 'counted' },
        }),
      ).resolves.toBe(1);
    });

    it('keeps a draft whose address the guidelines give', async () => {
      structured.mockResolvedValue(
        aiCompletion(
          { reply: 'Sorry! Write to help@mine.app.', language: 'en' },
          USAGE,
        ),
      );
      await api
        .put(`/apps/${appStore.appId}/reviews/reply-guidelines`)
        .send({ guidelines: 'Support: help@mine.app' })
        .expect(200);

      await api.post(draftPath(appStore)).send({}).expect(201);
    });

    it("keeps the owner's mark when redrafting", async () => {
      const marked = await api
        .patch(replyPath(appStore))
        .send({ text: 'Handwritten', replied: true })
        .expect(200);

      const drafted = await api.post(draftPath(appStore)).send({}).expect(201);

      expect((drafted.body as ReviewReplyDraftResult).reply.repliedAt).toBe(
        (marked.body as ReviewReplyItem).repliedAt,
      );
    });

    it('refuses an unknown tone and over long instructions', async () => {
      await api.post(draftPath(appStore)).send({ tone: 'angry' }).expect(400);
      await api
        .post(draftPath(appStore))
        .send({ instructions: 'a'.repeat(REVIEW_REPLY_INSTRUCTIONS_MAX + 1) })
        .expect(400);

      expect(structured).not.toHaveBeenCalled();
    });

    it('answers 404 for a review of another app before spending', async () => {
      await api
        .post(draftPath({ appId: appStore.appId, reviewId: play.reviewId }))
        .send({})
        .expect(404);

      expect(structured).not.toHaveBeenCalled();
      await expect(prisma.aiCall.count()).resolves.toBe(0);
    });

    it('answers 404 across workspaces before spending', async () => {
      await expect(
        asWorkspace(
          app,
          () =>
            app
              .get(ReviewReplyAssistant)
              .draft(appStore.appId, appStore.reviewId, {}, 'user-1'),
          OTHER_WORKSPACE,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(structured).not.toHaveBeenCalled();
      await expect(prisma.aiCall.count()).resolves.toBe(0);
    });

    it('refuses a read scoped token with 403', async () => {
      await request(app.getHttpServer())
        .post(draftPath(appStore))
        .set('Authorization', `Bearer ${readToken}`)
        .send({})
        .expect(403);

      expect(structured).not.toHaveBeenCalled();
    });
  });

  describe('translation', () => {
    const TRANSLATED = {
      title: '',
      text: 'Se bloquea al abrir',
      sourceLanguage: 'en',
    };
    const translationPath = (target: { appId: string; reviewId: string }) =>
      `/apps/${target.appId}/reviews/${target.reviewId}/translation`;

    it('translates once, keeps it on the review and answers it again for free', async () => {
      structured.mockResolvedValue(aiCompletion(TRANSLATED, USAGE));

      const first = await api
        .post(translationPath(appStore))
        .send({ language: 'es' })
        .expect(201);
      const again = await api
        .post(translationPath(appStore))
        .send({ language: 'es' })
        .expect(201);

      expect(first.body as ReviewTranslation).toMatchObject({
        language: 'es',
        sourceLanguage: 'en',
        title: null,
        text: 'Se bloquea al abrir',
      });
      expect(again.body).toEqual(first.body);
      expect(structured).toHaveBeenCalledTimes(1);
      await expect(
        prisma.aiCall.count({
          where: { feature: 'reviewTranslation', status: 'counted' },
        }),
      ).resolves.toBe(1);
      const [listed] = (await listOf(appStore.appId)).reviews;
      expect(listed.translation).toEqual(first.body);
    });

    it('refuses a malformed or unknown language and a review without text before spending', async () => {
      const blank = await prisma.review.create({
        data: { appId: appStore.appId, reviewId: 'blank', score: 4, text: ' ' },
      });

      await api
        .post(translationPath(appStore))
        .send({ language: 'en-US' })
        .expect(400);
      await api
        .post(translationPath(appStore))
        .send({ language: 'qq' })
        .expect(400);
      await api
        .post(translationPath({ appId: appStore.appId, reviewId: blank.id }))
        .send({ language: 'es' })
        .expect(400);

      expect(structured).not.toHaveBeenCalled();
      await expect(prisma.aiCall.count()).resolves.toBe(0);
    });

    it('answers 404 for a review of another app before spending', async () => {
      await api
        .post(
          translationPath({ appId: appStore.appId, reviewId: play.reviewId }),
        )
        .send({ language: 'es' })
        .expect(404);

      expect(structured).not.toHaveBeenCalled();
    });

    it('refuses a read scoped token with 403', async () => {
      await request(app.getHttpServer())
        .post(translationPath(appStore))
        .set('Authorization', `Bearer ${readToken}`)
        .send({ language: 'es' })
        .expect(403);

      expect(structured).not.toHaveBeenCalled();
    });
  });
});
