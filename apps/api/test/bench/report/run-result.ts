import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from 'pg';
import type { BenchSize, StatsMode } from '../dataset/sizes';
import type { RouteMeasure } from '../measure/route-pass';
import type { PlanCapture } from '../plans/plan-shape';

export interface PostgresSettings {
  [name: string]: string;
}

export interface RunResult {
  size: BenchSize;
  stats: StatsMode;
  startedAt: string;
  gitSha: string;
  postgres: PostgresSettings;
  routes: RouteMeasure[];
  plans?: PlanCapture[];
}

export const POSTGRES_SETTINGS_REPORTED = [
  'shared_buffers',
  'work_mem',
  'effective_cache_size',
  'maintenance_work_mem',
  'max_parallel_workers_per_gather',
  'random_page_cost',
  'server_version',
] as const;

export const BENCH_OUT_DIRECTORY = join(__dirname, '../out');

export async function readPostgresSettings(
  observer: Client,
): Promise<PostgresSettings> {
  const { rows } = await observer.query<{ name: string; setting: string }>(
    `SELECT name, current_setting(name) AS setting FROM pg_settings WHERE name = ANY($1) ORDER BY name`,
    [[...POSTGRES_SETTINGS_REPORTED]],
  );
  return Object.fromEntries(rows.map((row) => [row.name, row.setting]));
}

export function gitShortSha(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
}

export function writeRunResult(
  result: RunResult,
  directory = BENCH_OUT_DIRECTORY,
): string {
  mkdirSync(directory, { recursive: true });
  const stamp = result.startedAt.replaceAll(':', '-');
  const path = join(directory, `${result.size}-${result.stats}-${stamp}.json`);
  writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`);
  return path;
}
