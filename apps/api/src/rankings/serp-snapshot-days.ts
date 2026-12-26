import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SerpSnapshotDay } from './serp-movers';
import { topTenDays } from './top-ten';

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
  const rows = await prisma.$queryRaw<SnapshotDayRow[]>(
    topTenDays(
      keywordIds,
      { from },
      Prisma.sql`array_agg(position ORDER BY position) AS positions,
        array_agg("storeAppId" ORDER BY position) AS apps,
        array_agg(title ORDER BY position) AS titles`,
    ),
  );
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
