import { Prisma } from '@prisma/client';
import { DAY_MS, toDateKey } from '../analytics/days';
import type { PrismaService } from '../prisma/prisma.service';

type Client = Prisma.TransactionClient | PrismaService;

export interface DayCheck {
  date: Date;
  position: number | null;
  depth: number;
  resultCount: number | null;
}

export interface HistoryWindow {
  from: Date;
  to?: Date;
}

interface CheckColumns {
  days: number[];
  positions: (number | null)[];
  depths: number[];
  resultCounts: (number | null)[];
}

interface HistoryRow {
  keywordId: string;
  checks: CheckColumns;
}

const checksOf = (columns: CheckColumns): DayCheck[] =>
  columns.days.map((day, index) => ({
    date: new Date(day * DAY_MS),
    position: columns.positions[index],
    depth: columns.depths[index],
    resultCount: columns.resultCounts[index],
  }));

export async function checkHistories(
  client: Client,
  appId: string,
  keywordIds: readonly string[],
  { from, to }: HistoryWindow,
): Promise<Map<string, DayCheck[]>> {
  if (keywordIds.length === 0) return new Map();
  const until = to
    ? Prisma.sql`AND date <= ${toDateKey(to)}::date`
    : Prisma.empty;
  const rows = await client.$queryRaw<HistoryRow[]>`
    SELECT "keywordId",
      json_build_object(
        'days', array_agg(date - DATE '1970-01-01' ORDER BY date DESC),
        'positions', array_agg(position ORDER BY date DESC),
        'depths', array_agg(depth ORDER BY date DESC),
        'resultCounts', array_agg("resultCount" ORDER BY date DESC)
      ) AS checks
    FROM "KeywordRanking"
    WHERE "appId" = ${appId}
      AND "keywordId" = ANY(${[...new Set(keywordIds)]}::text[])
      AND date >= ${toDateKey(from)}::date
      ${until}
    GROUP BY "keywordId"`;
  return new Map(rows.map((row) => [row.keywordId, checksOf(row.checks)]));
}
