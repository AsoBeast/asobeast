import { PrismaService } from '../prisma/prisma.service';
import { toDateKey } from '../rankings/rankings.support';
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

export async function recentChecks(
  prisma: PrismaService,
  appIds: readonly string[],
  keywordIds: readonly string[],
  since: string,
): Promise<DepthChecks> {
  if (keywordIds.length === 0 || appIds.length < 2) return new Map();
  const rows = await prisma.keywordRanking.findMany({
    where: {
      appId: { in: [...appIds] },
      keywordId: { in: [...keywordIds] },
      date: { gte: new Date(`${since}T00:00:00.000Z`) },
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
  return groupChecks(rows);
}

export interface SeriesRead {
  appId: string;
  rivalIds: readonly string[];
  keywordIds: readonly string[];
  through: string;
  perSeries: number;
}

export async function newestChecks(
  prisma: PrismaService,
  { appId, rivalIds, keywordIds, through, perSeries }: SeriesRead,
): Promise<DepthChecks> {
  if (keywordIds.length === 0 || rivalIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<RankingCheckRow[]>`
    WITH series AS (
      SELECT ranking."appId", ranking."keywordId", ranking.date,
        ranking.position, ranking.depth, ranking."resultCount"
      FROM unnest(${[appId, ...rivalIds]}::text[]) AS app(id)
      CROSS JOIN unnest(${[...keywordIds]}::text[]) AS keyword(id)
      CROSS JOIN LATERAL (
        SELECT "appId", "keywordId", date, position, depth, "resultCount"
        FROM "KeywordRanking"
        WHERE "appId" = app.id AND "keywordId" = keyword.id
          AND date <= ${through}::date
        ORDER BY date DESC
        LIMIT ${perSeries}
      ) AS ranking
    )
    SELECT * FROM series
    UNION
    SELECT rival."appId", rival."keywordId", rival.date,
      rival.position, rival.depth, rival."resultCount"
    FROM series AS own
    JOIN "KeywordRanking" AS rival
      ON rival."keywordId" = own."keywordId" AND rival.date = own.date
    WHERE own."appId" = ${appId}
      AND rival."appId" = ANY(${[...rivalIds]}::text[])
    ORDER BY date DESC`;
  return groupChecks(rows);
}
