import { addUtcDays } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { toDateKey, utcDay } from '../rankings/rankings.support';
import { Check } from './competitor-threats';

export interface RankingCheckRow {
  appId: string;
  keywordId: string;
  date: Date;
  position: number | null;
  depth: number;
  resultCount: number | null;
}

export interface DepthCheck extends Check {
  depth: number;
  resultCount: number | null;
}

export type DepthChecks = ReadonlyMap<
  string,
  ReadonlyMap<string, readonly DepthCheck[]>
>;

export function groupChecks(rows: readonly RankingCheckRow[]): DepthChecks {
  const byKeyword = new Map<string, Map<string, DepthCheck[]>>();
  for (const row of rows) {
    const byApp =
      byKeyword.get(row.keywordId) ?? new Map<string, DepthCheck[]>();
    const checks = byApp.get(row.appId) ?? [];
    checks.push({
      date: toDateKey(row.date),
      position: row.position,
      depth: row.depth,
      resultCount: row.resultCount,
    });
    byApp.set(row.appId, checks);
    byKeyword.set(row.keywordId, byApp);
  }
  return byKeyword;
}

function checksBetween(
  prisma: PrismaService,
  appIds: readonly string[],
  keywordIds: readonly string[],
  since: string,
  through?: string,
): Promise<RankingCheckRow[]> {
  return prisma.keywordRanking.findMany({
    where: {
      appId: { in: [...appIds] },
      keywordId: { in: [...keywordIds] },
      date: {
        gte: utcDay(since),
        ...(through !== undefined && { lte: utcDay(through) }),
      },
    },
    orderBy: { date: 'desc' },
    select: {
      appId: true,
      keywordId: true,
      date: true,
      position: true,
      depth: true,
      resultCount: true,
    },
  });
}

export async function recentChecks(
  prisma: PrismaService,
  appIds: readonly string[],
  keywordIds: readonly string[],
  since: string,
): Promise<DepthChecks> {
  if (keywordIds.length === 0 || appIds.length < 2) return new Map();
  return groupChecks(await checksBetween(prisma, appIds, keywordIds, since));
}

const SPARE_DAYS = 1;

export interface SeriesRead {
  appId: string;
  rivalIds: readonly string[];
  keywordIds: readonly string[];
  since: string;
  through: string;
  earlier: number;
}

export async function newestChecks(
  prisma: PrismaService,
  read: SeriesRead,
): Promise<DepthChecks> {
  const { appId, rivalIds, keywordIds, since, through, earlier } = read;
  if (keywordIds.length === 0 || rivalIds.length === 0) return new Map();
  const from = addUtcDays(since, -(earlier + SPARE_DAYS));
  const appIds = [appId, ...rivalIds];
  const rows = [await checksBetween(prisma, appIds, keywordIds, from, through)];
  for (const gap of seriesGaps(groupChecks(rows[0]), read)) {
    rows.push(await newestChecksBefore(prisma, read, gap, from));
  }
  return groupChecks(rows.flat());
}

interface SeriesGap {
  appIds: string[];
  keywordIds: string[];
}

function seriesGaps(
  checks: DepthChecks,
  { appId, rivalIds, since, earlier }: SeriesRead,
): SeriesGap[] {
  const isShort = (series: readonly DepthCheck[]): boolean =>
    series[0].date >= since &&
    series.filter(({ date }) => date < since).length < earlier;
  const ownKeywords: string[] = [];
  const rivalKeywords: string[] = [];
  const shortRivals = new Set<string>();
  for (const [keywordId, byApp] of checks) {
    const short = [...byApp]
      .filter(([, series]) => isShort(series))
      .map(([id]) => id);
    if (short.includes(appId)) {
      ownKeywords.push(keywordId);
    } else if (short.length > 0) {
      rivalKeywords.push(keywordId);
      short.forEach((id) => shortRivals.add(id));
    }
  }
  return [
    { appIds: [appId, ...rivalIds], keywordIds: ownKeywords },
    { appIds: [...shortRivals], keywordIds: rivalKeywords },
  ].filter((gap) => gap.keywordIds.length > 0);
}

function newestChecksBefore(
  prisma: PrismaService,
  { appId, earlier }: SeriesRead,
  { appIds, keywordIds }: SeriesGap,
  before: string,
): Promise<RankingCheckRow[]> {
  return prisma.$queryRaw<RankingCheckRow[]>`
    WITH numbered AS (
      SELECT "appId", "keywordId", date, position, depth, "resultCount",
        row_number() OVER (
          PARTITION BY "appId", "keywordId" ORDER BY date DESC
        ) AS nth
      FROM "KeywordRanking"
      WHERE "appId" = ANY(${appIds}::text[])
        AND "keywordId" = ANY(${keywordIds}::text[])
        AND date < ${before}::date
    ),
    marked AS (
      SELECT *, bool_or("appId" = ${appId} AND nth <= ${earlier}) OVER (
        PARTITION BY "keywordId", date
      ) AS "onOwnDay"
      FROM numbered
    )
    SELECT "appId", "keywordId", date, position, depth, "resultCount"
    FROM marked
    WHERE nth <= ${earlier} OR "onOwnDay"
    ORDER BY date DESC`;
}
