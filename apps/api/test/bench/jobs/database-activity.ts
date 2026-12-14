import { Client } from 'pg';
import { assertBenchDatabase } from '../bench-database';

export interface ActivitySnapshot {
  walBytes: number;
  tempBytes: number;
  at: number;
}

export interface ActivityDelta {
  ms: number;
  walBytes: number;
  tempBytes: number;
  peakConnections: number;
}

const SAMPLE_EVERY_MS = 250;
const IDLE_STATS_FLUSH_MS = 11_000;

const BUSY_CONNECTIONS_SQL = `SELECT count(*)::int AS busy FROM pg_stat_activity
  WHERE datname = current_database() AND pid <> pg_backend_pid() AND state <> 'idle'`;

export function peak(samples: number[]): number {
  return samples.reduce((highest, sample) => Math.max(highest, sample), 0);
}

export function deltaOf(
  before: ActivitySnapshot,
  after: ActivitySnapshot,
  peakConnections: number,
): ActivityDelta {
  return {
    ms: after.at - before.at,
    walBytes: after.walBytes - before.walBytes,
    tempBytes: after.tempBytes - before.tempBytes,
    peakConnections,
  };
}

function statsPublished(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, IDLE_STATS_FLUSH_MS));
}

export async function activitySnapshot(
  observer: Client,
): Promise<ActivitySnapshot> {
  const wal = await observer.query<{ wal_bytes: string }>(
    'SELECT wal_bytes FROM pg_stat_wal',
  );
  const temp = await observer.query<{ temp_bytes: string }>(
    'SELECT temp_bytes FROM pg_stat_database WHERE datname = current_database()',
  );
  return {
    walBytes: Number(wal.rows[0].wal_bytes),
    tempBytes: Number(temp.rows[0].temp_bytes),
    at: performance.now(),
  };
}

async function sampleConnections(
  sampler: Client,
  stopped: () => boolean,
): Promise<number[]> {
  const samples: number[] = [];
  while (!stopped()) {
    const { rows } = await sampler.query<{ busy: number }>(
      BUSY_CONNECTIONS_SQL,
    );
    samples.push(rows[0].busy);
    await new Promise((resolve) => setTimeout(resolve, SAMPLE_EVERY_MS));
  }
  return samples;
}

export async function measureActivity<T>(
  observer: Client,
  work: () => Promise<T>,
): Promise<[T, ActivityDelta]> {
  const sampler = new Client({
    connectionString: assertBenchDatabase(process.env.DATABASE_URL),
  });
  await sampler.connect();
  let stopped = false;
  let sampling: Promise<number[]> | undefined;
  try {
    await statsPublished();
    const before = await activitySnapshot(observer);
    sampling = sampleConnections(sampler, () => stopped);
    const result = await work();
    const workEnded = performance.now();
    stopped = true;
    const peakConnections = peak(await sampling);
    await statsPublished();
    const after = await activitySnapshot(observer);
    return [
      result,
      deltaOf(before, { ...after, at: workEnded }, peakConnections),
    ];
  } finally {
    stopped = true;
    await sampling?.catch(() => undefined);
    await sampler.end();
  }
}
