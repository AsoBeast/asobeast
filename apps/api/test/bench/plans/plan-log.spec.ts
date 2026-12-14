import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { markedRoutes, splitByRoute } from './plan-log';

const LOG = readFileSync(join(__dirname, 'fixtures/postgres-log.txt'), 'utf8');

describe('splitByRoute', () => {
  it('assigns each plan to the route marker before it', () => {
    const routes = splitByRoute(LOG);
    expect(routes.map((r) => [r.key, r.plans.length])).toEqual([
      ['GET /apps', 0],
      ['GET /apps/{id}/keywords', 2],
    ]);
    expect(routes[1].plans[0].durationMs).toBeGreaterThan(0);
    expect(routes[1].plans[0].plan['Node Type']).toBeDefined();
    expect(routes[1].plans[0].queryText).toContain('SELECT');
  });

  it('drops plans logged before the first marker', () => {
    const routes = splitByRoute(LOG);
    const all = routes.flatMap((r) => r.plans.map((p) => p.queryText));
    expect(all.some((text) => text.includes('before_any_route'))).toBe(false);
  });

  it('skips a plan whose json was cut off and keeps the rest', () => {
    const cut = [
      '2026-01-02 03:04:05.000 UTC [7] LOG:  bench-route GET /a',
      '2026-01-02 03:04:05.100 UTC [8] LOG:  duration: 1.5 ms  plan:',
      '\t{ "Query Text": "SELECT 1", "Plan": {',
      '2026-01-02 03:04:05.200 UTC [9] LOG:  duration: 2.5 ms  plan:',
      '\t{ "Query Text": "SELECT 2", "Plan": { "Node Type": "Result" } }',
    ].join('\n');
    expect(
      splitByRoute(cut).map((r) => [r.key, r.plans.map((p) => p.queryText)]),
    ).toEqual([['GET /a', ['SELECT 2']]]);
  });

  it('reads nothing from an empty log', () => {
    expect(splitByRoute('')).toEqual([]);
  });
});

describe('markedRoutes', () => {
  it('refuses a log that holds none of the route markers it was sent', () => {
    expect(() =>
      markedRoutes('2026-12-14 10:00:00.000 UTC [1] LOG:  ready\n'),
    ).toThrow('no route marker reached the bench postgres log');
  });
});
