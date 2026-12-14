import type { Client } from 'pg';

const CREATE_SQL = `CREATE TABLE IF NOT EXISTS bench.job_runs (seeded_at timestamptz PRIMARY KEY, ran_at timestamptz NOT NULL)`;

export async function jobsRanOnSeed(
  observer: Client,
  seededAt: string,
): Promise<boolean> {
  await observer.query(CREATE_SQL);
  const { rows } = await observer.query<{ ran: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM bench.job_runs WHERE seeded_at = $1::timestamptz) AS ran',
    [seededAt],
  );
  return rows[0].ran;
}

export async function markJobPassStarted(
  observer: Client,
  seededAt: string,
): Promise<void> {
  await observer.query(CREATE_SQL);
  await observer.query(
    'INSERT INTO bench.job_runs (seeded_at, ran_at) VALUES ($1::timestamptz, now()) ON CONFLICT (seeded_at) DO NOTHING',
    [seededAt],
  );
}
