import {
  REPLY_TIME_MIN_REPLIES,
  type ReviewReplyStats,
  type ReviewScoreReplies,
} from "@asobeast/shared";
import { formatMeasure, formatNumber, pluralize } from "@/lib/format";

type ReplyCounts = Pick<ReviewReplyStats, "reviews" | "replied">;

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const FIRST_MINUTES_AS_HOURS = 60;
const FIRST_HOURS_AS_DAYS = 48;

const repliedOf = ({ reviews, replied }: ReplyCounts): string =>
  `${formatNumber(replied)} of ${pluralize(reviews, "review")}`;

export function replyPercent({ reviews, replied }: ReplyCounts): number | null {
  if (reviews === 0) return null;
  if (replied === 0) return 0;
  if (replied === reviews) return 100;
  return Math.min(99, Math.max(1, Math.round((replied / reviews) * 100)));
}

export function replyRateNote(counts: ReplyCounts): string {
  const unanswered = counts.reviews - counts.replied;
  return unanswered === 0
    ? repliedOf(counts)
    : `${repliedOf(counts)} · ${formatNumber(unanswered)} without a reply`;
}

export function replyTimeWords(seconds: number): string {
  const minutes = Math.round(seconds / MINUTE);
  if (minutes === 0) return "Under a minute";
  if (minutes < FIRST_MINUTES_AS_HOURS) return pluralize(minutes, "minute");
  const hours = Math.round(seconds / HOUR);
  if (hours < FIRST_HOURS_AS_DAYS) return pluralize(hours, "hour");
  return `${formatMeasure(seconds / DAY)} days`;
}

export function replyTimeNote(timedReplies: number): string {
  if (timedReplies >= REPLY_TIME_MIN_REPLIES) {
    return `Half of ${formatNumber(timedReplies)} replies were faster`;
  }
  return timedReplies === 0
    ? `It needs ${REPLY_TIME_MIN_REPLIES} replies`
    : `${timedReplies} of the ${REPLY_TIME_MIN_REPLIES} replies it needs`;
}

export function starRepliesWords({
  score,
  ...counts
}: ReviewScoreReplies): string {
  const stars = pluralize(score, "star");
  if (counts.reviews === 0) return `${stars}: no reviews`;
  const verb = counts.reviews === 1 ? "has" : "have";
  return `${stars}: ${repliedOf(counts)} ${verb} a reply`;
}
