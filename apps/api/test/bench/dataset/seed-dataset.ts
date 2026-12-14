import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { Client } from 'pg';
import { assertBenchDatabase } from '../bench-database';
import {
  type BenchLog,
  type BenchMeta,
  assertCleanBenchState,
  clearStatistics,
  disableAutovacuum,
  stdoutLog,
  truncateBenchTables,
  writeBenchMeta,
} from './bench-meta';
import { BENCH_SEED_DEFAULT, type BenchSql, openBenchSql } from './bench-sql';
import { BENCH_TABLES, type BenchTable, seededRows } from './expected-rows';
import { fillCharts } from './fill-charts';
import { fillListings } from './fill-listings';
import { fillMetrics } from './fill-metrics';
import { fillRankings } from './fill-rankings';
import { fillSerp } from './fill-serp';
import { fillSignals } from './fill-signals';
import { fillTenants } from './fill-tenants';
import {
  type BenchSize,
  type DatasetShape,
  type StatsMode,
  baseShape,
  shapeOf,
} from './sizes';

export interface SeedReport {
  meta: BenchMeta;
  tables: { table: BenchTable; rows: number; bytes: number }[];
  ms: number;
}

export interface SeedOptions {
  seed?: number;
  log?: BenchLog;
}

const MIN_FREE_GB: Record<BenchSize, number> = { S: 1, M: 10, L: 50 };
const KB_PER_GB = 1024 * 1024;
const COMPOSE_FILE = resolve(
  __dirname,
  '../../../../../docker-compose.bench.yml',
);

function freeKilobytes(): number | null {
  try {
    const output = execFileSync(
      'docker',
      [
        'compose',
        '-f',
        COMPOSE_FILE,
        'exec',
        '-T',
        'postgres',
        'df',
        '-Pk',
        '/var/lib/postgresql',
      ],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 20_000,
      },
    );
    const available = Number(output.trim().split('\n').pop()?.split(/\s+/)[3]);
    return Number.isFinite(available) ? available : null;
  } catch {
    return null;
  }
}

function checkDisk(size: BenchSize, log: BenchLog): void {
  const free = freeKilobytes();
  if (free === null) {
    log('warning: could not read free disk space from the bench container');
    return;
  }
  const freeGb = free / KB_PER_GB;
  log(`free disk space ${freeGb.toFixed(1)} GB`);
  if (freeGb < MIN_FREE_GB[size] && process.env.BENCH_FORCE !== '1') {
    throw new Error(
      `size ${size} needs ${MIN_FREE_GB[size]} GB free, ${freeGb.toFixed(1)} GB left; set BENCH_FORCE=1 to seed anyway`,
    );
  }
}

async function fillShape(sql: BenchSql, shape: DatasetShape): Promise<void> {
  await fillTenants(sql, shape);
  await fillRankings(sql, shape);
  await fillSerp(sql, shape);
  await fillMetrics(sql, shape);
  await fillListings(sql, shape);
  await fillSignals(sql, shape);
  await fillCharts(sql, shape);
}

async function vacuumAll(sql: BenchSql, analyze: boolean): Promise<void> {
  const verb = analyze ? 'VACUUM (ANALYZE)' : 'VACUUM';
  for (const table of BENCH_TABLES) {
    await sql.run(`${verb} ${table}`, `${verb} "${table}"`);
  }
}

function assertRowCounts(sql: BenchSql, size: BenchSize, stats: StatsMode) {
  const expected = seededRows(size, stats);
  for (const table of BENCH_TABLES) {
    const inserted = sql.inserted.get(table) ?? 0;
    if (inserted !== expected[table]) {
      throw new Error(
        `seeded ${table}: ${inserted} rows, expected ${expected[table]}`,
      );
    }
  }
}

async function tableBytes(client: Client): Promise<Map<string, number>> {
  const { rows } = await client.query<{ table: string; bytes: string }>(
    `SELECT t AS table, pg_total_relation_size(format('%I', t))::text AS bytes
     FROM unnest($1::text[]) t`,
    [[...BENCH_TABLES]],
  );
  return new Map(rows.map((r) => [r.table, Number(r.bytes)]));
}

async function prepare(sql: BenchSql, log: BenchLog): Promise<void> {
  await sql.client.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
  await assertCleanBenchState(sql.client, log);
  await truncateBenchTables(sql.client);
  await clearStatistics(sql.client);
  await disableAutovacuum(sql.client);
}

export async function seedDataset(
  url: string,
  size: BenchSize,
  stats: StatsMode,
  { seed = BENCH_SEED_DEFAULT, log = stdoutLog }: SeedOptions = {},
): Promise<SeedReport> {
  assertBenchDatabase(url);
  const anchor = new Date().toISOString().slice(0, 10);
  const started = performance.now();
  checkDisk(size, log);
  const sql = await openBenchSql(url, anchor, seed, { log });
  try {
    await prepare(sql, log);
    if (stats === 'stale') {
      await fillShape(sql, baseShape());
      await sql.run('ANALYZE base shape', 'ANALYZE');
    }
    await fillShape(sql, shapeOf(size));
    await vacuumAll(sql, stats === 'fresh');
    assertRowCounts(sql, size, stats);
    const meta: BenchMeta = {
      size,
      anchor,
      seed,
      stale: stats === 'stale',
      seededAt: new Date().toISOString(),
    };
    await writeBenchMeta(sql.client, meta);
    const bytes = await tableBytes(sql.client);
    return {
      meta,
      tables: BENCH_TABLES.map((table) => ({
        table,
        rows: sql.inserted.get(table) ?? 0,
        bytes: bytes.get(table) ?? 0,
      })),
      ms: Math.round(performance.now() - started),
    };
  } finally {
    await sql.close();
  }
}
