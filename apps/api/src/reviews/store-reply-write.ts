import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

export interface ReadReplyRow {
  id: string;
  repliedAt: Date | null;
  reply: { postedAt: Date | null; storeResponseId: string | null } | null;
}

export interface ReadReplyWrite {
  review?: Prisma.ReviewUpdateManyMutationInput;
  reply?: Prisma.ReviewReplyUncheckedUpdateManyInput;
}

export function writeReadReply(
  prisma: PrismaService,
  appId: string,
  { id, repliedAt, reply: read }: ReadReplyRow,
  { review, reply }: ReadReplyWrite,
): Promise<boolean> {
  return prisma.withTransaction(async (tx) => {
    const { count } = await tx.review.updateMany({
      where: {
        id,
        appId,
        repliedAt,
        reply: {
          is: read && {
            postedAt: read.postedAt,
            storeResponseId: read.storeResponseId,
          },
        },
      },
      data: { ...review, replyCheckedAt: new Date() },
    });
    if (count === 0) return false;
    if (reply) {
      await tx.reviewReply.updateMany({
        where: { reviewId: id },
        data: reply,
      });
    }
    return true;
  });
}
