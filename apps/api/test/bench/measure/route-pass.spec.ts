import type { Client } from 'pg';
import type { BenchIds } from '../routes/bench-ids';
import type { RouteCase } from '../routes/route-cases';
import {
  ABSOLUTE_CEILING_MS,
  type RouteAgent,
  measureRoute,
  routePassOptions,
} from './route-pass';

const IDS = { operatorApp: 'app' } as BenchIds;
const CASE: RouteCase = {
  key: 'GET /apps/{id}',
  template: '/apps/{id}',
  persona: 'operator',
  path: (ids) => `/apps/${ids.operatorApp}`,
};
const NO_STATEMENTS = {
  query: () =>
    Promise.resolve({
      rows: [
        {
          statements: '1',
          rows: '1',
          blocks: '1',
          blocksRead: '0',
          tempBlocks: '0',
          slowestMs: '1',
        },
      ],
    }),
} as unknown as Client;
function countingObserver(statements: number[]): Client {
  let read = 0;
  return {
    query: (sql: string) => {
      if (sql.includes('reset')) return Promise.resolve({ rows: [] });
      const count = statements[Math.min(read, statements.length - 1)];
      read += 1;
      return Promise.resolve({
        rows: [
          {
            statements: String(count),
            rows: '1',
            blocks: '1',
            blocksRead: '0',
            tempBlocks: '0',
            slowestMs: '1',
          },
        ],
      });
    },
  } as unknown as Client;
}

const OPTIONS = { runs: 5, warmups: 0, samples: 3 };

function fakeAgent(statuses: number[]): RouteAgent & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    clearLimits: () => Promise.resolve(),
    send: (path) => {
      sent.push(path);
      const status = statuses[Math.min(sent.length - 1, statuses.length - 1)];
      return Promise.resolve({ status, text: '{}' });
    },
  };
}

function steppingClock(stepsMs: number[]): () => bigint {
  let now = 0n;
  let call = 0;
  return () => {
    const step = call % 2 === 1 ? (stepsMs[(call - 1) / 2] ?? 1) : 0;
    call += 1;
    now += BigInt(Math.round(step * 1_000_000));
    return now;
  };
}

describe('measureRoute', () => {
  it('leaves warmup requests out of the timings', async () => {
    const measure = await measureRoute(
      {
        agent: fakeAgent([200]),
        observer: NO_STATEMENTS,
        ids: IDS,
        clock: steppingClock([900, 900, 10, 10, 10]),
      },
      CASE,
      { runs: 3, warmups: 2, samples: 1 },
    );
    expect(measure.statuses).toEqual([200, 200, 200]);
    expect(measure.maxMs).toBe(10);
  });

  it('sends every run and counts statements on fresh samples', async () => {
    const agent = fakeAgent([200]);
    const measure = await measureRoute(
      { agent, observer: NO_STATEMENTS, ids: IDS },
      CASE,
      OPTIONS,
    );
    expect(measure.statuses).toEqual([200, 200, 200, 200, 200]);
    expect(measure.stoppedEarly).toBe(false);
    expect(agent.sent).toHaveLength(5 + 3);
    expect(agent.sent.every((path) => path === '/apps/app')).toBe(true);
  });

  it('stops after the first server error', async () => {
    const agent = fakeAgent([200, 503, 200]);
    const measure = await measureRoute(
      { agent, observer: NO_STATEMENTS, ids: IDS },
      CASE,
      OPTIONS,
    );
    expect(measure.statuses).toEqual([200, 503]);
    expect(measure.stoppedEarly).toBe(true);
    expect(agent.sent).toHaveLength(2 + 1);
  });

  it('stops after a request that reaches the ceiling', async () => {
    const agent = fakeAgent([200]);
    const measure = await measureRoute(
      {
        agent,
        observer: NO_STATEMENTS,
        ids: IDS,
        clock: steppingClock([ABSOLUTE_CEILING_MS]),
      },
      CASE,
      OPTIONS,
    );
    expect(measure.statuses).toEqual([200]);
    expect(measure.stoppedEarly).toBe(true);
    expect(measure.maxMs).toBe(ABSOLUTE_CEILING_MS);
  });

  it('fails the case when a statement sample answers a server error', async () => {
    const agent = fakeAgent([200, 200, 200, 200, 200, 503]);
    const measure = await measureRoute(
      { agent, observer: NO_STATEMENTS, ids: IDS },
      CASE,
      OPTIONS,
    );
    expect(measure.statuses).toEqual([200, 200, 200, 200, 200, 503]);
    expect(measure.stoppedEarly).toBe(true);
    expect(agent.sent).toHaveLength(5 + 1);
  });

  it('keeps a failed sample out of the statement count while a good one exists', async () => {
    const measure = await measureRoute(
      {
        agent: fakeAgent([200, 200, 200, 200, 200, 200, 503]),
        observer: countingObserver([10, 1]),
        ids: IDS,
      },
      CASE,
      OPTIONS,
    );
    expect(measure.stoppedEarly).toBe(true);
    expect(measure.totals.statements).toBe(10);
  });

  it('fails the case and drops the count of a statement sample that answered outside 2xx', async () => {
    const measure = await measureRoute(
      {
        agent: fakeAgent([200, 200, 200, 200, 200, 200, 429]),
        observer: countingObserver([10, 1]),
        ids: IDS,
      },
      CASE,
      OPTIONS,
    );
    expect(measure.statuses).toContain(429);
    expect(measure.totals.statements).toBe(10);
  });

  it('counts a statement sample at the ceiling in the slowest time only', async () => {
    const measure = await measureRoute(
      {
        agent: fakeAgent([200]),
        observer: NO_STATEMENTS,
        ids: IDS,
        clock: steppingClock([10, 10, 10, ABSOLUTE_CEILING_MS]),
      },
      CASE,
      { runs: 3, warmups: 0, samples: 3 },
    );
    expect(measure.statuses).toEqual([200, 200, 200, 200]);
    expect(measure.stoppedEarly).toBe(true);
    expect(measure.p50Ms).toBe(10);
    expect(measure.maxMs).toBe(ABSOLUTE_CEILING_MS);
  });

  it('stops in the warm up too, so a stuck route costs one request', async () => {
    const agent = fakeAgent([504]);
    const measure = await measureRoute(
      { agent, observer: NO_STATEMENTS, ids: IDS },
      CASE,
      { ...OPTIONS, warmups: 2 },
    );
    expect(measure.statuses).toEqual([504]);
    expect(measure.stoppedEarly).toBe(true);
  });
});

describe('routePassOptions', () => {
  it('lets BENCH_RUNS override the run count only', () => {
    expect(routePassOptions('L', { BENCH_RUNS: '3' })).toEqual({
      runs: 3,
      warmups: 1,
      samples: 3,
    });
    expect(routePassOptions('M', {})).toEqual({
      runs: 15,
      warmups: 2,
      samples: 3,
    });
  });

  it('refuses a run count that is not a positive integer', () => {
    expect(() => routePassOptions('S', { BENCH_RUNS: '0' })).toThrow();
  });
});
