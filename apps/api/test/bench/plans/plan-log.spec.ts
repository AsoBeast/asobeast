import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitByRoute } from './plan-log';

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

  it('reads nothing from an empty log', () => {
    expect(splitByRoute('')).toEqual([]);
  });
});
