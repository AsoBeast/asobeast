import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  ReviewPostState,
  ReviewReplyPostRequest,
  ReviewReplyPostResult,
  Store,
} from '@asobeast/shared';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import {
  AscError,
  AscForbiddenError,
  AscUnreachableError,
} from '../store-connect/asc-errors';
import type { AscReviewsApi } from '../store-connect/asc-reviews-api';
import { GcsUnreachableError } from '../store-connect/play/gcs-transport';
import {
  CONNECTION_REJECTED,
  type OpenedConnection,
  StoreConnectionService,
} from '../store-connect/store-connection.service';
import {
  sameReplyText,
  type StoreReplyChanges,
} from './app-store-reply-changes';
import {
  AscReviewLocator,
  type LocatableApp,
} from './asc-review-locator.service';
import { KeptReplyChangedError } from './kept-reply-changed.error';
import { REPLY_WITHDRAWN, REVIEW_UNANSWERED } from './reply-resets';
import { assertWithinReplyLimit } from './review-replies.service';
import {
  APP_OUTSIDE_TEAM,
  CONNECT_FIRST,
  postRefusalOf,
  STORE_CONSOLE_NAMES,
} from './review-reply-post-errors';
import { ReviewsService } from './reviews.service';
import { StoreReplyChangedError } from './store-reply-changed.error';
import { appStoreReplyFound, playReplyFound } from './store-reply-found';
import { writeReadReply } from './store-reply-write';

export const NO_KEPT_REPLY = 'Save a reply before posting it.';
export const CHANGED_MEANWHILE =
  'This review changed while the store was read, so nothing was posted. Reload the page, then post again.';
export const NOTHING_POSTED = 'This reply has not been posted to the store.';
export const OWN_APPS_ONLY = 'Replies are posted for your own apps only.';
export const PLAY_NO_WITHDRAW =
  'Google Play offers no way to remove a reply through its API. Edit or remove it in Play Console.';

export const POST_STARTS_WITHIN_MS = 8_000;

const POST_REVIEW = {
  id: true,
  reviewId: true,
  storeReviewId: true,
  userName: true,
  score: true,
  title: true,
  text: true,
  reviewedAt: true,
  repliedAt: true,
  replyText: true,
  withdrawnResponseId: true,
  reply: {
    select: {
      text: true,
      storeResponseId: true,
      postedAt: true,
      postedText: true,
      postState: true,
    },
  },
} satisfies Prisma.ReviewSelect;

interface PostTarget {
  app: LocatableApp & { store: Store };
  review: Prisma.ReviewGetPayload<{ select: typeof POST_REVIEW }>;
}

interface Posting {
  text: string;
  onlyIfUnchanged: boolean;
  startedAt: number;
}

interface Found {
  found: StoreReplyChanges;
}

interface Posted {
  postedAt: Date;
  state: ReviewPostState;
  storeResponseId: string | null;
}

const MISSING = 404;

const isMissing = (error: unknown): boolean =>
  error instanceof AscError && error.status === MISSING;

const isUnanswered = (error: unknown): boolean =>
  error instanceof AscUnreachableError || error instanceof GcsUnreachableError;

const answeredTooSlowly = (store: Store): string =>
  `${STORE_CONSOLE_NAMES[store]} answered too slowly, so nothing was posted. Try again.`;

const outcomeUnknown = (store: Store): string =>
  `${STORE_CONSOLE_NAMES[store]} did not answer, so the reply may be posted already. Reload the page before you post again.`;

@Injectable()
export class ReviewReplyPoster {
  private readonly logger = new Logger(ReviewReplyPoster.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspace: WorkspaceContext,
    private readonly connections: StoreConnectionService,
    private readonly locator: AscReviewLocator,
    private readonly reviews: ReviewsService,
  ) {}

