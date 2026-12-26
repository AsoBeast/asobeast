import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BENCH_SIZES, type StatsMode } from '../dataset/sizes';
import { ABSOLUTE_CEILING_MS, type RouteMeasure } from '../measure/route-pass';
import type { RunResult } from '../report/run-result';
import {
  type BudgetBook,
  calibrate,
  calibrateJobs,
  calibrationRefusals,
  calibrationSummary,
  ceilingBreaches,
  checkBudgets,
  jobBreaches,
  parseTimeFactor,
  probeBreaches,
  readBudgets,
  writeBudgets,
} from './budget-rules';

const book: BudgetBook = { M: { 'GET /apps': { p50Ms: 100, statements: 4 } } };

function m(
  key: string,
  timing: { p50: number; max: number },
  statements: number,
  statuses = [200],
): RouteMeasure {
  return {
    key,
    template: key.slice(4),
    persona: 'operator',
    statuses,
    p50Ms: timing.p50,
    p95Ms: timing.max,
    maxMs: timing.max,
    bytes: 10,
    stoppedEarly: false,
    totals: {
      statements,
      rows: 1,
      blocks: 1,
      blocksRead: 0,
      tempBlocks: 0,
      slowestMs: 1,
    },
  };
}

function run(stats: StatsMode, routes: RouteMeasure[]): RunResult {
  return {
    size: 'M',
    stats,
    startedAt: '2026-12-14T10:00:00.000Z',
    gitSha: 'abc1234',
    postgres: {},
    routes,
  };
}

describe('checkBudgets', () => {
  it('passes a run inside its budget', () => {
    expect(
      checkBudgets(
        book,
        'M',
        [run('fresh', [m('GET /apps', { p50: 80, max: 300 }, 4)])],
        1,
      ),
    ).toEqual({ breaches: [], notes: [] });
  });

  it('fails a slow p50, honouring the time factor, and ignores a slow p95 under the ceiling', () => {
    const slow = [run('stale', [m('GET /apps', { p50: 150, max: 900 }, 4)])];
    expect(checkBudgets(book, 'M', slow, 1).breaches).toEqual([
      'GET /apps p50 150 ms over its 100 ms budget (stale)',
    ]);
    expect(checkBudgets(book, 'M', slow, 2).breaches).toEqual([]);
  });

  it('fails one extra statement whatever the time factor', () => {
    expect(
      checkBudgets(
        book,
        'M',
        [run('fresh', [m('GET /apps', { p50: 10, max: 10 }, 5)])],
        10,
      ).breaches,
    ).toEqual(['GET /apps ran 5 statements, budget 4 (fresh)']);
  });

  it('notes, and does not fail, more statements at L than at M', () => {
    expect(
      checkBudgets(
        book,
        'L',
        [run('fresh', [m('GET /apps', { p50: 900, max: 1200 }, 40)])],
        1,
      ),
    ).toEqual({
      breaches: [],
      notes: ['GET /apps ran 40 statements at L, 4 at M'],
    });
  });

  it('fails a server error and the ceiling at any size', () => {
    expect(
      checkBudgets(
        {},
        'L',
        [
          run('stale', [
            m('GET /apps', { p50: 300, max: 12000 }, 4, [200, 503]),
          ]),
        ],
        1,
      ).breaches,
    ).toEqual([
      'GET /apps answered 503 (stale)',
      'GET /apps max 12000 ms reached the ceiling of 10000 ms (stale)',
    ]);
  });

  it('fails a rate limited answer', () => {
    expect(
      checkBudgets(
        book,
        'M',
        [run('fresh', [m('GET /apps', { p50: 1, max: 1 }, 4, [200, 429])])],
        1,
      ).breaches,
    ).toEqual(['GET /apps answered 429 (fresh)']);
  });

  it('asks for a budget for a new case', () => {
    expect(
      checkBudgets(
        book,
        'M',
        [
          run('fresh', [
            m('GET /apps', { p50: 1, max: 1 }, 4),
            m('GET /new', { p50: 1, max: 1 }, 1),
          ]),
        ],
        1,
      ).breaches,
    ).toEqual(['GET /new has no budget at M; calibrate']);
  });
});

describe('calibrate', () => {
  it('calibrates to twice the worst p50 rounded up to 50 ms, never under 100 ms', () => {
    const next = calibrate({}, 'M', [
      run('stale', [m('GET /a', { p50: 260, max: 400 }, 6)]),
      run('fresh', [m('GET /a', { p50: 120, max: 200 }, 5)]),
    ]);
    expect(next.M?.['GET /a']).toEqual({ p50Ms: 550, statements: 6 });
    expect(
      calibrate({}, 'M', [run('fresh', [m('GET /b', { p50: 3, max: 4 }, 1)])])
        .M?.['GET /b'],
    ).toEqual({ p50Ms: 100, statements: 1 });
  });

  it('gives no budget to a case that stopped early or failed', () => {
    const stopped = {
      ...m('GET /stopped', { p50: 20000, max: 20000 }, 9),
      stoppedEarly: true,
    };
    const next = calibrate({}, 'M', [
      run('stale', [
        stopped,
        m('GET /failed', { p50: 10, max: 10 }, 3, [200, 503]),
        m('GET /ok', { p50: 10, max: 10 }, 3),
      ]),
      run('fresh', [m('GET /stopped', { p50: 10, max: 10 }, 9)]),
    ]);
    expect(Object.keys(next.M ?? {})).toEqual(['GET /ok']);
  });

  it('gives no budget to a case that answered outside 2xx', () => {
    const next = calibrate({}, 'M', [
      run('fresh', [
        m('GET /missing', { p50: 10, max: 10 }, 3, [200, 404]),
        m('GET /ok', { p50: 10, max: 10 }, 3),
      ]),
    ]);
    expect(Object.keys(next.M ?? {})).toEqual(['GET /ok']);
  });

  it('keeps the other sizes and writes keys sorted', () => {
    const next = calibrate(
      { S: { 'GET /s': { p50Ms: 100, statements: 1 } } },
      'M',
      [
        run('fresh', [
          m('GET /z', { p50: 1, max: 1 }, 1),
          m('GET /a', { p50: 1, max: 1 }, 1),
        ]),
      ],
    );
    expect(Object.keys(next.M ?? {})).toEqual(['GET /a', 'GET /z']);
    expect(next.S).toEqual({ 'GET /s': { p50Ms: 100, statements: 1 } });
  });
});

