import { SERP_DEPTH } from '@asobeast/shared';
import { toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { SerpSnapshotDay } from '../rankings/serp-movers';

interface SnapshotDayRow {
  keywordId: string;
  day: string;
  positions: number[];
  apps: string[];
  titles: string[];
}

export async function loadSerpSnapshotDays(
  prisma: PrismaService,
  keywordIds: string[],
  from: Date,
): Promise<Map<string, SerpSnapshotDay[]>> {
  const byKeyword = new Map<string, SerpSnapshotDay[]>();
  if (keywordIds.length === 0) return byKeyword;
  const rows = await prisma.$queryRaw<SnapshotDayRow[]>`
    SELECT "keywordId", to_char(date, 'YYYY-MM-DD') AS day,
      array_agg(position ORDER BY position) AS positions,
      array_agg("storeAppId" ORDER BY position) AS apps,
      array_agg(title ORDER BY position) AS titles
    FROM "SerpEntry"
    WHERE "keywordId" = ANY(${keywordIds}::text[])
      AND date >= ${toDateKey(from)}::date
      AND position <= ${SERP_DEPTH}
    GROUP BY "keywordId", date
    ORDER BY "keywordId", date`;
  for (const { keywordId, day, positions, apps, titles } of rows) {
    const days = byKeyword.get(keywordId) ?? [];
    byKeyword.set(keywordId, days);
    days.push({
      date: day,
      entries: positions.map((position, index) => ({
        position,
        storeAppId: apps[index],
        title: titles[index],
      })),
    });
  }
  return byKeyword;
}