  async post(
    appId: string,
    reviewId: string,
    userId: string,
    request: ReviewReplyPostRequest = {},
  ): Promise<ReviewReplyPostResult> {
    const startedAt = Date.now();
    const workspaceId = this.workspace.require('a review reply post');
    const { app, review } = await this.target(appId, reviewId);
    const text = review.reply?.text.trim();
    await this.assertShown(app, review, request);
    if (!text) throw new BadRequestException(NO_KEPT_REPLY);
    assertWithinReplyLimit(app.store, text);
    const posting = {
      text,
      onlyIfUnchanged: request.onlyIfUnchanged ?? false,
      startedAt,
    };
    const posted = await this.attempt(app.store, () =>
      app.store === 'APP_STORE'
        ? this.toAppStore(app, review, posting)
        : this.toPlay(app, review, posting),
    );
    if ('found' in posted) {
      await writeReadReply(this.prisma, appId, review, posted.found);
      const item = await this.reviews.item(appId, reviewId);
      const served = posted.found.review?.replyText ?? null;
      if (!sameReplyText(item.replyText ?? null, served)) {
        throw new ConflictException(CHANGED_MEANWHILE);
      }
      throw new StoreReplyChangedError(app.store, item);
    }
    const columns = {
      postedAt: posted.postedAt,
      postedText: text,
      postState: posted.state,
      storeResponseId: posted.storeResponseId,
      postedByUserId: userId,
      repliedAt: posted.postedAt,
    };
    await this.prisma.withTransaction(async (tx) => {
      await tx.review.updateMany({
        where: { id: reviewId, appId, repliedAt: null, score: review.score },
        data: {
          firstRepliedAt: posted.postedAt,
          scoreAtReply: review.score,
        },
      });
      await tx.review.updateMany({
        where: { id: reviewId, appId },
        data: {
          repliedAt: posted.postedAt,
          replyText: text,
          withdrawnResponseId: null,
        },
      });
      await tx.reviewReply.upsert({
        where: { reviewId },
        create: {
          reviewId,
          appId,
          workspaceId,
          text,
          ...columns,
        },
        update: columns,
      });
    });
    await this.bestEffort(
      this.connections.markReplyAccess(app.store, 'allowed'),
    );
    return { review: await this.reviews.item(appId, reviewId) };
  }

  async withdraw(
    appId: string,
    reviewId: string,
  ): Promise<ReviewReplyPostResult> {
    const { app, review } = await this.target(appId, reviewId);
    if (app.store === 'GOOGLE_PLAY') {
      throw new ConflictException(PLAY_NO_WITHDRAW);
    }
    const responseId = review.reply?.postedAt
      ? review.reply.storeResponseId
      : null;
    if (!responseId) throw new NotFoundException(NOTHING_POSTED);
    await this.attempt(app.store, () =>
      this.onAppStore(app, (api) => api.deleteResponse(responseId)),
    );
    await this.prisma.withTransaction(async (tx) => {
      await tx.review.updateMany({
        where: { id: reviewId, appId },
        data: { ...REVIEW_UNANSWERED, withdrawnResponseId: responseId },
      });
      await tx.reviewReply.updateMany({
        where: { reviewId },
        data: REPLY_WITHDRAWN,
      });
    });
    return { review: await this.reviews.item(appId, reviewId) };
  }

  private async assertShown(
    app: PostTarget['app'],
    review: PostTarget['review'],
    { shownText, shownStoreReply }: ReviewReplyPostRequest,
  ): Promise<void> {
    const kept = review.reply?.text.trim() ?? '';
    if (typeof shownText === 'string' && shownText.trim() !== kept) {
      throw new KeptReplyChangedError(
        await this.reviews.item(app.id, review.id),
      );
    }
    if (
      shownStoreReply !== undefined &&
      !sameReplyText(review.replyText, shownStoreReply) &&
      !sameReplyText(review.replyText, kept)
    ) {
      throw new StoreReplyChangedError(
        app.store,
        await this.reviews.item(app.id, review.id),
      );
    }
  }

  private async write<T>(
    store: Store,
    { startedAt }: Posting,
    run: () => Promise<T>,
  ): Promise<T> {
    if (Date.now() - startedAt > POST_STARTS_WITHIN_MS) {
      throw new BadGatewayException(answeredTooSlowly(store));
    }
    try {
      return await run();
    } catch (error) {
      if (!isUnanswered(error)) throw error;
      throw new BadGatewayException(outcomeUnknown(store), { cause: error });
    }
  }

