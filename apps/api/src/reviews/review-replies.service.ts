import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import {
  countChars,
  REVIEW_REPLY_LIMITS,
  ReviewReplyBulkMarkRequest,
  ReviewReplyBulkMarkResult,
  ReviewReplyGuidelines,
  ReviewReplyItem,
  ReviewReplyPatchRequest,
} from '@asobeast/shared';
import { storeName } from '../alerts/report/storefront';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { KeptReplyChangedError } from './kept-reply-changed.error';
import { ReviewsService } from './reviews.service';
import { toReviewReplyItem, WITH_POSTER } from './review-reply.mapper';

function repliedAtOf(replied: boolean | undefined): Date | null | undefined {
  if (replied === undefined) return undefined;
  return replied ? new Date() : null;
}

function withoutReply(): ReviewReplyItem {
  return {
    text: '',
    tone: null,
    model: null,
    generatedAt: null,
    updatedAt: new Date().toISOString(),
    repliedAt: null,
  };
}

const WRITTEN_REVIEW = { reviewId: true } satisfies Prisma.ReviewReplySelect;

type WrittenReview = Prisma.ReviewReplyGetPayload<{
  select: typeof WRITTEN_REVIEW;
}>;

const lockReview = (
  tx: Prisma.TransactionClient,
  appId: string,
  reviewId: string,
): Promise<unknown> => tx.$queryRaw`
  SELECT 1 FROM "Review"
  WHERE "id" = ${reviewId} AND "appId" = ${appId}
  FOR UPDATE
`;

async function markReplied(
  tx: Prisma.TransactionClient,
  appId: string,
  reviewIds: string[],
  workspaceId: string,
): Promise<WrittenReview[]> {
  const now = new Date();
  const created = await tx.$queryRaw<WrittenReview[]>`
    INSERT INTO "ReviewReply" ("reviewId", "appId", "workspaceId", "text", "repliedAt", "updatedAt")
    SELECT "id", "appId", ${workspaceId}, '', ${now}, ${now}
    FROM "Review"
    WHERE "id" = ANY(${reviewIds})
      AND "appId" = ${appId}
      AND "repliedAt" IS NULL
    ORDER BY "id"
    FOR KEY SHARE
    ON CONFLICT DO NOTHING
    RETURNING "reviewId"
  `;
  const marked = await tx.reviewReply.updateManyAndReturn({
    where: {
      reviewId: { in: reviewIds },
      appId,
      repliedAt: null,
      review: { repliedAt: null },
    },
    data: { repliedAt: now },
    select: WRITTEN_REVIEW,
  });
  return [...created, ...marked];
}

async function unmarkReplied(
  tx: Prisma.TransactionClient,
  appId: string,
  reviewIds: string[],
): Promise<WrittenReview[]> {
  await tx.$queryRaw`
    SELECT 1 FROM "Review"
    WHERE "id" = ANY(${reviewIds}) AND "appId" = ${appId}
    ORDER BY "id"
    FOR KEY SHARE
  `;
  const removed = await tx.$queryRaw<WrittenReview[]>`
    DELETE FROM "ReviewReply"
    WHERE "reviewId" = ANY(${reviewIds})
      AND "appId" = ${appId}
      AND "text" = ''
      AND NOT EXISTS (
        SELECT 1 FROM "Review"
        WHERE "Review"."id" = "ReviewReply"."reviewId"
          AND "Review"."repliedAt" IS NOT NULL
      )
    RETURNING "reviewId"
  `;
  const unmarked = await tx.reviewReply.updateManyAndReturn({
    where: {
      reviewId: { in: reviewIds },
      appId,
      repliedAt: { not: null },
      review: { repliedAt: null },
    },
    data: { repliedAt: null },
    select: WRITTEN_REVIEW,
  });
  return [...removed, ...unmarked];
}

export function assertWithinReplyLimit(store: Store, text: string): void {
  const limit = REVIEW_REPLY_LIMITS[store];
  if (countChars(text) > limit) {
    throw new BadRequestException(
      `A ${storeName(store)} reply is at most ${limit} characters`,
    );
  }
}

