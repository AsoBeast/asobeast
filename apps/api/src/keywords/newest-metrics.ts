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

export async function newestMetrics(
  client: Client,
  keywordIds: readonly string[],
): Promise<Map<string, NewestMetric>> {
  if (keywordIds.length === 0) return new Map();
  const ids = [...new Set(keywordIds)];
  const rows = await client.$queryRaw<NewestMetricRow[]>`
    SELECT k.id AS "keywordId", m.traffic, m.difficulty, m.date,
      m."scoringSource", m."formulaVersion", m.confidence, m."capturedAt",
      m.stats
    FROM unnest(${ids}::text[]) AS k(id)
    CROSS JOIN LATERAL (
      SELECT traffic, difficulty, date, "scoringSource", "formulaVersion",
        confidence, "capturedAt", stats
      FROM "KeywordMetric"
      WHERE "keywordId" = k.id
      ORDER BY date DESC
      LIMIT 1
    ) m
  `;
  return new Map(rows.map(({ keywordId, ...metric }) => [keywordId, metric]));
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
