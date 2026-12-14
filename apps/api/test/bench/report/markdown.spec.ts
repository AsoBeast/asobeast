import type { RouteMeasure } from '../measure/route-pass';
import { routeTable } from './markdown';
import type { RunResult } from './run-result';

function measure(key: string, p95Ms: number, bytes: number): RouteMeasure {
  return {
    key,
    template: key.slice(4),
    persona: 'operator',
    statuses: [200],
    p50Ms: p95Ms / 2,
    p95Ms,
    maxMs: p95Ms,
    bytes,
    stoppedEarly: false,
    totals: {
      statements: 4,
      rows: 10,
      blocks: 30,
      blocksRead: 2,
      tempBlocks: 0,
      slowestMs: 1.6,
    },
  };
}

function resultWith(routes: RouteMeasure[]): RunResult {
  return {
    size: 'S',
    stats: 'stale',
    startedAt: '2026-12-14T10:00:00.000Z',
    gitSha: 'abc1234',
    postgres: { server_version: '18.7' },
    routes,
  };
}

describe('routeTable', () => {
  it('sorts the slowest case first and shows kilobytes', () => {
    const table = routeTable(
      resultWith([
        measure('GET /apps', 12, 2048),
        measure('GET /apps/{id}/keywords', 340, 51200),
      ]),
    );
    const rows = table.split('\n').filter((line) => line.startsWith('| GET'));
    expect(rows[0]).toContain('GET /apps/{id}/keywords');
    expect(rows[0]).toContain('| 340 |');
    expect(rows[0]).toContain('| 50 |');
    expect(rows[1]).toContain('| 2 |');
  });

  it('names the size, the statistics and the commit above the table', () => {
    const table = routeTable(resultWith([measure('GET /apps', 12, 2048)]));
    expect(table.split('\n')[0]).toBe('S, stale statistics, abc1234');
  });

  it('marks a case that stopped early', () => {
    const stopped = { ...measure('GET /apps', 12, 2048), stoppedEarly: true };
    expect(routeTable(resultWith([stopped]))).toContain('GET /apps (stopped)');
  });

  it('prints plan warnings beside their case when plans were captured', () => {
    const result = {
      ...resultWith([measure('GET /apps', 12, 2048), measure('GET /a', 5, 1)]),
      plans: [
        {
          key: 'GET /apps',
          queryKey: 'q1',
          durationMs: 1,
          shape: 'Seq Scan[KeywordRanking]',
          warnings: ['seq scan on KeywordRanking'],
        },
        {
          key: 'GET /apps',
          queryKey: 'q2',
          durationMs: 1,
          shape: 'Seq Scan[KeywordRanking]',
          warnings: ['seq scan on KeywordRanking', 'sort spilled to disk'],
        },
      ],
    };
    const rows = routeTable(result).split('\n');
    expect(rows[2]).toMatch(/\| Plan warnings \|$/);
    expect(rows.find((r) => r.startsWith('| GET /apps |'))).toMatch(
      /\| seq scan on KeywordRanking; sort spilled to disk \|$/,
    );
    expect(rows.find((r) => r.startsWith('| GET /a |'))).toMatch(/\| {2}\|$/);
  });

  it('leaves the warnings column out when no plans were captured', () => {
    expect(
      routeTable(resultWith([measure('GET /apps', 12, 2048)])),
    ).not.toContain('Plan warnings');
  });
});
