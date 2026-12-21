import { Prisma } from '@prisma/client';
import {
  REPLY_TIME_MIN_REPLIES,
  type ReviewReplyStats,
} from '@asobeast/shared';
import { HAS_REPLY, writtenSince } from './review-state-counts';

const STARS_FIVE_FIRST = [5, 4, 3, 2, 1];

const HAS_REPLY_TIME = Prisma.sql`r."firstRepliedAt" >= r."firstReviewedAt"`;

export interface ReplyStatsRow {
  score: number | null;
  reviews: number;
  replied: number;
  timed: number;
  medianSeconds: number | null;
}

const NO_REVIEWS: Omit<ReplyStatsRow, 'score'> = {
  reviews: 0,
  replied: 0,
  timed: 0,
  medianSeconds: null,
};

export function toReplyStats(rows: readonly ReplyStatsRow[]): ReviewReplyStats {
  const rowOf = (score: number | null) =>
    rows.find((row) => row.score === score) ?? NO_REVIEWS;
  const { reviews, replied, timed, medianSeconds } = rowOf(null);
  return {
    reviews,
    replied,
    byScore: STARS_FIVE_FIRST.map((score) => {
      const { reviews, replied } = rowOf(score);
      return { score, reviews, replied };
    }),
    timedReplies: timed,
    medianReplySeconds:
      medianSeconds === null || timed < REPLY_TIME_MIN_REPLIES
        ? null
        : Math.round(medianSeconds),
  };
}

export async function readReplyStats(
  tx: Prisma.TransactionClient,
  appIds: string[],
  from?: Date,
): Promise<ReviewReplyStats> {
  const rows = await tx.$queryRaw<ReplyStatsRow[]>`
    SELECT r."score",
           COUNT(*)::int AS reviews,
           COUNT(*) FILTER (WHERE ${HAS_REPLY})::int AS replied,
           COUNT(*) FILTER (WHERE ${HAS_REPLY_TIME})::int AS timed,
           percentile_cont(0.5) WITHIN GROUP (
             ORDER BY EXTRACT(EPOCH FROM r."firstRepliedAt" - r."firstReviewedAt")::float8
           ) FILTER (WHERE ${HAS_REPLY_TIME}) AS "medianSeconds"
    FROM "Review" r
    LEFT JOIN "ReviewReply" p ON p."reviewId" = r."id"
    WHERE r."appId" = ANY(${appIds}) ${writtenSince(from)}
    GROUP BY GROUPING SETS ((r."score"), ())
  `;
  return toReplyStats(rows);
}
