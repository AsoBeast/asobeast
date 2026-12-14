import type { Client } from 'pg';
import { BENCH_TABLES } from './expected-rows';
import type { BenchSize } from './sizes';

export interface BenchMeta {
  size: BenchSize;
  anchor: string;
  seed: number;
  stale: boolean;
  seededAt: string;
}

export type BenchLog = (line: string) => void;

export const BENCH_LOCK_APPLICATION = 'bench-lock';

const GLOBAL_TABLES = [
  'Workspace',
  'Keyword',
  'ChartCapture',
  'ShelfEntry',
  'ShelfRead',
  'DailyRun',
  'SearchTermPopularity',
  'SearchSourceEpoch',
  'StoreIndexDay',
];

export const stdoutLog: BenchLog = (line) => {
  process.stdout.write(`${line}\n`);
};

function quoted(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

export async function readBenchMeta(client: Client): Promise<BenchMeta | null> {
  const exists = await client.query<{ present: boolean }>(
    `SELECT to_regclass('bench.meta') IS NOT NULL AS present`,
  );
  if (!exists.rows[0].present) return null;
  const { rows } = await client.query<BenchMeta & Record<string, unknown>>(
    `SELECT size, anchor::text AS anchor, seed, stale,
       to_char(seeded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "seededAt"
     FROM bench.meta WHERE id = 1`,
  );
  return rows[0] ?? null;
}

export async function writeBenchMeta(
  client: Client,
  meta: BenchMeta,
): Promise<void> {
  await client.query('CREATE SCHEMA IF NOT EXISTS bench');
  await client.query(
    `CREATE TABLE IF NOT EXISTS bench.meta (id int PRIMARY KEY DEFAULT 1, size text, anchor date, seed int, stale boolean, seeded_at timestamptz)`,
  );
  await client.query(
    `INSERT INTO bench.meta (id, size, anchor, seed, stale, seeded_at)
     VALUES (1, $1, $2::date, $3, $4, $5::timestamptz)
     ON CONFLICT (id) DO UPDATE SET size = EXCLUDED.size, anchor = EXCLUDED.anchor,
       seed = EXCLUDED.seed, stale = EXCLUDED.stale, seeded_at = EXCLUDED.seeded_at`,
    [meta.size, meta.anchor, meta.seed, meta.stale, meta.seededAt],
  );
}

export async function clearBenchMeta(client: Client): Promise<void> {
  await client.query('DROP TABLE IF EXISTS bench.meta');
}

export async function disableAutovacuum(client: Client): Promise<void> {
  for (const table of BENCH_TABLES) {
    await client.query(
      `ALTER TABLE ${quoted(table)} SET (autovacuum_enabled = false, toast.autovacuum_enabled = false)`,
    );
  }
}

export async function clearStatistics(client: Client): Promise<void> {
  await client.query(
    `SELECT pg_clear_attribute_stats(schemaname, tablename, attname, inherited)
     FROM pg_stats WHERE schemaname = 'public' AND tablename = ANY($1)`,
    [[...BENCH_TABLES]],
  );
}

export async function truncateBenchTables(client: Client): Promise<void> {
  await client.query(
    `TRUNCATE ${GLOBAL_TABLES.map(quoted).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

export async function assertCleanBenchState(
  client: Client,
  log: BenchLog = stdoutLog,
): Promise<void> {
  const settings = await client.query<{ name: string }>(
    `SELECT d.datname AS name FROM pg_db_role_setting s
     JOIN pg_database d ON d.oid = s.setdatabase
     WHERE d.datname = current_database() AND s.setrole = 0 LIMIT 1`,
  );
  if (settings.rows.length > 0) {
    await client.query(
      `ALTER DATABASE ${quoted(settings.rows[0].name)} RESET ALL`,
    );
    log('reset database settings left by an earlier run');
  }
  const locks = await client.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
     WHERE application_name = $1 AND datname = current_database()
       AND pid <> pg_backend_pid()`,
    [BENCH_LOCK_APPLICATION],
  );
  if ((locks.rowCount ?? 0) > 0) {
    log(`terminated ${locks.rowCount} lock sessions left by an earlier run`);
  }
}
