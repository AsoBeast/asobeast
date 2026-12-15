import { Client } from 'pg';
import { assertBenchDatabase } from '../bench-database';
import {
  assertCleanBenchState,
  readBenchMeta,
  writeBenchMeta,
} from './bench-meta';
import { BENCH_TABLES, type BenchTable, seededRows } from './expected-rows';
import { type SeedReport, seedDataset } from './seed-dataset';

const url = assertBenchDatabase(process.env.DATABASE_URL);
const quiet = { log: () => undefined };

function rowsOf(report: SeedReport, table: BenchTable): number | undefined {
  return report.tables.find((t) => t.table === table)?.rows;
}

describe('seedDataset at S', () => {
  jest.setTimeout(600_000);
  const client = new Client({ connectionString: url });

  async function count(table: string): Promise<number> {
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM "${table}"`,
    );
    return rows[0].n;
  }

  async function scalar(text: string, params: unknown[] = []): Promise<number> {
    const { rows } = await client.query<{ n: number }>(text, params);
    return rows[0].n;
  }

  beforeAll(() => client.connect());
  afterAll(() => client.end());

  it('loads base plus S on a stale seed and counts what it wrote', async () => {
    const report = await seedDataset(url, 'S', 'stale', quiet);
    const expected = seededRows('S', 'stale');
    for (const table of BENCH_TABLES) {
      expect({ table, rows: rowsOf(report, table) }).toEqual({
        table,
        rows: expected[table],
      });
    }
    for (const table of ['KeywordRanking', 'App', 'SerpEntry'] as const) {
      expect({ table, rows: await count(table) }).toEqual({
        table,
        rows: expected[table],
      });
    }
    expect(report.meta).toMatchObject({ size: 'S', stale: true });
    expect(await readBenchMeta(client)).toMatchObject({
      size: 'S',
      stale: true,
    });
  });

  it('keeps statistics that know only the base shape after a stale seed', async () => {
    const leaked = await scalar(
      `SELECT count(*)::int AS n FROM pg_stats
       WHERE tablename = 'KeywordRanking' AND attname = 'appId'
         AND (most_common_vals::text LIKE '%bench-S-%' OR histogram_bounds::text LIKE '%bench-S-%')`,
    );
    expect(leaked).toBe(0);
    const known = await scalar(
      `SELECT count(*)::int AS n FROM pg_stats
       WHERE tablename = 'KeywordRanking' AND attname = 'appId'
         AND most_common_vals::text LIKE '%bench-base-%'`,
    );
    expect(known).toBe(1);
  });

  it('turns autovacuum off on every seeded table', async () => {
    const { rows } = await client.query<{ relname: string }>(
      `SELECT relname FROM pg_class
       WHERE relkind = 'r' AND reloptions @> ARRAY['autovacuum_enabled=false']
       ORDER BY relname`,
    );
    expect(rows.map((r) => r.relname)).toEqual([...BENCH_TABLES].sort());
  });

  it('analyzes everything on a fresh seed without the base shape', async () => {
    const report = await seedDataset(url, 'S', 'fresh', quiet);
    expect(report.meta).toMatchObject({ size: 'S', stale: false });
    expect(await count('Workspace')).toBe(seededRows('S', 'fresh').Workspace);
    const unanalyzed = await scalar(
      `SELECT count(*)::int AS n FROM pg_stat_user_tables
       WHERE relname = ANY($1) AND last_analyze IS NULL`,
      [[...BENCH_TABLES]],
    );
    expect(unanalyzed).toBe(0);
  });

  it('clears statistics a fresh seed left before the next stale seed', async () => {
    await seedDataset(url, 'S', 'stale', quiet);
    const leaked = await scalar(
      `SELECT count(*)::int AS n FROM pg_stats
       WHERE tablename IN ('ChartEntry', 'DailyRun', 'SearchSourceEpoch')`,
    );
    expect(leaked).toBe(0);
  });

  it('repairs database settings and lock sessions a killed run left', async () => {
    const lock = new Client({
      connectionString: url,
      application_name: 'bench-lock',
    });
    await lock.connect();
    lock.on('error', () => undefined);
    await client.query(
      `DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET auto_explain.log_min_duration = 100', current_database()); END $$`,
    );
    await assertCleanBenchState(client, quiet.log);
    const settings = await scalar(
      `SELECT count(*)::int AS n FROM pg_db_role_setting s
       JOIN pg_database d ON d.oid = s.setdatabase
       WHERE d.datname = current_database()`,
    );
    expect(settings).toBe(0);
    const locks = await scalar(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE application_name = 'bench-lock' AND pid <> pg_backend_pid()`,
    );
    expect(locks).toBe(0);
    await lock.end().catch(() => undefined);
  });

  it('leaves lock sessions of another database alone', async () => {
    const other = new URL(url);
    other.pathname = '/postgres';
    const lock = new Client({
      connectionString: other.toString(),
      application_name: 'bench-lock',
    });
    await lock.connect();
    try {
      await assertCleanBenchState(client, quiet.log);
      await expect(lock.query('SELECT 1 AS n')).resolves.toMatchObject({
        rows: [{ n: 1 }],
      });
    } finally {
      await lock.end().catch(() => undefined);
    }
  });

  it('forgets the previous seed when a seed fails after truncating', async () => {
    const before = await readBenchMeta(client);
    if (!before) throw new Error('no earlier seed');
    await writeBenchMeta(client, { ...before, size: 'L' });
    await client.query(
      `CREATE FUNCTION bench_refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused by the spec'; END $$`,
    );
    await client.query(
      'CREATE TRIGGER bench_refuse BEFORE INSERT ON "Workspace" EXECUTE FUNCTION bench_refuse()',
    );
    try {
      await expect(seedDataset(url, 'S', 'stale', quiet)).rejects.toThrow(
        'refused by the spec',
      );
    } finally {
      await client.query('DROP TRIGGER bench_refuse ON "Workspace"');
      await client.query('DROP FUNCTION bench_refuse()');
    }
    expect(await readBenchMeta(client)).toBeNull();
  });

  it('clears store index days a job pass left before the next seed', async () => {
    await client.query(
      `INSERT INTO "StoreIndexDay" (store, country, day, method, source, expected, checked, scored, "shortLists", baselined, inherited)
       VALUES ('APP_STORE', 'us', current_date - 1, 'bench', 'direct', 1, 1, 1, 0, 0, 0)
       ON CONFLICT DO NOTHING`,
    );
    await seedDataset(url, 'S', 'fresh', quiet);
    expect(await count('StoreIndexDay')).toBe(0);
  });

  it('creates pg_stat_statements', async () => {
    expect(
      await scalar(
        `SELECT count(*)::int AS n FROM pg_extension WHERE extname = 'pg_stat_statements'`,
      ),
    ).toBe(1);
  });
});
