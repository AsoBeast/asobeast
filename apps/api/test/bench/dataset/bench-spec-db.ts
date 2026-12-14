import { assertBenchDatabase } from '../bench-database';
import { type BenchSql, openBenchSql } from './bench-sql';

export const SPEC_ANCHOR = '2026-12-13';

export function openSpecSql(): Promise<BenchSql> {
  return openBenchSql(
    assertBenchDatabase(process.env.DATABASE_URL),
    SPEC_ANCHOR,
    undefined,
    { log: () => undefined },
  );
}

export async function countRows(sql: BenchSql, table: string): Promise<number> {
  const { rows } = await sql.client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM "${table}"`,
  );
  return rows[0].n;
}

export async function truncateBench(sql: BenchSql): Promise<void> {
  await sql.client.query(
    'TRUNCATE "Workspace", "Keyword", "ChartCapture", "ShelfEntry", "ShelfRead", "DailyRun", "SearchTermPopularity", "SearchSourceEpoch" RESTART IDENTITY CASCADE',
  );
}

export async function firstRow<T>(
  sql: BenchSql,
  text: string,
  params: unknown[] = [],
): Promise<T> {
  const { rows } = await sql.client.query<T & Record<string, unknown>>(
    text,
    params,
  );
  return rows[0];
}

export async function allRows<T>(
  sql: BenchSql,
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const { rows } = await sql.client.query<T & Record<string, unknown>>(
    text,
    params,
  );
  return rows;
}
