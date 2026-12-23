import type { AscPublishedReply } from '../store-connect/asc-reviews-api';
import { REPLY_UNPOSTED, REVIEW_UNANSWERED } from './reply-resets';
import { firstReplyFacts } from './review-reply-facts';

export const CLOCK_SLACK_MS = 60_000;

export interface AnsweredRow {
  score: number;
  reviewedAt: Date | null;
  repliedAt: Date | null;
  replyText: string | null;
  withdrawnResponseId: string | null;
  reply: {
    postedAt: Date | null;
    postedText: string | null;
    postState: string | null;
    storeResponseId: string | null;
  } | null;
}

export interface StoreReplyChanges {
  review?:
    | {
        repliedAt: Date;
        replyText: string;
        firstRepliedAt?: Date;
        scoreAtReply?: number;
      }
    | typeof REVIEW_UNANSWERED;
  reply?: { postState: 'published' } | typeof REPLY_UNPOSTED;
}

const withSingleSpaces = (text: string | null): string | undefined =>
  text?.replace(/\s+/g, ' ').trim();

export const sameReplyText = (a: string | null, b: string | null): boolean =>
  withSingleSpaces(a) === withSingleSpaces(b);

const laterOf = (date: Date, other: Date | null): Date =>
  other !== null && other > date ? other : date;

function storedReply(
  row: AnsweredRow,
  served: AscPublishedReply,
  rating: number,
): StoreReplyChanges {
  const repliedAt = laterOf(served.repliedAt, row.reviewedAt);
  if (
    row.repliedAt?.getTime() === repliedAt.getTime() &&
    row.replyText === served.text
  ) {
    return {};
  }
  const isFirst = row.repliedAt === null && rating === row.score;
  return {
    review: {
      repliedAt,
      replyText: served.text,
      ...(isFirst ? firstReplyFacts(served.repliedAt, [row]) : {}),
    },
  };
}

export function appStoreReplyChanges(
  row: AnsweredRow,
  served: AscPublishedReply,
  rating: number,
): StoreReplyChanges {
  const { reply } = row;
  if (!reply?.postedAt) {
    const withdrawn = [row.withdrawnResponseId, reply?.storeResponseId];
    return withdrawn.includes(served.responseId)
      ? {}
      : storedReply(row, served, rating);
  }
  if (sameReplyText(reply.postedText, served.text)) {
    return served.state === 'PUBLISHED' && reply.postState !== 'published'
      ? { reply: { postState: 'published' } }
      : {};
  }
  const lagsBehindPost =
    served.repliedAt.getTime() < reply.postedAt.getTime() - CLOCK_SLACK_MS;
  return lagsBehindPost
    ? {}
    : { ...storedReply(row, served, rating), reply: REPLY_UNPOSTED };
}
