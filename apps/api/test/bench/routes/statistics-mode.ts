import type { Client } from 'pg';
import {
  type BenchMeta,
  readBenchMeta,
  writeBenchMeta,
} from '../dataset/bench-meta';
import { BENCH_TABLES } from '../dataset/expected-rows';

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function assertFreshAnchor(
  observer: Client,
  today: string,
): Promise<BenchMeta> {
  const meta = await readBenchMeta(observer);
  if (!meta) {
    throw new Error(
      'the benchmark database holds no seed; seed it with pnpm --filter api run bench:seed',
    );
  }
  if (meta.anchor !== today) {
    throw new Error(
      `the benchmark dataset ends on ${meta.anchor}, not today (${today}); re-seed with pnpm --filter api run bench:seed`,
    );
  }
  return meta;
}

export async function analyzeFresh(observer: Client): Promise<void> {
  for (const table of BENCH_TABLES) await observer.query(`ANALYZE "${table}"`);
  const meta = await readBenchMeta(observer);
  if (meta) await writeBenchMeta(observer, { ...meta, stale: false });
}
