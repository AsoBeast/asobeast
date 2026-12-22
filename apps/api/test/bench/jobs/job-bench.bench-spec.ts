import { Client } from 'pg';
import { DEFAULT_WORKSPACE_ID } from '../../../src/common/tenancy/default-workspace';
import { type BenchApp, startBenchApp } from '../app/bench-app';
import { assertBenchDatabase } from '../bench-database';
import {
  calibrateJobs,
  jobBreaches,
  probeBreaches,
  readBudgets,
  writeBudgets,
} from '../budgets/budget-rules';
import { type BenchMeta, assertCleanBenchState } from '../dataset/bench-meta';
import { parseBenchSize } from '../dataset/sizes';
import { assertFreshAnchor, todayUtc } from '../routes/statistics-mode';
import { CountingStoreRegistry } from './counting-store';
import {
  JOB_CHECKS_DEFAULT,
  historyReachesPastRetention,
  type JobMeasure,
  type JobRunResult,
  portfolioIdOf,
  runJobPass,
} from './job-pass';
import { jobTable, writeJobResult } from './job-report';
import { loadPlacements } from './placements';
import { jobsRanOnSeed, markJobPassStarted } from './seed-runs';

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const url = assertBenchDatabase(process.env.DATABASE_URL);
const size = parseBenchSize(process.env.BENCH_SIZE);
const say = (text: string) => process.stdout.write(`${text}\n`);

function checkCount(raw: string | undefined): number {
  if (raw === undefined || raw === '') return JOB_CHECKS_DEFAULT;
  const count = Number(raw);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error('BENCH_CHECKS must be a positive integer');
  }
  return count;
}

async function heaviestAppKeywords(
  observer: Client,
  limit: number,
): Promise<string[]> {
  const { rows } = await observer.query<{ id: string }>(
    `WITH heaviest AS (
       SELECT t."appId" FROM "TrackedKeyword" t JOIN "App" a ON a.id = t."appId"
       WHERE a."workspaceId" = $1 AND a."primaryAppId" IS NULL AND t.active
       GROUP BY t."appId" ORDER BY count(*) DESC, t."appId" LIMIT 1)
     SELECT t."keywordId" AS id FROM "TrackedKeyword" t JOIN heaviest h ON h."appId" = t."appId"
     WHERE t.active ORDER BY t."keywordId" LIMIT $2`,
    [DEFAULT_WORKSPACE_ID, limit],
  );
  return rows.map((row) => row.id);
}

describe(`job benchmark at ${size}`, () => {
  jest.setTimeout(TWO_HOURS_MS);
  const observer = new Client({ connectionString: url });
  let bench: BenchApp | undefined;
  let meta: BenchMeta;
  let rerun = false;
  let result: JobRunResult;

  const jobOf = (job: string): JobMeasure => {
    const found = result.jobs.find((measure) => measure.job === job);
    if (!found) throw new Error(`the pass measured no ${job}`);
    return found;
  };

  beforeAll(async () => {
    await observer.connect();
    await assertCleanBenchState(observer);
    meta = await assertFreshAnchor(observer, todayUtc());
    if (meta.size !== size) {
      throw new Error(`seeded size ${meta.size}, asked for ${size}`);
    }
    rerun = await jobsRanOnSeed(observer, meta.seededAt);
    if (rerun)
      say('the job pass already ran on this seed; re-seed for a clean pass');
    const checkIds = await heaviestAppKeywords(
      observer,
      checkCount(process.env.BENCH_CHECKS),
    );
    const registry = new CountingStoreRegistry(
      await loadPlacements(observer, checkIds, meta.seed),
    );
    bench = await startBenchApp({ storeRegistry: registry });
    await markJobPassStarted(observer, meta.seededAt);
    result = await runJobPass(
      { bench, observer, registry },
      { size, checkIds, today: meta.anchor },
    );
    const path = writeJobResult(result);
    say(`\n${jobTable(result)}\n\nwrote ${path}`);
  });

  afterAll(async () => {
    await bench?.close();
    await observer.end();
  });

  it('answers every check from the counting store only', () => {
    const checks = jobOf('checks').detail;
    const searches = result.storeCalls
      .filter((call) => call.method === 'search')
      .reduce((sum, call) => sum + call.calls, 0);
    say(`${searches} searches for ${checks.checks} checks`);
    expect(
      result.storeCalls.filter((call) => call.method !== 'search'),
    ).toEqual([]);
    expect(checks.failedChecks).toBe(0);
    expect(searches).toBeGreaterThanOrEqual(checks.checks);
  });

  it('prunes one night of rows', () => {
    if (rerun) {
      say('nothing to prune; re-seed');
      return;
    }
    if (!historyReachesPastRetention(size)) {
      say(`the ${size} history stays inside retention; nothing to prune`);
      return;
    }
    const pruned = jobOf('retention').detail;
    expect(pruned.keywordRanking).toBeGreaterThan(0);
    expect(pruned.serpEntry).toBeGreaterThan(0);
  });

  it('scores at least one closed store index day', () => {
    if (rerun) return;
    expect(jobOf('storeIndex').detail.scored).toBeGreaterThan(0);
  });

  it('answers requests in time while the portfolio actions run', () => {
    if (!portfolioIdOf(size)) {
      say(`${size} holds no portfolio workspace; nothing to probe`);
      return;
    }
    const { probes, failedProbes, worstProbeMs } =
      jobOf('portfolioActions').detail;
    expect(probeBreaches({ probes, failedProbes, worstProbeMs })).toEqual([]);
  });

  it('stays inside the job budget', () => {
    const perCheck = jobOf('checks').detail.statementsPerCheck;
    if (process.env.BENCH_CALIBRATE === '1') {
      expect(jobOf('checks').detail.failedChecks).toBe(0);
      writeBudgets(calibrateJobs(readBudgets(), size, perCheck));
      say(`calibrated ${size} keyword checks at ${perCheck} statements`);
      return;
    }
    expect(jobBreaches(readBudgets(), size, perCheck)).toEqual([]);
  });
});
