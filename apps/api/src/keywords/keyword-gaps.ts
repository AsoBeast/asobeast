import { Prisma } from '@prisma/client';
import { KeywordComparisonRow } from '@asobeast/shared';
import { addDays, utcToday } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';

const RECENT_CHECK_DAYS = 14;
const GAP_COMPETITOR_TOP = 10;
const GAP_PRIMARY_WORSE_THAN = 30;

export function positionKey(appId: string, keywordId: string): string {
  return `${appId}:${keywordId}`;
}

interface NewestCheck {
  keywordId: string;
  position: number | null;
}

function newestOf(
  prisma: PrismaService,
  appId: string,
  keywordIds: string[],
  days: Prisma.Sql,
): Promise<NewestCheck[]> {
  return prisma.$queryRaw<NewestCheck[]>`
    SELECT DISTINCT ON ("keywordId") "keywordId", "position"
    FROM "KeywordRanking"
    WHERE "appId" = ${appId}
      AND "keywordId" = ANY(${keywordIds}::text[])
      AND ${days}
    ORDER BY "keywordId", "date" DESC`;
}

async function newestChecksOf(
  prisma: PrismaService,
  appId: string,
  keywordIds: string[],
): Promise<NewestCheck[]> {
  const from = addDays(utcToday(), -RECENT_CHECK_DAYS);
  const recent = await newestOf(
    prisma,
    appId,
    keywordIds,
    Prisma.sql`"date" >= ${from}::date`,
  );
  const checked = new Set(recent.map(({ keywordId }) => keywordId));
  const missed = keywordIds.filter((keywordId) => !checked.has(keywordId));
  if (missed.length === 0) return recent;
  const older = await newestOf(
    prisma,
    appId,
    missed,
    Prisma.sql`"date" < ${from}::date`,
  );
  return [...recent, ...older];
}

export async function latestPositions(
  prisma: PrismaService,
  appIds: string[],
  keywordIds: string[],
): Promise<Map<string, number | null>> {
  const latest = new Map<string, number | null>();
  if (keywordIds.length === 0) return latest;
  for (const appId of appIds) {
    const checks = await newestChecksOf(prisma, appId, keywordIds);
    for (const { keywordId, position } of checks) {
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
