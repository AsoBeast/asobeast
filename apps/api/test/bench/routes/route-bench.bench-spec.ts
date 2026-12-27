import { Client } from 'pg';
import { type BenchApp, startBenchApp } from '../app/bench-app';
import {
  type BudgetVerdict,
  answeredOutside2xx,
  calibrate,
  calibrationRefusals,
  calibrationSummary,
  ceilingBreaches,
  checkBudgets,
  parseTimeFactor,
  readBudgets,
  writeBudgets,
} from '../budgets/budget-rules';
import { assertBenchDatabase } from '../bench-database';
import { type BenchMeta, assertCleanBenchState } from '../dataset/bench-meta';
import { type StatsMode, parseBenchSize } from '../dataset/sizes';
import { measureRoutes, routePassOptions } from '../measure/route-pass';
import { capturePlans, planChangeLines } from '../plans/plan-pass';
import { routeTable } from '../report/markdown';
import {
  type RunResult,
  gitShortSha,
  readPostgresSettings,
  writeRunResult,
} from '../report/run-result';
import { type BenchIds, resolveBenchIds } from './bench-ids';
import { ROUTE_CASES } from './route-cases';
import { analyzeFresh, assertFreshAnchor, todayUtc } from './statistics-mode';

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const url = assertBenchDatabase(process.env.DATABASE_URL);
const size = parseBenchSize(process.env.BENCH_SIZE);

function unexpectedStatuses(result: RunResult | undefined): string[] {
  return (result?.routes ?? [])
    .filter(answeredOutside2xx)
    .map((m) => `${m.key}: ${m.statuses.join(', ')}`);
}

describe(`route benchmark at ${size}`, () => {
  jest.setTimeout(SIX_HOURS_MS);
  const observer = new Client({ connectionString: url });
  const results: Partial<Record<StatsMode, RunResult>> = {};
  let bench: BenchApp | undefined;
  let ids: BenchIds;
  let meta: BenchMeta;
  let verdict: BudgetVerdict | undefined;

  async function pass(stats: StatsMode): Promise<RunResult> {
    const startedAt = new Date().toISOString();
    bench = await startBenchApp();
    const routes = await measureRoutes(
      bench,
      { observer, ids },
      ROUTE_CASES,
      routePassOptions(size),
    );
    const result: RunResult = {
      size,
      stats,
      startedAt,
      gitSha: gitShortSha(),
      postgres: await readPostgresSettings(observer),
      routes,
    };
    results[stats] = result;
    await closeBench();
    report(result);
    return result;
  }

  async function closeBench(): Promise<void> {
    await bench?.close();
    bench = undefined;
  }

  async function capturePlansInto(result: RunResult): Promise<void> {
    if (process.env.BENCH_PLANS === '0') return;
    result.plans = await capturePlans(observer, ROUTE_CASES, ids, new Date());
    for (const line of planChangeLines(result, process.env.BENCH_COMPARE)) {
      process.stdout.write(`${line}\n`);
    }
    process.stdout.write(`wrote plans to ${writeRunResult(result)}\n`);
  }

  function measured(): RunResult[] {
    return [results.stale, results.fresh].filter(
      (result): result is RunResult => result !== undefined,
    );
  }

  function judge(runs: RunResult[]): BudgetVerdict | undefined {
    const book = readBudgets();
    if (process.env.BENCH_CALIBRATE === '1') {
      const refusals = calibrationRefusals(runs, ROUTE_CASES.length);
      if (refusals.length > 0) {
        process.stdout.write(
          `left the ${size} budgets as they were${refusals.map((line) => `\n${line}`).join('')}\n`,
        );
        return undefined;
      }
      const next = calibrate(book, size, runs);
      writeBudgets(next);
      const changes = calibrationSummary(book, next, size);
      process.stdout.write(
        `calibrated ${size} budgets${changes.map((line) => `\n${line}`).join('')}\n`,
      );
      return undefined;
    }
    const checked = checkBudgets(
      book,
      size,
      runs,
      parseTimeFactor(process.env.BENCH_TIME_FACTOR),
    );
    for (const note of checked.notes) process.stdout.write(`${note}\n`);
    return checked;
  }

  function report(result: RunResult): void {
    const path = writeRunResult(result);
    process.stdout.write(`\n${routeTable(result)}\n\nwrote ${path}\n`);
  }

  beforeAll(async () => {
    await observer.connect();
    await assertCleanBenchState(observer);
    meta = await assertFreshAnchor(observer, todayUtc());
    if (meta.size !== size) {
      throw new Error(`seeded size ${meta.size}, asked for ${size}`);
    }
    ids = await resolveBenchIds(observer, size);
    if (meta.stale) {
      await capturePlansInto(await pass('stale'));
      await analyzeFresh(observer);
    } else {
      process.stdout.write(
        'statistics are fresh; seed again with BENCH_STATS=stale for a stale pass\n',
      );
    }
    const fresh = await pass('fresh');
    verdict = judge(measured());
    await capturePlansInto(fresh);
  });

  afterAll(async () => {
    await closeBench();
    await observer.end();
  });

  it('answers every case with stale statistics', () => {
    if (!meta.stale) return;
    expect(unexpectedStatuses(results.stale)).toEqual([]);
  });

  it('answers every case with fresh statistics', () => {
    expect(results.fresh?.routes).toHaveLength(ROUTE_CASES.length);
    expect(unexpectedStatuses(results.fresh)).toEqual([]);
  });

  it('answers every case under the absolute ceiling, calibrating or not', () => {
    expect(ceilingBreaches(measured())).toEqual([]);
  });

  it('stays inside every budget', () => {
    if (!verdict) return;
    expect(verdict.breaches).toEqual([]);
  });
});
