import { Prisma } from '@prisma/client';
import { SERP_DEPTH } from '@asobeast/shared';
import { toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { eachKeyword } from './each-keyword';

export const TOP_TEN_ROWS = {
  position: { lte: SERP_DEPTH },
} as const satisfies Prisma.SerpEntryWhereInput;

export const topTenOf = <T extends { position: number }>(
  entries: readonly T[],
): T[] => entries.filter((entry) => entry.position <= SERP_DEPTH);

export interface DayList {
  apps: string[];
  capturedAt: Date;
}

export type KeywordDays = Map<string, DayList>;

interface TopTenWindow {
  from: Date;
  to?: Date;
}

export const topTenDays = (
  keywordIds: readonly string[],
  { from, to }: TopTenWindow,
  columns: Prisma.Sql,
): Prisma.Sql =>
  eachKeyword(
    keywordIds,
    Prisma.sql`
      SELECT to_char(date, 'YYYY-MM-DD') AS day, ${columns}
      FROM "SerpEntry"
      WHERE "keywordId" = listed.id
        AND date >= ${toDateKey(from)}::date
        ${to ? Prisma.sql`AND date <= ${toDateKey(to)}::date` : Prisma.empty}
        AND position <= ${SERP_DEPTH}
      GROUP BY date
      ORDER BY date`,
  );

interface TopTenRow {
  keywordId: string;
  day: string;
  apps: string[];
  capturedAt: Date;
}

export async function loadTopTens(
  prisma: PrismaService,
  keywordIds: readonly string[],
  from: Date,
  to: Date,
): Promise<Map<string, KeywordDays>> {
  if (keywordIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<TopTenRow[]>(
    topTenDays(
      keywordIds,
      { from, to },
      Prisma.sql`array_agg("storeAppId" ORDER BY position) AS apps,
        max("createdAt") AS "capturedAt"`,
    ),
  );
  const lists = new Map<string, KeywordDays>();
  for (const { keywordId, day, apps, capturedAt } of rows) {
    const days = lists.get(keywordId) ?? new Map<string, DayList>();
    lists.set(keywordId, days);
    days.set(day, { apps, capturedAt });
  }
  return lists;
}
