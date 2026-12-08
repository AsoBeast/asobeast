import { Prisma } from '@prisma/client';
import { SERP_DEPTH } from '@asobeast/shared';
import { toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';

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
  const rows = await prisma.$queryRaw<TopTenRow[]>`
    SELECT "keywordId", to_char(date, 'YYYY-MM-DD') AS day,
      array_agg("storeAppId" ORDER BY position) AS apps,
      max("createdAt") AS "capturedAt"
    FROM "SerpEntry"
    WHERE "keywordId" = ANY(${[...keywordIds]})
      AND date BETWEEN ${toDateKey(from)}::date AND ${toDateKey(to)}::date
      AND position <= ${SERP_DEPTH}
    GROUP BY "keywordId", date`;
  const lists = new Map<string, KeywordDays>();
  for (const { keywordId, day, apps, capturedAt } of rows) {
    const days = lists.get(keywordId) ?? new Map<string, DayList>();
    lists.set(keywordId, days);
    days.set(day, { apps, capturedAt });
  }
  return lists;
}
