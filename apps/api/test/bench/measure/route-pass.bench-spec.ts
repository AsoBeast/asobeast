import { Client } from 'pg';
import { type BenchApp, startBenchApp } from '../app/bench-app';
import { assertBenchDatabase } from '../bench-database';
import { seedDataset } from '../dataset/seed-dataset';
import { type BenchIds, resolveBenchIds } from '../routes/bench-ids';
import { ROUTE_CASES } from '../routes/route-cases';
import {
  ROUTE_PASS_DEFAULTS,
  type RouteAgent,
  measureRoute,
  measureRoutes,
  routeAgentFor,
} from './route-pass';

const url = assertBenchDatabase(process.env.DATABASE_URL);
const MEASURED = ['GET /apps', 'GET /apps/{id}/keywords'];

function countingInFlight(agent: RouteAgent): RouteAgent & { peak(): number } {
  let inFlight = 0;
  let peak = 0;
  return {
    clearLimits: () => agent.clearLimits(),
    peak: () => peak,
    send: async (path, query) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      try {
        return await agent.send(path, query);
      } finally {
        inFlight -= 1;
      }
    },
  };
}

describe('route pass at S', () => {
  jest.setTimeout(600_000);
  let bench: BenchApp;
  let observer: Client;
  let ids: BenchIds;

  beforeAll(async () => {
    await seedDataset(url, 'S', 'fresh', { log: () => undefined });
    bench = await startBenchApp();
    observer = new Client({ connectionString: url });
    await observer.connect();
    ids = await resolveBenchIds(observer, 'S');
  });

  afterAll(async () => {
    await observer?.end();
    await bench?.close();
  });

  it('times every run and counts the statements behind a request', async () => {
    const cases = ROUTE_CASES.filter((c) => MEASURED.includes(c.key));
    const measures = await measureRoutes(
      bench,
      { observer, ids },
      cases,
      ROUTE_PASS_DEFAULTS.S,
    );
    expect(measures.map((m) => m.key)).toEqual(MEASURED);
    for (const measure of measures) {
      expect(measure.statuses.every((s) => s === 200)).toBe(true);
      expect(measure.statuses).toHaveLength(ROUTE_PASS_DEFAULTS.S.runs);
      expect(measure.totals.statements).toBeGreaterThan(0);
      expect(measure.p95Ms).toBeGreaterThanOrEqual(measure.p50Ms);
      expect(measure.bytes).toBeGreaterThan(0);
    }
  });

  it('sends one request at a time', async () => {
    const agent = countingInFlight(await routeAgentFor(bench, 'operator'));
    const keywords = ROUTE_CASES.find(
      (c) => c.key === 'GET /apps/{id}/keywords',
    );
    if (!keywords) throw new Error('manifest lost the keywords case');
    await measureRoute({ agent, observer, ids }, keywords, {
      runs: 5,
      warmups: 1,
      samples: 2,
    });
    expect(agent.peak()).toBe(1);
  });

  it('reads through the token the way the tools do', async () => {
    const tokenCase = ROUTE_CASES.find(
      (c) => c.key === 'GET /apps/{id}/keywords as operator-token',
    );
    if (!tokenCase) throw new Error('manifest lost the token case');
    const agent = await routeAgentFor(bench, 'operator-token');
    const measure = await measureRoute({ agent, observer, ids }, tokenCase, {
      runs: 2,
      warmups: 0,
      samples: 1,
    });
    expect(measure.statuses).toEqual([200, 200]);
  });
});
