import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BenchSize } from '../dataset/sizes';
import { ABSOLUTE_CEILING_MS, type RouteMeasure } from '../measure/route-pass';
import type { RunResult } from '../report/run-result';

export interface RouteBudget {
  p50Ms: number;
  statements: number;
}

export interface JobBudget {
  statementsPerCheck: number;
}

export type BudgetBook = Partial<
  Record<BenchSize, Record<string, RouteBudget>>
> & { jobs?: Partial<Record<BenchSize, JobBudget>> };

export interface BudgetVerdict {
  breaches: string[];
  notes: string[];
}

export const BUDGET_FLOOR_MS = 100;
export const BUDGETS_FILE = join(__dirname, 'budgets.json');
const CALIBRATION_FACTOR = 2;
const CALIBRATION_STEP_MS = 50;
const REFERENCE_SIZE: BenchSize = 'M';

export function readBudgets(path = BUDGETS_FILE): BudgetBook {
  return JSON.parse(readFileSync(path, 'utf8')) as BudgetBook;
}

export function writeBudgets(book: BudgetBook, path = BUDGETS_FILE): void {
  writeFileSync(path, `${JSON.stringify(book, null, 2)}\n`);
}

export function answeredOutside2xx(measure: RouteMeasure): boolean {
  return measure.statuses.some((status) => status < 200 || status >= 300);
}

function refusedStatuses(measure: RouteMeasure): number[] {
  return [...new Set(measure.statuses.filter((s) => s === 429 || s >= 500))];
}

function ceilingBreach(measure: RouteMeasure, stats: string): string[] {
  if (measure.maxMs < ABSOLUTE_CEILING_MS) return [];
  return [
    `${measure.key} max ${Math.round(measure.maxMs)} ms reached the ceiling of ${ABSOLUTE_CEILING_MS} ms (${stats})`,
  ];
}

export function ceilingBreaches(results: RunResult[]): string[] {
  return results.flatMap((result) =>
    result.routes.flatMap((measure) => ceilingBreach(measure, result.stats)),
  );
}

export function calibrationRefusals(
  results: RunResult[],
  caseCount: number,
): string[] {
  const missing = results
    .filter((result) => result.routes.length !== caseCount)
    .map(
      (result) =>
        `${result.stats} measured ${result.routes.length} of ${caseCount} cases`,
    );
  const failed = results.flatMap((result) =>
    result.routes
      .filter(answeredOutside2xx)
      .map(
        (measure) =>
          `${measure.key} answered ${measure.statuses.join(', ')} (${result.stats})`,
      ),
  );
  return [...missing, ...failed, ...ceilingBreaches(results)];
}

function measureBreaches(
  measure: RouteMeasure,
  budget: RouteBudget | undefined,
  context: {
    size: BenchSize;
    stats: string;
    timeFactor: number;
    budgeted: boolean;
  },
): string[] {
  const { key } = measure;
  const breaches = [
    ...refusedStatuses(measure).map(
      (status) => `${key} answered ${status} (${context.stats})`,
    ),
    ...ceilingBreach(measure, context.stats),
  ];
  if (!context.budgeted) return breaches;
  if (!budget)
    return [...breaches, `${key} has no budget at ${context.size}; calibrate`];
  if (measure.p50Ms > budget.p50Ms * context.timeFactor) {
    breaches.push(
      `${key} p50 ${Math.round(measure.p50Ms)} ms over its ${budget.p50Ms} ms budget (${context.stats})`,
    );
  }
  if (measure.totals.statements > budget.statements) {
    breaches.push(
      `${key} ran ${measure.totals.statements} statements, budget ${budget.statements} (${context.stats})`,
    );
  }
  return breaches;
}

export function checkBudgets(
  book: BudgetBook,
  size: BenchSize,
  results: RunResult[],
  timeFactor: number,
): BudgetVerdict {
  const budgets = book[size];
  const reference = book[REFERENCE_SIZE] ?? {};
  const breaches: string[] = [];
  const notes = new Set<string>();
  for (const result of results) {
    for (const measure of result.routes) {
      const context = {
        size,
        stats: result.stats,
        timeFactor,
        budgeted: budgets !== undefined,
      };
      breaches.push(
        ...measureBreaches(measure, budgets?.[measure.key], context),
      );
      const atReference = reference[measure.key]?.statements;
      if (
        !budgets &&
        atReference !== undefined &&
        measure.totals.statements > atReference
      ) {
        notes.add(
          `${measure.key} ran ${measure.totals.statements} statements at ${size}, ${atReference} at ${REFERENCE_SIZE}`,
        );
      }
    }
  }
  return { breaches, notes: [...notes] };
}

