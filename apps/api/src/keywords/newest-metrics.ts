import { type KeywordMetric, Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

type Client = Prisma.TransactionClient | PrismaService;

export type NewestMetric = Pick<
  KeywordMetric,
  | 'traffic'
  | 'difficulty'
  | 'date'
  | 'scoringSource'
  | 'formulaVersion'
  | 'confidence'
  | 'capturedAt'
  | 'stats'
>;

type NewestMetricRow = NewestMetric & { keywordId: string };

type NewestScore = Pick<KeywordMetric, 'keywordId' | 'traffic' | 'difficulty'>;

const newestRead = (
  keywordIds: readonly string[],
  columns: Prisma.Sql,
): Prisma.Sql => Prisma.sql`
  SELECT k.id AS "keywordId", m.*
  FROM unnest(${[...new Set(keywordIds)]}::text[]) AS k(id)
  CROSS JOIN LATERAL (
    SELECT ${columns}
    FROM "KeywordMetric"
    WHERE "keywordId" = k.id
    ORDER BY date DESC
    LIMIT 1
  ) m`;

export async function newestMetrics(
  client: Client,
  keywordIds: readonly string[],
): Promise<Map<string, NewestMetric>> {
  if (keywordIds.length === 0) return new Map();
  const rows = await client.$queryRaw<NewestMetricRow[]>(
    newestRead(
      keywordIds,
      Prisma.sql`traffic, difficulty, date, "scoringSource", "formulaVersion",
        confidence, "capturedAt", stats`,
    ),
  );
  return new Map(rows.map(({ keywordId, ...metric }) => [keywordId, metric]));
}

export async function newestScores(
  client: Client,
  keywordIds: readonly string[],
): Promise<Map<string, NewestScore>> {
  if (keywordIds.length === 0) return new Map();
  const rows = await client.$queryRaw<NewestScore[]>(
    newestRead(keywordIds, Prisma.sql`traffic, difficulty`),
  );
  return new Map(rows.map((row) => [row.keywordId, row]));
}

export async function withNewestMetrics<
  Row extends { keywordId: string; keyword: object },
>(
  client: Client,
  rows: readonly Row[],
): Promise<
  Array<Row & { keyword: Row['keyword'] & { metrics: NewestMetric[] } }>
> {
  const newest = await newestMetrics(
    client,
    rows.map((row) => row.keywordId),
  );
  return rows.map((row) => {
    const metric = newest.get(row.keywordId);
    return {
      ...row,
      keyword: { ...row.keyword, metrics: metric ? [metric] : [] },
    };
  });
}