  private async toAppStore(
    app: PostTarget['app'],
    review: PostTarget['review'],
    posting: Posting,
  ): Promise<Posted | Found> {
    const response = await this.onAppStore(app, (api) =>
      this.onLocated(api, app, review, async (storeReviewId) => {
        const found = posting.onlyIfUnchanged
          ? appStoreReplyFound(
              review,
              await api.currentReview(storeReviewId),
              posting.text,
            )
          : null;
        return found
          ? { found }
          : this.write(app.store, posting, () =>
              api.respond(storeReviewId, posting.text),
            );
      }),
    );
    if ('found' in response) return response;
    return {
      postedAt: new Date(),
      state: response.state === 'PUBLISHED' ? 'published' : 'pending',
      storeResponseId: response.id,
    };
  }

  private async onAppStore<T>(
    app: PostTarget['app'],
    run: (api: AscReviewsApi) => Promise<T>,
  ): Promise<T> {
    const api = this.usable(
      app.store,
      await this.connections.openAppStoreReviews(),
    );
    try {
      return await run(api);
    } catch (error) {
      if (
        error instanceof AscForbiddenError &&
        !(await api.seesApp(app.storeAppId))
      ) {
        throw new ForbiddenException(APP_OUTSIDE_TEAM);
      }
      throw error;
    }
  }

  private async onLocated<T>(
    api: AscReviewsApi,
    app: PostTarget['app'],
    review: PostTarget['review'],
    run: (storeReviewId: string) => Promise<T>,
  ): Promise<T> {
    try {
      return await run(await this.locator.locate(api, app, review));
    } catch (error) {
      if (!review.storeReviewId || !isMissing(error)) throw error;
      const unlocated = { ...review, storeReviewId: null };
      return run(await this.locator.locate(api, app, unlocated));
    }
  }

  private async toPlay(
    app: PostTarget['app'],
    review: PostTarget['review'],
    posting: Posting,
  ): Promise<Posted | Found> {
    const api = this.usable(
      app.store,
      await this.connections.openPlayPublisher(),
    );
    if (posting.onlyIfUnchanged) {
      const read = await api.currentReply(app.storeAppId, review.reviewId);
      const found = read.checked
        ? playReplyFound(review, read.reply, posting.text)
        : null;
      if (found) return { found };
    }
    await api.signIn();
    const reply = await this.write(app.store, posting, () =>
      api.reply(app.storeAppId, review.reviewId, posting.text),
    );
    return {
      postedAt: reply.lastEdited,
      state: 'published',
      storeResponseId: null,
    };
  }

  private usable<A>(store: Store, opened: OpenedConnection<A> | null): A {
    if (!opened) throw new ConflictException(CONNECT_FIRST[store]);
    if (opened.status === 'rejected') {
      throw new ConflictException(CONNECTION_REJECTED);
    }
    return opened.api;
  }

  private async attempt<T>(store: Store, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      const refusal = postRefusalOf(error);
      if (refusal.forbidden) {
        await this.bestEffort(
          this.connections.markReplyAccess(store, 'forbidden'),
        );
      }
      if (refusal.rejected) {
        await this.bestEffort(
          this.connections.markRejected(store, refusal.rejected),
        );
      }
      throw refusal.exception;
    }
  }

  private async bestEffort(write: Promise<void>): Promise<void> {
    try {
      await write;
    } catch (error) {
      this.logger.warn('the store connection was not updated', error);
    }
  }

  private async target(appId: string, reviewId: string): Promise<PostTarget> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        store: true,
        storeAppId: true,
        country: true,
        isCompetitor: true,
      },
    });
    if (!app) throw new NotFoundException(`App ${appId} not found`);
    if (app.isCompetitor) throw new BadRequestException(OWN_APPS_ONLY);
    const review = await this.prisma.review.findFirst({
      where: { id: reviewId, appId },
      select: POST_REVIEW,
    });
    if (!review) throw new NotFoundException(`Review ${reviewId} not found`);
    return { app, review };
  }
}
