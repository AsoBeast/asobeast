import { Prisma } from '@prisma/client';

export async function lockReviewReplies(
  tx: Prisma.TransactionClient,
  appId: string,
  reviewIds: readonly string[],
): Promise<void> {
  if (reviewIds.length === 0) return;
  await tx.$queryRaw`
    SELECT "id" FROM "Review"
    WHERE "id" = ANY(${reviewIds}) AND "appId" = ${appId}
    ORDER BY "id"
    FOR UPDATE
  `;
  await tx.$queryRaw`
    SELECT "reviewId" FROM "ReviewReply"
    WHERE "reviewId" = ANY(${reviewIds}) AND "appId" = ${appId}
    ORDER BY "reviewId"
    FOR UPDATE
  `;
}