@Injectable()
export class ReviewRepliesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspace: WorkspaceContext,
    private readonly reviews: ReviewsService,
  ) {}

  async patch(
    appId: string,
    reviewId: string,
    patch: ReviewReplyPatchRequest,
  ): Promise<ReviewReplyItem> {
    const marks = patch.replied !== undefined && patch.replied !== null;
    if (patch.text === undefined && !marks) {
      throw new BadRequestException('Send the reply text or a replied mark');
    }
    const app = await this.appOf(appId);
    const text = patch.text?.trim() || undefined;
    if (patch.text !== undefined && text === undefined && !patch.replied) {
      throw new BadRequestException('A reply needs some text');
    }
    if (text !== undefined) assertWithinReplyLimit(app.store, text);
    const written = await this.prisma.withTransaction((tx) =>
      this.write(tx, appId, reviewId, { ...patch, text }),
    );
    if (written) return written;
    throw new KeptReplyChangedError(await this.reviews.item(appId, reviewId));
  }

  private async write(
    tx: Prisma.TransactionClient,
    appId: string,
    reviewId: string,
    { text, replied, shownText }: ReviewReplyPatchRequest,
  ): Promise<ReviewReplyItem | null> {
    await lockReview(tx, appId, reviewId);
    const { reply } = await this.reviewOf(tx, appId, reviewId);
    const kept = reply?.text.trim() ?? '';
    const replaces = text !== undefined || replied === true;
    if (
      replaces &&
      typeof shownText === 'string' &&
      ![shownText.trim(), text].includes(kept)
    ) {
      return null;
    }

    if (replied === false && text === undefined && !reply?.text) {
      const { count } = await tx.reviewReply.deleteMany({
        where: { reviewId, appId, text: '' },
      });
      if (count > 0 || !reply) return withoutReply();
    }

    const repliedAt = repliedAtOf(replied);
    const row = await tx.reviewReply.upsert({
      where: { reviewId },
      create: {
        reviewId,
        appId,
        workspaceId: this.workspace.require('a review reply'),
        text: text ?? '',
        repliedAt: repliedAt ?? null,
      },
      update: { text, repliedAt },
      include: WITH_POSTER,
    });
    return toReviewReplyItem(row);
  }

  async markMany(
    appId: string,
    request: ReviewReplyBulkMarkRequest,
  ): Promise<ReviewReplyBulkMarkResult> {
    const ids = [...new Set(request.reviewIds)];
    return this.prisma.withTransaction(async (tx) => {
      const app = await tx.app.findFirst({
        where: { id: appId },
        select: { id: true },
      });
      if (!app) {
        throw new NotFoundException(`App ${appId} not found`);
      }
      const written = request.replied
        ? await markReplied(
            tx,
            appId,
            ids,
            this.workspace.require('a review reply'),
          )
        : await unmarkReplied(tx, appId, ids);
      const reviews = await tx.review.findMany({
        where: { id: { in: ids }, appId },
        select: { id: true },
      });
      const found = new Set(reviews.map((review) => review.id));
      const missing = ids.find((id) => !found.has(id));
      if (missing !== undefined) {
        throw new NotFoundException(`Review ${missing} not found`);
      }
      const changed = new Set(written.map((row) => row.reviewId));
      return { changed: ids.filter((id) => changed.has(id)) };
    });
  }

  async remove(appId: string, reviewId: string): Promise<void> {
    await this.appOf(appId);
    await this.prisma.withTransaction(async (tx) => {
      await lockReview(tx, appId, reviewId);
      await this.reviewOf(tx, appId, reviewId);
      await tx.reviewReply.deleteMany({ where: { reviewId, appId } });
    });
  }

  async guidelines(appId: string): Promise<ReviewReplyGuidelines> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { replyGuidelines: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    return { guidelines: app.replyGuidelines ?? '' };
  }

  async setGuidelines(
    appId: string,
    guidelines: string,
  ): Promise<ReviewReplyGuidelines> {
    const trimmed = guidelines.trim();
    const { count } = await this.prisma.app.updateMany({
      where: { id: appId },
      data: { replyGuidelines: trimmed || null },
    });
    if (count === 0) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    return { guidelines: trimmed };
  }

  private async reviewOf(
    tx: Prisma.TransactionClient,
    appId: string,
    reviewId: string,
  ): Promise<{ reply: { text: string } | null }> {
    const review = await tx.review.findFirst({
      where: { id: reviewId, appId },
      select: { reply: { select: { text: true } } },
    });
    if (!review) {
      throw new NotFoundException(`Review ${reviewId} not found`);
    }
    return review;
  }

  private async appOf(appId: string): Promise<{ store: Store }> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { store: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    return app;
  }
}
