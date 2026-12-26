import { KeywordComparisonRow } from '@asobeast/shared';
import { addDays, utcToday } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';

const RECENT_CHECK_DAYS = 14;
const GAP_COMPETITOR_TOP = 10;
const GAP_PRIMARY_WORSE_THAN = 30;

export function positionKey(appId: string, keywordId: string): string {
  return `${appId}:${keywordId}`;
}

interface OlderCheck {
  keywordId: string;
  position: number | null;
}

async function recentPositions(
  prisma: PrismaService,
  appIds: string[],
  keywordIds: string[],
  from: Date,
): Promise<Map<string, number | null>> {
  const rankings = await prisma.keywordRanking.findMany({
    where: {
      appId: { in: appIds },
      keywordId: { in: keywordIds },
      date: { gte: from },
    },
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

function lastChecksBefore(
  prisma: PrismaService,
  appId: string,
  keywordIds: string[],
  before: Date,
): Promise<OlderCheck[]> {
  return prisma.$queryRaw<OlderCheck[]>`
    SELECT DISTINCT ON ("keywordId") "keywordId", "position"
    FROM "KeywordRanking"
    WHERE "appId" = ${appId}
      AND "keywordId" = ANY(${keywordIds}::text[])
      AND "date" < ${before}::date
    ORDER BY "keywordId", "date" DESC`;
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
  const latest = await recentPositions(prisma, appIds, keywordIds, recentFrom);
  for (const appId of appIds) {
    const missed = keywordIds.filter(
      (keywordId) => !latest.has(positionKey(appId, keywordId)),
    );
    if (missed.length === 0) continue;
    const older = await lastChecksBefore(prisma, appId, missed, recentFrom);
    for (const { keywordId, position } of older) {
      latest.set(positionKey(appId, keywordId), position);
    }
  }
  return latest;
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
