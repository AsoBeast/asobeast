import { PrismaService } from '../prisma/prisma.service';
import { eventFactsOf } from './action-event-facts';

export async function loadRepliedNamedReviews(
  prisma: PrismaService,
  appIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const answered = await prisma.actionItem.findMany({
    where: {
      appId: { in: [...appIds] },
      rule: 'reviews.reply_negative',
      status: 'DONE',
      verifiedAt: null,
    },
    select: { evidence: true },
  });
  const named = answered.flatMap(
    ({ evidence }) => eventFactsOf(evidence).sampleReviewIds,
  );
  if (named.length === 0) return new Set();
  const replied = await prisma.review.findMany({
    where: { id: { in: named }, repliedAt: { not: null } },
    select: { id: true },
  });
  return new Set(replied.map(({ id }) => id));
}
