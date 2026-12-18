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
import { lockReviewReplies } from './review-reply-locks';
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

const MARKABLE_REVIEW = {
  id: true,
  repliedAt: true,
  reply: { select: { text: true, repliedAt: true } },
} satisfies Prisma.ReviewSelect;

type MarkableReview = Prisma.ReviewGetPayload<{
  select: typeof MARKABLE_REVIEW;
}>;

interface MarkPlan {
  create: string[];
  mark: string[];
  unmark: string[];
  remove: string[];
}

function planReplyMarks(
  reviews: readonly MarkableReview[],
  replied: boolean,
): MarkPlan {
  const plan: MarkPlan = { create: [], mark: [], unmark: [], remove: [] };
  for (const { id, repliedAt, reply } of reviews) {
    if (repliedAt) continue;
    if (replied && !reply) plan.create.push(id);
    else if (replied && !reply?.repliedAt) plan.mark.push(id);
    else if (!replied && reply && !reply.text) plan.remove.push(id);
    else if (!replied && reply?.repliedAt) plan.unmark.push(id);
  }
  return plan;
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
    const review = await this.reviewOf(appId, reviewId);

    const text = patch.text?.trim() || undefined;
    if (patch.text !== undefined && text === undefined && !patch.replied) {
      throw new BadRequestException('A reply needs some text');
    }
    if (text !== undefined) assertWithinReplyLimit(app.store, text);
    const repliedAt = repliedAtOf(patch.replied);

    if (patch.replied === false && text === undefined && !review.reply?.text) {
      const { count } = await this.prisma.reviewReply.deleteMany({
        where: { reviewId, appId, text: '' },
      });
      if (count > 0 || !review.reply) return withoutReply();
    }

    const row = await this.prisma.reviewReply.upsert({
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
      await lockReviewReplies(tx, appId, ids);
      const reviews = await tx.review.findMany({
        where: { id: { in: ids }, appId },
        select: MARKABLE_REVIEW,
      });
      const found = new Set(reviews.map((review) => review.id));
      const missing = ids.find((id) => !found.has(id));
      if (missing !== undefined) {
        throw new NotFoundException(`Review ${missing} not found`);
      }
      const plan = planReplyMarks(reviews, request.replied);
      const now = new Date();
      if (plan.create.length > 0) {
        const workspaceId = this.workspace.require('a review reply');
        await tx.reviewReply.createMany({
          data: plan.create.map((reviewId) => ({
            reviewId,
            appId,
            workspaceId,
            text: '',
            repliedAt: now,
          })),
          skipDuplicates: true,
        });
      }
      if (plan.mark.length > 0) {
        await tx.reviewReply.updateMany({
          where: { reviewId: { in: plan.mark }, appId, repliedAt: null },
          data: { repliedAt: now },
        });
      }
      if (plan.unmark.length > 0) {
        await tx.reviewReply.updateMany({
          where: {
            reviewId: { in: plan.unmark },
            appId,
            repliedAt: { not: null },
          },
          data: { repliedAt: null },
        });
      }
      if (plan.remove.length > 0) {
        await tx.reviewReply.deleteMany({
          where: { reviewId: { in: plan.remove }, appId, text: '' },
        });
      }
      const changed = new Set(Object.values(plan).flat());
      return { changed: ids.filter((id) => changed.has(id)) };
    });
  }

  async remove(appId: string, reviewId: string): Promise<void> {
    await this.appOf(appId);
    await this.reviewOf(appId, reviewId);
    await this.prisma.reviewReply.deleteMany({ where: { reviewId, appId } });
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
    appId: string,
    reviewId: string,
  ): Promise<{ reply: { text: string } | null }> {
    const review = await this.prisma.review.findFirst({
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
