import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { appStoreTerritoryOf, type StoreReplyAccess } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  type AppStoreReplyChanges,
  appStoreReplyChanges,
} from '../reviews/app-store-reply-changes';
import { matchAnsweredReviews } from '../reviews/asc-answered-match';
import { REPLY_UNPOSTED, REVIEW_UNANSWERED } from '../reviews/reply-resets';
import {
  AscError,
  AscForbiddenError,
  AscRateLimitedError,
  AscRejectedKeyError,
  isNotFound,
  isSkippableError,
} from './asc-errors';
import type { AscAnsweredReview, AscReviewsApi } from './asc-reviews-api';
import {
  type OpenedConnection,
  StoreConnectionService,
} from './store-connection.service';

const STORE = 'APP_STORE';

export const ASC_ANSWERED_REVIEW_MAX_PAGES = 10;
export const ASC_REMOVED_REPLY_CHECKS = 20;

export interface ReviewReplySyncSummary {
  changed: number;
  cleared: number;
}

const REVIEW_ROW = {
  id: true,
  storeReviewId: true,
  userName: true,
  score: true,
  title: true,
  text: true,
  reviewedAt: true,
  repliedAt: true,
  replyText: true,
  replyCheckedAt: true,
  reply: {
    select: {
      postedAt: true,
      postedText: true,
      postState: true,
      storeResponseId: true,
    },
  },
} satisfies Prisma.ReviewSelect;

type ReviewRow = Prisma.ReviewGetPayload<{ select: typeof REVIEW_ROW }>;
type KeptRow = ReviewRow & { storeReviewId: string };

interface SyncApp {
  id: string;
  storeAppId: string;
  country: string;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const changesOf = (
  row: ReviewRow,
  { reply, rating }: AscAnsweredReview,
): AppStoreReplyChanges =>
  reply ? appStoreReplyChanges(row, reply, rating) : {};

const mayBeRemoved = (row: ReviewRow): row is KeptRow =>
  row.storeReviewId !== null &&
  row.repliedAt !== null &&
  row.reply?.postState !== 'pending';

const longestUncheckedFirst = (a: ReviewRow, b: ReviewRow): number =>
  (a.replyCheckedAt?.getTime() ?? 0) - (b.replyCheckedAt?.getTime() ?? 0);

@Injectable()
export class AscReviewReplySync {
  private readonly logger = new Logger(AscReviewReplySync.name);
  maxPages = ASC_ANSWERED_REVIEW_MAX_PAGES;

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: StoreConnectionService,
  ) {}

  async run(visible: ReadonlySet<string>): Promise<ReviewReplySyncSummary> {
    const summary = { changed: 0, cleared: 0 };
    const connection = await this.connections.openAppStoreReviews();
    if (!connection || connection.status === 'rejected') return summary;
    const apps = await this.prisma.app.findMany({
      where: {
        store: STORE,
        isCompetitor: false,
        storeAppId: { in: [...visible] },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, storeAppId: true, country: true },
    });
    let mayRead = false;
    for (const app of apps) {
      try {
        const { rows, list } = await this.read(connection.api, app);
        if (!mayRead) {
          await this.markReviewAccess(connection, 'allowed');
          mayRead = true;
        }
        const matches = matchAnsweredReviews(rows, list.reviews);
        summary.changed += await this.store(app.id, rows, matches);
        if (!list.complete) continue;
        const unlisted = rows.filter(({ id }) => !matches.has(id));
        summary.cleared += await this.clear(connection.api, app.id, unlisted);
      } catch (error) {
        if (
          error instanceof AscRateLimitedError ||
          error instanceof AscRejectedKeyError
        ) {
          throw error;
        }
        if (error instanceof AscForbiddenError && !mayRead) {
          await this.markReviewAccess(connection, 'forbidden');
          return summary;
        }
        if (isNotFound(error)) continue;
        this.logger.warn(
          `the review replies of app ${app.id} wait for the next sync: ${messageOf(error)}`,
        );
      }
    }
    return summary;
  }

  private async read(api: AscReviewsApi, app: SyncApp) {
    const rows = await this.prisma.review.findMany({
      where: { appId: app.id },
      select: REVIEW_ROW,
    });
    const list = await api.answeredReviews(app.storeAppId, {
      territory: appStoreTerritoryOf(app.country),
      maxPages: this.maxPages,
    });
    return { rows, list };
  }

  private async store(
    appId: string,
    rows: ReviewRow[],
    matches: Map<string, AscAnsweredReview>,
  ): Promise<number> {
    const unchanged: string[] = [];
    let changed = 0;
    for (const row of rows) {
      const answered = matches.get(row.id);
      if (!answered) continue;
      const changes = changesOf(row, answered);
      const isChanged = Object.keys(changes).length > 0;
      if (!isChanged && row.storeReviewId === answered.id) {
        unchanged.push(row.id);
        continue;
      }
      const isWritten = await this.write(appId, row, {
        review: { ...changes.review, storeReviewId: answered.id },
        reply: changes.reply,
      });
      if (isWritten && isChanged) changed += 1;
    }
    if (unchanged.length > 0) {
      await this.prisma.review.updateMany({
        where: { appId, id: { in: unchanged } },
        data: { replyCheckedAt: new Date() },
      });
    }
    return changed;
  }

  private async clear(
    api: AscReviewsApi,
    appId: string,
    unlisted: ReviewRow[],
  ): Promise<number> {
    const candidates = unlisted
      .filter(mayBeRemoved)
      .sort(longestUncheckedFirst)
      .slice(0, ASC_REMOVED_REPLY_CHECKS);
    let cleared = 0;
    for (const row of candidates) {
      const isRemoved = await this.isRemoved(api, row);
      const isWritten = await this.write(appId, row, {
        review: isRemoved ? REVIEW_UNANSWERED : {},
        reply: isRemoved && row.reply?.postedAt ? REPLY_UNPOSTED : undefined,
      });
      if (isWritten && isRemoved) cleared += 1;
    }
    return cleared;
  }

  private async isRemoved(
    api: AscReviewsApi,
    { id, storeReviewId }: KeptRow,
  ): Promise<boolean> {
    try {
      return !(await api.hasResponse(storeReviewId));
    } catch (error) {
      if (isNotFound(error)) return false;
      if (!(error instanceof AscError && isSkippableError(error))) throw error;
      this.logger.warn(
        `the reply of review ${id} stays until Apple shows it: ${error.message}`,
      );
      return false;
    }
  }

  private write(
    appId: string,
    { id, repliedAt, reply: read }: ReviewRow,
    {
      review,
      reply,
    }: {
      review: Prisma.ReviewUpdateManyMutationInput;
      reply: Prisma.ReviewReplyUncheckedUpdateManyInput | undefined;
    },
  ): Promise<boolean> {
    return this.prisma.withTransaction(async (tx) => {
      const { count } = await tx.review.updateMany({
        where: {
          id,
          appId,
          repliedAt,
          reply: {
            is: read && {
              postedAt: read.postedAt,
              storeResponseId: read.storeResponseId,
            },
          },
        },
        data: { ...review, replyCheckedAt: new Date() },
      });
      if (count === 0) return false;
      if (reply) {
        await tx.reviewReply.updateMany({
          where: { reviewId: id },
          data: reply,
        });
      }
      return true;
    });
  }

  private async markReviewAccess(
    { id }: OpenedConnection<AscReviewsApi>,
    reviewAccess: StoreReplyAccess,
  ): Promise<void> {
    await this.prisma.storeConnection.updateMany({
      where: { id },
      data: { reviewAccess },
    });
  }
}
