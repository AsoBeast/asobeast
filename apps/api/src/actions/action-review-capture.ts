import { PrismaService } from '../prisma/prisma.service';

export async function loadReviewCaptureStarts(
  prisma: PrismaService,
  appIds: readonly string[],
): Promise<Map<string, Date>> {
  const rows = await prisma.review.groupBy({
    by: ['appId'],
    where: { appId: { in: [...appIds] } },
    _min: { createdAt: true },
  });
  return new Map(
    rows.flatMap(({ appId, _min }) =>
      _min.createdAt === null ? [] : [[appId, _min.createdAt] as const],
    ),
  );
}
