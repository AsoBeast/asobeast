import { addUtcDays } from '@asobeast/shared';
import { addDays, DAY_MS } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import {
  checkHistories,
  type DayCheck,
  type HistoryWindow,
} from '../rankings/check-histories';
import { dayChecks, dayReads, newestDayFirst } from '../rankings/day-checks';
import { toDateKey, utcDay } from '../rankings/rankings.support';
import type { RecentChecks } from './competitor-gap-lists';
import { Check } from './competitor-threats';

export interface DepthCheck extends Check {
  depth: number;
  resultCount: number | null;
}

export type DepthChecks = ReadonlyMap<
  string,
  ReadonlyMap<string, readonly DepthCheck[]>
>;

type Gathered<T> = Map<string, Map<string, T[]>>;
type GatheredChecks = Gathered<DepthCheck>;

const depthCheck = ({
  date,
  position,
  depth,
  resultCount,
}: DayCheck): DepthCheck => ({
  date: toDateKey(date),
  position,
  depth,
  resultCount,
});

function seriesOf<T>(
  checks: Gathered<T>,
  keywordId: string,
  appId: string,
): T[] {
  const byApp = checks.get(keywordId) ?? new Map<string, T[]>();
  const series = byApp.get(appId) ?? [];
  checks.set(keywordId, byApp.set(appId, series));
  return series;
}

async function checksWithin(
  prisma: PrismaService,
  appIds: readonly string[],
  keywordIds: readonly string[],
  window: HistoryWindow,
): Promise<GatheredChecks> {
  const checks: GatheredChecks = new Map();
  for (const appId of appIds) {
    const histories = await checkHistories(prisma, appId, keywordIds, window);
    for (const [keywordId, history] of histories) {
      seriesOf(checks, keywordId, appId).push(...history.map(depthCheck));
    }
  }
  return checks;
}

export interface RecentRead {
  appIds: readonly string[];
  keywordIds: readonly string[];
  since: string;
  today: string;
}

const daysNewestFirst = ({ since, today }: RecentRead): Date[] => {
  const newest = utcDay(addUtcDays(today, 1));
  const count = (newest.getTime() - utcDay(since).getTime()) / DAY_MS + 1;
  return Array.from({ length: count }, (_, day) => addDays(newest, -day));
};

export async function recentChecks(
  prisma: PrismaService,
  read: RecentRead,
): Promise<RecentChecks> {
  const checks = new Map<string, Map<string, Check[]>>();
  const { appIds, keywordIds } = read;
  if (keywordIds.length === 0 || appIds.length < 2) return checks;
  for (const days of dayReads(appIds, daysNewestFirst(read))) {
    const found = await dayChecks(prisma, { ...days, keywordIds });
    for (const { appId, date, ...columns } of newestDayFirst(found)) {
      const day = toDateKey(date);
      columns.keywordIds.forEach((keywordId, index) =>
        seriesOf(checks, keywordId, appId).push({
          date: day,
          position: columns.positions[index],
        }),
      );
    }
  }
  return checks;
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
  const checks = await checksWithin(prisma, [appId, ...rivalIds], keywordIds, {
    from: utcDay(from),
    to: utcDay(through),
  });
  for (const gap of seriesGaps(checks, read)) {
    for (const row of await newestChecksBefore(prisma, read, gap, from)) {
      seriesOf(checks, row.keywordId, row.appId).push(depthCheck(row));
    }
  }
  return checks;
}

type OlderCheck = DayCheck & { appId: string; keywordId: string };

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
): Promise<OlderCheck[]> {
  return prisma.$queryRaw<OlderCheck[]>`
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
