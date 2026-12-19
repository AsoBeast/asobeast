import { Prisma } from '@prisma/client';
import { ReviewReplyCounts } from '@asobeast/shared';

export interface ReviewStateScope {
  appIds: string[];
  score?: number;
  from?: Date;
}

interface StateRow {
  state: keyof ReviewReplyCounts;
  count: number;
}

export const NO_REVIEW_COUNTS: ReviewReplyCounts = {
  needsReply: 0,
  drafted: 0,
  replied: 0,
  updated: 0,
};

export const HAS_REPLY = Prisma.sql`(r."repliedAt" IS NOT NULL OR p."repliedAt" IS NOT NULL)`;

export const writtenSince = (from: Date | undefined): Prisma.Sql =>
  from === undefined ? Prisma.empty : Prisma.sql`AND r."reviewedAt" >= ${from}`;

export async function countReviewStates(
  tx: Prisma.TransactionClient,
  { appIds, score, from }: ReviewStateScope,
): Promise<ReviewReplyCounts> {
  const ofScore =
    score === undefined ? Prisma.empty : Prisma.sql`AND r."score" = ${score}`;
  const rows = await tx.$queryRaw<StateRow[]>`
    SELECT CASE
             WHEN r."repliedAt" IS NOT NULL AND r."reviewedAt" > r."repliedAt" THEN 'updated'
             WHEN ${HAS_REPLY} THEN 'replied'
             WHEN p."reviewId" IS NOT NULL THEN 'drafted'
             ELSE 'needsReply'
           END AS state,
           COUNT(*)::int AS count
    FROM "Review" r
    LEFT JOIN "ReviewReply" p ON p."reviewId" = r."id"
    WHERE r."appId" = ANY(${appIds}) ${ofScore} ${writtenSince(from)}
    GROUP BY 1
  `;
  return {
    ...NO_REVIEW_COUNTS,
    ...Object.fromEntries(rows.map(({ state, count }) => [state, count])),
  };
}
