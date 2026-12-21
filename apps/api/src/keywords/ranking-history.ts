import { type KeywordRanking, Prisma } from '@prisma/client';
import { addDays, utcToday } from '../analytics/days';
import type { PrismaService } from '../prisma/prisma.service';

type Client = Prisma.TransactionClient | PrismaService;

export const RANKING_HISTORY_LIMIT = 60;

export type HistoryCheck = Pick<
  KeywordRanking,
  'position' | 'date' | 'depth' | 'resultCount'
>;

type HistoryRow = HistoryCheck & { keywordId: string };

function groupNewestFirst(
  rows: readonly HistoryRow[],
): Map<string, HistoryCheck[]> {
  const byKeyword = new Map<string, HistoryCheck[]>();
  for (const { keywordId, ...check } of rows) {
    const checks = byKeyword.get(keywordId) ?? [];
    checks.push(check);
    byKeyword.set(keywordId, checks);
  }
  return byKeyword;
}

function recentChecks(
  client: Client,
  appId: string,
  keywordIds: string[],
  since: Date,
): Promise<HistoryRow[]> {
  return client.keywordRanking.findMany({
    where: { appId, keywordId: { in: keywordIds }, date: { gte: since } },
    orderBy: { date: 'desc' },
    select: {
      keywordId: true,
      position: true,
      date: true,
      depth: true,
      resultCount: true,
    },
  });
}

function newestChecksBefore(
  client: Client,
  appId: string,
  keywordIds: string[],
  before: Date,
): Promise<HistoryRow[]> {
  return client.$queryRaw<HistoryRow[]>`
    SELECT "keywordId", position, date, depth, "resultCount"
    FROM (
      SELECT "keywordId", position, date, depth, "resultCount",
        row_number() OVER (PARTITION BY "keywordId" ORDER BY date DESC) AS nth
      FROM "KeywordRanking"
      WHERE "appId" = ${appId}
        AND "keywordId" = ANY(${keywordIds}::text[])
        AND date < ${before}::date
    ) numbered
    WHERE nth <= ${RANKING_HISTORY_LIMIT}
    ORDER BY date DESC`;
}

export async function rankingHistories(
  client: Client,
  appId: string,
  keywordIds: readonly string[],
): Promise<Map<string, HistoryCheck[]>> {
  const ids = [...new Set(keywordIds)];
  if (ids.length === 0) return new Map();
  const since = addDays(utcToday(), -RANKING_HISTORY_LIMIT);
  const histories = groupNewestFirst(
    await recentChecks(client, appId, ids, since),
  );
  const short = ids.filter(
    (id) => (histories.get(id)?.length ?? 0) < RANKING_HISTORY_LIMIT,
  );
  if (short.length > 0) {
    const older = groupNewestFirst(
      await newestChecksBefore(client, appId, short, since),
    );
    for (const [keywordId, checks] of older) {
      histories.set(keywordId, [
        ...(histories.get(keywordId) ?? []),
        ...checks,
      ]);
    }
  }
  for (const [keywordId, checks] of histories) {
    histories.set(keywordId, checks.slice(0, RANKING_HISTORY_LIMIT));
  }
  return histories;
}

export async function withRankingHistories<
  Row extends { keywordId: string; keyword: object },
>(
  client: Client,
  appId: string,
  rows: readonly Row[],
): Promise<
  Array<Row & { keyword: Row['keyword'] & { rankings: HistoryCheck[] } }>
> {
  const histories = await rankingHistories(
    client,
    appId,
    rows.map((row) => row.keywordId),
  );
  return rows.map((row) => ({
    ...row,
    keyword: { ...row.keyword, rankings: histories.get(row.keywordId) ?? [] },
  }));
}