function ceilToStep(ms: number): number {
  return Math.ceil(ms / CALIBRATION_STEP_MS) * CALIBRATION_STEP_MS;
}

export function calibrate(
  book: BudgetBook,
  size: BenchSize,
  results: RunResult[],
): BudgetBook {
  const all = results.flatMap((result) => result.routes);
  const unsettled = new Set(
    all
      .filter((m) => m.stoppedEarly || answeredOutside2xx(m))
      .map((m) => m.key),
  );
  const worst = new Map<string, RouteBudget>();
  for (const measure of all.filter((m) => !unsettled.has(m.key))) {
    const seen = worst.get(measure.key);
    worst.set(measure.key, {
      p50Ms: Math.max(seen?.p50Ms ?? 0, measure.p50Ms),
      statements: Math.max(seen?.statements ?? 0, measure.totals.statements),
    });
  }
  const budgets = Object.fromEntries(
    [...worst.keys()].sort().map((key) => {
      const { p50Ms, statements } = worst.get(key) as RouteBudget;
      return [
        key,
        {
          p50Ms: Math.max(
            BUDGET_FLOOR_MS,
            ceilToStep(CALIBRATION_FACTOR * p50Ms),
          ),
          statements,
        },
      ];
    }),
  );
  return { ...book, [size]: budgets };
}

const RAISE_WORTH_NAMING = 1.5;

export function calibrationSummary(
  before: BudgetBook,
  after: BudgetBook,
  size: BenchSize,
): string[] {
  const earlier = before[size] ?? {};
  const later = after[size] ?? {};
  const added = Object.keys(later).filter((key) => !(key in earlier));
  const removed = Object.keys(earlier).filter((key) => !(key in later));
  const raised = Object.keys(later).filter(
    (key) =>
      key in earlier &&
      later[key].p50Ms > earlier[key].p50Ms * RAISE_WORTH_NAMING,
  );
  return [
    ...added.map((key) => `added ${key}`),
    ...removed.map((key) => `removed ${key}`),
    ...raised.map(
      (key) =>
        `raised ${key} from ${earlier[key].p50Ms} ms to ${later[key].p50Ms} ms`,
    ),
  ];
}

export function parseTimeFactor(raw: string | undefined): number {
  if (raw === undefined || raw === '') return 1;
  const factor = Number(raw);
  if (!(Number.isFinite(factor) && factor > 0)) {
    throw new Error('BENCH_TIME_FACTOR must be a positive number');
  }
  return factor;
}

export function calibrateJobs(
  book: BudgetBook,
  size: BenchSize,
  statementsPerCheck: number,
): BudgetBook {
  return { ...book, jobs: { ...book.jobs, [size]: { statementsPerCheck } } };
}

export function jobBreaches(
  book: BudgetBook,
  size: BenchSize,
  statementsPerCheck: number,
): string[] {
  const budget = book.jobs?.[size];
  if (!budget) return [`keyword checks have no budget at ${size}; calibrate`];
  if (statementsPerCheck <= budget.statementsPerCheck) return [];
  return [
    `a keyword check ran ${statementsPerCheck} statements, budget ${budget.statementsPerCheck}`,
  ];
}

export interface ProbeReading {
  probes: number;
  failedProbes: number;
  worstProbeMs: number;
}

const PROBE_LIMIT_MS = 1000;

export function probeBreaches({
  probes,
  failedProbes,
  worstProbeMs,
}: ProbeReading): string[] {
  const breaches: string[] = [];
  if (failedProbes > 0) {
    breaches.push(
      `${failedProbes} of ${probes} requests failed while the actions ran`,
    );
  }
  if (worstProbeMs > PROBE_LIMIT_MS) {
    breaches.push(
      `a request waited ${worstProbeMs} ms while the actions ran, limit ${PROBE_LIMIT_MS} ms`,
    );
  }
  return breaches;
}
