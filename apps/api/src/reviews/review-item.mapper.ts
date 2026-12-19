import { ReviewItem } from '@asobeast/shared';
import { textLanguage } from '../common/text-language';
import { ReviewReplyRow, toReviewReplyItem } from './review-reply.mapper';
import { toReviewTranslation, TranslationColumns } from './review-translation';

export type ReviewItemRow = TranslationColumns & {
  id: string;
  reviewId: string;
  userName: string | null;
  score: number;
  title: string | null;
  text: string;
  version: string | null;
  reviewedAt: Date | null;
  repliedAt: Date | null;
  replyText: string | null;
  replyCheckedAt: Date | null;
  reply: ReviewReplyRow | null;
};

export function toReviewItem(review: ReviewItemRow): ReviewItem {
  return {
    id: review.id,
    reviewId: review.reviewId,
    userName: review.userName,
    score: review.score,
    title: review.title,
    text: review.text,
    version: review.version,
    reviewedAt: review.reviewedAt ? review.reviewedAt.toISOString() : null,
    repliedAt: review.repliedAt ? review.repliedAt.toISOString() : null,
    replyText: review.replyText,
    replyCheckedAt: review.replyCheckedAt?.toISOString() ?? null,
    reply: review.reply ? toReviewReplyItem(review.reply) : null,
    language: textLanguage(`${review.title ?? ''} ${review.text}`),
    translation: toReviewTranslation(review),
  };
}
