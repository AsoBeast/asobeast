import type { AscAnsweredReview } from '../store-connect/asc-reviews-api';
import type { PlayReply } from '../store-connect/play/play-publisher-api';
import {
  type AnsweredRow,
  appStoreReplyChanges,
  sameReplyText,
  type StoreReplyChanges,
} from './app-store-reply-changes';
import { REPLY_UNPOSTED, REVIEW_UNANSWERED } from './reply-resets';
import { firstReplyFacts } from './review-reply-facts';

const SECOND_MS = 1_000;

const unposted = ({ reply }: AnsweredRow) =>
  reply?.postedAt ? { reply: REPLY_UNPOSTED } : {};

const removedReply = (row: AnsweredRow): StoreReplyChanges | null =>
  row.repliedAt === null || row.reply?.postState === 'pending'
    ? null
    : { review: REVIEW_UNANSWERED, ...unposted(row) };

const losesNothing = (
  row: AnsweredRow,
  served: string,
  posting: string,
): boolean =>
  [posting, row.replyText, row.reply?.postedText ?? null].some((text) =>
    sameReplyText(served, text),
  );

const secondOf = (date: Date | null | undefined): number =>
  Math.floor((date?.getTime() ?? 0) / SECOND_MS);

export function appStoreReplyFound(
  row: AnsweredRow,
  { reply, rating }: Pick<AscAnsweredReview, 'reply' | 'rating'>,
  posting: string,
): StoreReplyChanges | null {
  if (!reply) return removedReply(row);
  if (losesNothing(row, reply.text, posting)) return null;
  const changes = appStoreReplyChanges(row, reply, rating);
  return changes.review ? changes : null;
}

export function playReplyFound(
  row: AnsweredRow,
  served: PlayReply | null,
  posting: string,
): StoreReplyChanges | null {
  if (!served) return removedReply(row);
  const { replyText, lastEdited } = served;
  const isKnown =
    secondOf(lastEdited) <=
    Math.max(secondOf(row.repliedAt), secondOf(row.reply?.postedAt));
  if (isKnown || losesNothing(row, replyText, posting)) return null;
  return {
    review: {
      repliedAt: lastEdited,
      replyText,
      ...(row.repliedAt === null ? firstReplyFacts(lastEdited, [row]) : {}),
    },
    ...unposted(row),
  };
}
