import { benchEnvironment } from './bench-database';
import { BENCH_SEED_DEFAULT } from './dataset/bench-sql';
import { type SeedReport, seedDataset } from './dataset/seed-dataset';
import { parseBenchSize, parseStatsMode } from './dataset/sizes';

const MB = 1024 * 1024;

function parseSeed(raw: string | undefined): number {
  if (raw === undefined || raw === '') return BENCH_SEED_DEFAULT;
  const seed = Number(raw);
  if (!Number.isSafeInteger(seed))
    throw new Error('BENCH_SEED must be an integer');
  return seed;
}

function printReport(report: SeedReport): void {
  const lines = report.tables.map(
    ({ table, rows, bytes }) =>
      `${table.padEnd(22)} ${String(rows).padStart(12)} rows ${(bytes / MB).toFixed(1).padStart(10)} MB`,
  );
  const totalBytes = report.tables.reduce((sum, t) => sum + t.bytes, 0);
  const { size, anchor, seed, stale } = report.meta;
  process.stdout.write(
    [
      '',
      ...lines,
      '',
      `size ${size}, ${stale ? 'stale' : 'fresh'} statistics, anchor ${anchor}, seed ${seed}`,
      `total ${(totalBytes / MB).toFixed(1)} MB in ${(report.ms / 1000).toFixed(1)} s`,
      '',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  benchEnvironment();
  const report = await seedDataset(
    process.env.DATABASE_URL ?? '',
    parseBenchSize(process.env.BENCH_SIZE),
    parseStatsMode(process.env.BENCH_STATS),
    { seed: parseSeed(process.env.BENCH_SEED) },
  );
  printReport(report);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
