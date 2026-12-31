import { KeywordComparison } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { isGap, sortComparison, uncheckedApps } from './keyword-gaps';
import { latestChecks } from './latest-checks';
import { newestScores } from './newest-metrics';

export interface CheckedComparison {
  comparison: KeywordComparison;
  checkedOn: ReadonlyMap<string, string>;
}

export async function checkedComparison(
  prisma: PrismaService,
  appId: string,
): Promise<CheckedComparison> {
  const competitors = await prisma.app.findMany({
    where: { primaryAppId: appId },
    select: { id: true, name: true },
    orderBy: { createdAt: 'asc' },
  });
  const tracked = await prisma.trackedKeyword.findMany({
    where: { appId, active: true },
    orderBy: { createdAt: 'asc' },
    select: {
      keywordId: true,
      keyword: { select: { text: true, country: true } },
    },
  });

  const appIds = [appId, ...competitors.map((competitor) => competitor.id)];
  const keywordIds = tracked.map((row) => row.keywordId);
  const scores = await newestScores(prisma, keywordIds);
  const latest = await latestChecks(prisma, appIds, keywordIds);
  const positionOf = (id: string, keywordId: string): number | null =>
    latest.get(id)?.get(keywordId)?.position ?? null;

  const rows = tracked.map(({ keywordId, keyword }) => {
    const you = positionOf(appId, keywordId);
    const positions: Record<string, number | null> = {};
    for (const { id } of competitors) {
      positions[id] = positionOf(id, keywordId);
    }
    const score = scores.get(keywordId);
    return {
      keywordId,
      text: keyword.text,
      country: keyword.country,
      traffic: score?.traffic ?? null,
      difficulty: score?.difficulty ?? null,
      you,
      positions,
      gap: isGap(you, positions),
      unchecked: uncheckedApps(latest, appIds, keywordId),
    };
  });

  return {
    comparison: { competitors, rows: sortComparison(rows) },
    checkedOn: new Map(
      [...(latest.get(appId) ?? [])].map(([keywordId, { day }]) => [
        keywordId,
        day,
      ]),
    ),
  };
}
