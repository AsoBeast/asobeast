import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

export interface ReadReplyRow {
  id: string;
  score: number;
  repliedAt: Date | null;
  withdrawnResponseId: string | null;
  reply: { postedAt: Date | null; storeResponseId: string | null } | null;
}

export interface ReadReplyWrite {
  review?: Prisma.ReviewUpdateManyMutationInput;
  reply?: Prisma.ReviewReplyUncheckedUpdateManyInput;
}

export function writeReadReply(
  prisma: PrismaService,
  appId: string,
  { id, score, repliedAt, withdrawnResponseId, reply: read }: ReadReplyRow,
  { review = {}, reply }: ReadReplyWrite,
): Promise<boolean> {
  const { firstRepliedAt, scoreAtReply, ...found } = review;
  const facts = { firstRepliedAt, scoreAtReply };
  return prisma.withTransaction(async (tx) => {
    const { count } = await tx.review.updateMany({
      where: {
        id,
        appId,
        repliedAt,
        withdrawnResponseId,
        reply: {
          is: read && {
            postedAt: read.postedAt,
            storeResponseId: read.storeResponseId,
          },
        },
      },
      data: {
        ...found,
        ...(firstRepliedAt ? {} : facts),
        replyCheckedAt: new Date(),
      },
    });
    if (count === 0) return false;
    if (firstRepliedAt) {
      await tx.review.updateMany({
        where: { id, appId, score },
        data: facts,
      });
    }
    if (reply) {
      await tx.reviewReply.updateMany({
        where: { reviewId: id },
        data: reply,
      });
    }
    return true;
  });
}