describe('ceilingBreaches', () => {
  it('names a route at the ceiling even without a budget', () => {
    expect(
      ceilingBreaches([
        run('fresh', [
          m('GET /apps', { p50: 50, max: 80 }, 4),
          m('GET /slow', { p50: 50, max: 12_000 }, 4),
        ]),
      ]),
    ).toEqual([
      'GET /slow max 12000 ms reached the ceiling of 10000 ms (fresh)',
    ]);
  });
});

describe('budget file', () => {
  it('writes and reads back the same book', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'budgets-')), 'budgets.json');
    writeBudgets(book, path);
    expect(readBudgets(path)).toEqual(book);
    expect(readFileSync(path, 'utf8').endsWith('\n')).toBe(true);
  });
});

describe('calibrationSummary', () => {
  it('names added and removed cases and budgets raised by more than half', () => {
    const before: BudgetBook = {
      M: {
        'GET /a': { p50Ms: 100, statements: 1 },
        'GET /b': { p50Ms: 200, statements: 1 },
        'GET /gone': { p50Ms: 100, statements: 1 },
      },
    };
    const after: BudgetBook = {
      M: {
        'GET /a': { p50Ms: 150, statements: 1 },
        'GET /b': { p50Ms: 350, statements: 1 },
        'GET /new': { p50Ms: 100, statements: 1 },
      },
    };
    expect(calibrationSummary(before, after, 'M')).toEqual([
      'added GET /new',
      'removed GET /gone',
      'raised GET /b from 200 ms to 350 ms',
    ]);
  });
});

describe('calibrationRefusals', () => {
  it('refuses a calibration with a missing case, a failed status or the ceiling reached', () => {
    expect(
      calibrationRefusals(
        [
          run('fresh', [
            m('GET /failed', { p50: 10, max: 10 }, 3, [200, 500]),
            m('GET /slow', { p50: 10, max: ABSOLUTE_CEILING_MS }, 3),
          ]),
        ],
        3,
      ),
    ).toEqual([
      'fresh measured 2 of 3 cases',
      'GET /failed answered 200, 500 (fresh)',
      `GET /slow max ${ABSOLUTE_CEILING_MS} ms reached the ceiling of ${ABSOLUTE_CEILING_MS} ms (fresh)`,
    ]);
  });

  it('accepts a whole run that answered 2xx under the ceiling', () => {
    expect(
      calibrationRefusals(
        [run('fresh', [m('GET /ok', { p50: 10, max: 10 }, 3)])],
        1,
      ),
    ).toEqual([]);
  });
});

describe('parseTimeFactor', () => {
  it('defaults to 1 and accepts a positive number', () => {
    expect(parseTimeFactor(undefined)).toBe(1);
    expect(parseTimeFactor('2.5')).toBe(2.5);
  });

  it.each(['0', '-1', 'x', 'Infinity', '1e309'])('refuses %s', (raw) => {
    expect(() => parseTimeFactor(raw)).toThrow(
      'BENCH_TIME_FACTOR must be a positive number',
    );
  });
});

describe('job budgets', () => {
  it.each(BENCH_SIZES)('holds a checked in budget at %s', (size) => {
    expect(readBudgets().jobs?.[size]?.statementsPerCheck).toBeGreaterThan(0);
  });

  it('calibrates statements per check for one size and keeps the routes', () => {
    const next = calibrateJobs(
      { S: { 'GET /s': { p50Ms: 100, statements: 1 } } },
      'S',
      17,
    );
    expect(next).toEqual({
      S: { 'GET /s': { p50Ms: 100, statements: 1 } },
      jobs: { S: { statementsPerCheck: 17 } },
    });
  });

  it('fails more statements per check than the budget and a missing budget', () => {
    const book: BudgetBook = { jobs: { M: { statementsPerCheck: 17 } } };
    expect(jobBreaches(book, 'M', 17)).toEqual([]);
    expect(jobBreaches(book, 'M', 18)).toEqual([
      'a keyword check ran 18 statements, budget 17',
    ]);
    expect(jobBreaches(book, 'S', 5)).toEqual([
      'keyword checks have no budget at S; calibrate',
    ]);
  });
});

describe('probeBreaches', () => {
  const calm = { probes: 40, failedProbes: 0, worstProbeMs: 1000 };

  it('passes a probe at the wait limit', () => {
    expect(probeBreaches(calm)).toEqual([]);
  });

  it('fails a slow probe and a failed probe', () => {
    expect(
      probeBreaches({ probes: 40, failedProbes: 2, worstProbeMs: 1001 }),
    ).toEqual([
      '2 of 40 requests failed while the actions ran',
      'a request waited 1001 ms while the actions ran, limit 1000 ms',
    ]);
  });
});
