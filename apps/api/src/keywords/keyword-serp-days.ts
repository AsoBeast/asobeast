import { Prisma } from '@prisma/client';
import { addDays } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { topTenDays } from '../rankings/top-ten';

type Client = Prisma.TransactionClient | PrismaService;

const SERP_WINDOW_DAYS = 8;

export type SerpDays = Map<string, string[]>;

export type KeywordSerpDays = Map<string, SerpDays>;

interface SerpDayRow {
  keywordId: string;
  day: string;
  apps: string[];
}

async function newestFirstPlaceDay(
  prisma: Client,
  keywordIds: string[],
): Promise<Date | null> {
  const [newest] = await prisma.$queryRaw<{ date: Date | null }[]>`
    SELECT max(leader.date) AS date
    FROM unnest(${keywordIds}::text[]) AS keyword(id)
    CROSS JOIN LATERAL (
      SELECT date FROM "SerpEntry"
      WHERE "keywordId" = keyword.id AND position = 1
      ORDER BY date DESC
      LIMIT 1
    ) leader
  `;
  return newest?.date ?? null;
}

export async function loadSerpDays(
  prisma: Client,
  keywordIds: string[],
): Promise<KeywordSerpDays> {
  if (keywordIds.length === 0) {
    return new Map();
  }
  const latest = await newestFirstPlaceDay(prisma, keywordIds);
  if (!latest) {
    return new Map();
  }
  const rows = await prisma.$queryRaw<SerpDayRow[]>(
    topTenDays(
      keywordIds,
      { from: addDays(latest, -SERP_WINDOW_DAYS) },
      Prisma.sql`array_agg("storeAppId" ORDER BY position) AS apps`,
    ),
  );

  const byKeyword: KeywordSerpDays = new Map();
  for (const { keywordId, day, apps } of rows) {
    const days = byKeyword.get(keywordId) ?? new Map<string, string[]>();
    byKeyword.set(keywordId, days);
    days.set(day, apps);
  }
  return byKeyword;
}
