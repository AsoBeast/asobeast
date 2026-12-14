import { createHash } from 'node:crypto';
import { Store } from '@prisma/client';
import { Client } from 'pg';
import { assertConnectedBenchDatabase } from '../bench-database';
import type { BenchTable } from './expected-rows';
import type { Phrase } from './keyword-universe';

export const BENCH_SEED_DEFAULT = 1140;
const SEED_LIMIT = 2 ** 31;
const SEED_REFUSAL = 'BENCH_SEED must be a 32 bit integer';

function isBenchSeed(seed: number): boolean {
  return Number.isInteger(seed) && seed >= -SEED_LIMIT && seed < SEED_LIMIT;
}

export function parseBenchSeed(raw: string | undefined): number {
  if (raw === undefined || raw === '') return BENCH_SEED_DEFAULT;
  const seed = Number(raw);
  if (!isBenchSeed(seed)) throw new Error(SEED_REFUSAL);
  return seed;
}

const ANCHOR_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface BenchSql {
  client: Client;
  seed: number;
  anchor: string;
  inserted: Map<BenchTable, number>;
  run(label: string, sql: string, params?: unknown[]): Promise<number>;
  insert(
    table: BenchTable,
    label: string,
    sql: string,
    params?: unknown[],
  ): Promise<number>;
  close(): Promise<void>;
}

export interface BenchSqlOptions {
  log?: (line: string) => void;
}

export async function openBenchSql(
  url: string,
  anchor: string,
  seed = BENCH_SEED_DEFAULT,
  { log = (line) => process.stdout.write(`${line}\n`) }: BenchSqlOptions = {},
): Promise<BenchSql> {
  if (!ANCHOR_PATTERN.test(anchor)) throw new Error(`bad anchor ${anchor}`);
  if (!isBenchSeed(seed)) throw new Error(SEED_REFUSAL);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await assertConnectedBenchDatabase(client);
  } catch (error) {
    await client.end();
    throw error;
  }
  const inserted = new Map<BenchTable, number>();
  const run = async (label: string, sql: string, params: unknown[] = []) => {
    const started = performance.now();
    const result = await client.query(sql, params);
    const rows = result.rowCount ?? 0;
    log(`${label} ${rows} rows ${Math.round(performance.now() - started)} ms`);
    return rows;
  };
  return {
    client,
    seed,
    anchor,
    inserted,
    run,
    async insert(table, label, sql, params) {
      const rows = await run(`${table} ${label}`, sql, params);
      inserted.set(table, (inserted.get(table) ?? 0) + rows);
      return rows;
    },
    close: () => client.end(),
  };
}

export function hasher(sql: BenchSql): (text: string) => string {
  return (text) => `abs(hashtextextended(${text}, ${sql.seed}))`;
}

export function daySql(sql: BenchSql, offset: string): string {
  return `('${sql.anchor}'::date - (${offset})::int)`;
}

export function appId(key: string): string {
  return key;
}

export function storeCode(store: Store): string {
  return store === Store.APP_STORE ? 'ios' : 'play';
}

export function keywordId(
  store: Store,
  country: string,
  phrase: Phrase,
): string {
  return `bench-kw-${storeCode(store)}-${country}-${phrase}`;
}

function phraseTag(appKey: string): string {
  return appKey
    .replace(/^bench-/, '')
    .replaceAll('-', '')
    .toLowerCase();
}

export function keywordText(phrase: Phrase): string {
  if (typeof phrase === 'number') return `term ${phrase}`;
  const cut = phrase.lastIndexOf('-');
  return `term ${phraseTag(phrase.slice(0, cut))} ${phrase.slice(cut + 1)}`;
}

function digits(key: string, length: number): string {
  const hex = createHash('sha256').update(key).digest('hex').slice(0, 12);
  return String(parseInt(hex, 16) % 10 ** length).padStart(length, '0');
}

export function storeAppIdOf(store: Store, key: string): string {
  return store === Store.GOOGLE_PLAY
    ? `com.bench.${key.replaceAll('-', '.')}`
    : `9${digits(key, 9)}`;
}

export interface Column {
  name: string;
  type: string;
}

export function unnestInsert(table: string, columns: Column[]): string {
  const names = columns.map((c) => `"${c.name}"`).join(', ');
  const arrays = columns
    .map((c, i) => `$${i + 1}::${c.type === 'jsonb' ? 'text' : c.type}[]`)
    .join(', ');
  const casts = columns
    .map((c) => (c.type === 'jsonb' ? `"${c.name}"::jsonb` : `"${c.name}"`))
    .join(', ');
  return `INSERT INTO "${table}" (${names}) SELECT ${casts} FROM unnest(${arrays}) AS t(${names})`;
}

export function columnsOf(rows: unknown[][], width: number): unknown[][] {
  return Array.from({ length: width }, (_, i) => rows.map((row) => row[i]));
}

export interface RowTarget {
  table: BenchTable;
  label: string;
  columns: Column[];
}

export async function insertRows(
  sql: BenchSql,
  { table, label, columns }: RowTarget,
  rows: unknown[][],
): Promise<number> {
  if (rows.length === 0) return 0;
  return sql.insert(
    table,
    label,
    unnestInsert(table, columns),
    columnsOf(rows, columns.length),
  );
}
