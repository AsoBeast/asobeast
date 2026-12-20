import type { Prisma } from '@prisma/client';
import type { ReviewResult } from '../store-providers/types';
import { firstReplyFacts } from './review-reply-facts';

export function newReviewRow(
  appId: string,
  review: ReviewResult,
  replyCheckedAt: Date | null,
): Prisma.ReviewCreateManyInput {
  const tracksReplies = replyCheckedAt !== null;
  const reviewedAt = review.updatedAt ?? null;
  const repliedAt = tracksReplies ? (review.repliedAt ?? null) : null;
  return {
    appId,
    reviewId: review.reviewId,
    userName: review.userName ?? null,
    score: review.score,
    title: review.title ?? null,
    text: review.text,
    version: review.version ?? null,
    reviewedAt,
    firstReviewedAt: reviewedAt,
    repliedAt,
    replyText: tracksReplies ? (review.replyText ?? null) : null,
    replyCheckedAt,
    ...firstReplyFacts(repliedAt, [{ score: review.score, reviewedAt }]),
  };
}
