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
});
