import { SERP_DEPTH } from '@asobeast/shared';
import { Prisma } from '@prisma/client';
import { toDateKey } from '../analytics/days';
import type { PrismaService } from '../prisma/prisma.service';
import { eachKeyword } from '../rankings/each-keyword';
import type { DiscoveryRow } from './discovery';

export interface DiscoveryKeyword {
  id: string;
  text: string;
  country: string;
}

type FoundApp = Omit<DiscoveryRow, 'country' | 'keywordText' | 'newestIcon'> & {
  keywordId: string;
  newestIconUrl: string | null;
  newestIconDate: Date | null;
};

const newest = (column: Prisma.Sql) =>
  Prisma.sql`(array_agg(${column} ORDER BY date DESC, position))[1]`;

export async function loadDiscoveryRows(
  prisma: PrismaService,
  keywords: readonly DiscoveryKeyword[],
  since: Date,
  known: readonly string[],
): Promise<DiscoveryRow[]> {
  if (keywords.length === 0) return [];
  const keywordById = new Map(keywords.map((keyword) => [keyword.id, keyword]));
  const rows = await prisma.$queryRaw<FoundApp[]>(
    eachKeyword(
      [...keywordById.keys()],
      Prisma.sql`
        SELECT "storeAppId",
          ${newest(Prisma.sql`title`)} AS title,
          ${newest(Prisma.sql`developer`)} AS developer,
          ${newest(Prisma.sql`"iconUrl"`)} AS "iconUrl",
          ${newest(Prisma.sql`"ratingAvg"`)} AS "ratingAvg",
          ${newest(Prisma.sql`"ratingCount"`)} AS "ratingCount",
          max(date) AS date,
          count(*)::int AS appearances,
          sum(position)::int AS "positionSum",
          min(position) AS "bestPosition",
          (array_agg("iconUrl" ORDER BY date DESC, position)
            FILTER (WHERE "iconUrl" <> ''))[1] AS "newestIconUrl",
          max(date) FILTER (WHERE "iconUrl" <> '') AS "newestIconDate"
        FROM "SerpEntry"
        WHERE "keywordId" = listed.id
          AND date >= ${toDateKey(since)}::date
          AND position <= ${SERP_DEPTH}
          AND "storeAppId" <> ALL(${[...known]}::text[])
        GROUP BY "storeAppId"`,
    ),
  );
  return rows.flatMap(
    ({ keywordId, newestIconUrl, newestIconDate, ...found }) => {
      const keyword = keywordById.get(keywordId);
      if (!keyword) return [];
      return [
        {
          ...found,
          country: keyword.country,
          keywordText: keyword.text,
          newestIcon:
            newestIconUrl && newestIconDate
              ? { url: newestIconUrl, date: newestIconDate }
              : null,
        },
      ];
    },
  );
}
