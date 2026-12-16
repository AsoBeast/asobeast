import { KeywordComparisonRow } from '@asobeast/shared';
import { Prisma } from '@prisma/client';
import { addDays, utcToday } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';

const RECENT_CHECK_DAYS = 14;
const GAP_COMPETITOR_TOP = 10;
const GAP_PRIMARY_WORSE_THAN = 30;

export function positionKey(appId: string, keywordId: string): string {
  return `${appId}:${keywordId}`;
}

async function newestPositions(
  prisma: PrismaService,
  where: Prisma.KeywordRankingWhereInput,
): Promise<Map<string, number | null>> {
  const rankings = await prisma.keywordRanking.findMany({
    where,
    orderBy: { date: 'desc' },
    select: { appId: true, keywordId: true, position: true },
  });
  const newest = new Map<string, number | null>();
  for (const ranking of rankings) {
    const key = positionKey(ranking.appId, ranking.keywordId);
    if (!newest.has(key)) {
      newest.set(key, ranking.position);
    }
  }
  return newest;
}

export async function latestPositions(
  prisma: PrismaService,
  appIds: string[],
  keywordIds: string[],
): Promise<Map<string, number | null>> {
  if (keywordIds.length === 0) {
    return new Map();
  }
  const recentFrom = addDays(utcToday(), -RECENT_CHECK_DAYS);
  const latest = await newestPositions(prisma, {
    appId: { in: appIds },
    keywordId: { in: keywordIds },
    date: { gte: recentFrom },
  });
  const missing = keywordIds.flatMap((keywordId) =>
    uncheckedApps(latest, appIds, keywordId).map((appId) => ({
      appId,
      keywordId,
    })),
  );
  if (missing.length === 0) {
    return latest;
  }
  const older = await newestPositions(prisma, {
    appId: { in: [...new Set(missing.map(({ appId }) => appId))] },
    keywordId: { in: [...new Set(missing.map(({ keywordId }) => keywordId))] },
    date: { lt: recentFrom },
  });
  return new Map([...older, ...latest]);
}

export function isGap(
  you: number | null,
  positions: Record<string, number | null>,
): boolean {
  const primaryWeak = you === null || you > GAP_PRIMARY_WORSE_THAN;
  if (!primaryWeak) {
    return false;
  }
  return Object.values(positions).some(
    (position) => position !== null && position <= GAP_COMPETITOR_TOP,
  );
}

export function sortComparison(
  rows: KeywordComparisonRow[],
): KeywordComparisonRow[] {
  return [...rows].sort((a, b) => {
    if (a.gap !== b.gap) {
      return a.gap ? -1 : 1;
    }
    return (b.traffic ?? 0) - (a.traffic ?? 0);
  });
}

export function uncheckedApps(
  latest: ReadonlyMap<string, number | null>,
  appIds: readonly string[],
  keywordId: string,
): string[] {
  return appIds.filter((appId) => !latest.has(positionKey(appId, keywordId)));
}
