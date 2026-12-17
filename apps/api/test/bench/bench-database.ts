import { join } from 'node:path';
import { TEST_AUTH_SECRET } from '../helpers/auth-env';
import { holdDailyRunAndCanary } from '../helpers/hold-daily-run-and-canary';

export const BENCH_DATABASE_URL =
  'postgresql://asobeast:asobeast@localhost:5434/asobeast_bench';
const BENCH_COMPOSE_FILE = join(
  __dirname,
  '../../../../docker-compose.bench.yml',
);

export function benchPostgres(...args: string[]): string[] {
  return ['compose', '-f', BENCH_COMPOSE_FILE, ...args];
}
export const BENCH_REDIS_PORT = '6381';
export const BENCH_REDIS_DB = '3';

const LAST_MINUTE_OF_THE_DAY = '59 23 * * *';

const REFUSAL =
  'The benchmark writes large datasets, so DATABASE_URL must name a database ending in _bench.';

export function benchDatabaseName(url: string): string {
  const [name, ...rest] = URL.parse(url)?.pathname.slice(1).split('/') ?? [];
  return rest.length === 0 ? (name ?? '') : '';
}

interface Queryable {
  query(sql: string): Promise<{ rows: { name: string }[] }>;
}

export function assertBenchDatabase(url: string | undefined): string {
  if (!url || url.includes('#') || !benchDatabaseName(url).endsWith('_bench')) {
    throw new Error(REFUSAL);
  }
  return url;
}

export async function assertConnectedBenchDatabase(
  client: Queryable,
): Promise<void> {
  const { rows } = await client.query('SELECT current_database() AS name');
  if (!rows[0]?.name.endsWith('_bench')) throw new Error(REFUSAL);
}

export function benchEnvironment(): void {
  process.env.DATABASE_URL ??= BENCH_DATABASE_URL;
  process.env.REDIS_HOST = 'localhost';
  process.env.REDIS_PORT = BENCH_REDIS_PORT;
  process.env.REDIS_DB = BENCH_REDIS_DB;
  process.env.AUTH_SECRET = TEST_AUTH_SECRET;
  process.env.BILLING_ENABLED = 'false';
  process.env.NODE_ENV = 'test';
  holdDailyRunAndCanary();
  process.env.CRON_DAILY = LAST_MINUTE_OF_THE_DAY;
  process.env.AI_CALLS_PER_MONTH = '';
  process.env.SCREENSHOT_OCR = 'false';
  process.env.STORE_CONNECT_ENCRYPTION_KEY = '';
  process.env.STORE_CONNECT_ENCRYPTION_KEY_PREVIOUS = '';
  process.env.PROXY_PROVIDER = 'none';
  assertBenchDatabase(process.env.DATABASE_URL);
}
