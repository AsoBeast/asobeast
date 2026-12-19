import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MCP_TOOLS } from '@asobeast/mcp-tools';
import type { BenchIds } from './bench-ids';
import { EXCLUDED_ROUTES, ROUTE_CASES, toolTemplates } from './route-cases';

const REPOSITORY_ROOT = join(__dirname, '../../../../..');
const OPENAPI_DOCUMENT = join(
  REPOSITORY_ROOT,
  'docs/api-reference/openapi.json',
);

const SAMPLE_IDS: BenchIds = {
  operatorApp: 'bench-S-op-a0',
  operatorPlayApp: 'bench-S-op-a1',
  typicalApp: 'bench-S-0-a0',
  competitor: 'bench-S-op-a0-c0',
  keyword: 'bench-kw-ios-us-term-1',
  action: 'action-bench-S-op-a0-0',
  inspection: 'inspect-default-0',
  webhook: 'webhook-ws_default',
  localization: 'en-US',
  workspace: 'bench-S-w0',
  reviewMidpoint: '2026-06-18',
  rangeFrom: '2025-12-15',
  rangeTo: '2026-12-14',
};

function openApiGets(): string[] {
  const doc = JSON.parse(readFileSync(OPENAPI_DOCUMENT, 'utf8')) as {
    paths: Record<string, { get?: unknown }>;
  };
  return Object.entries(doc.paths)
    .filter(([, operations]) => operations.get)
    .map(([path]) => path);
}

const namedTemplates = (): string[] => [
  ...ROUTE_CASES.map((c) => c.template),
  ...Object.keys(EXCLUDED_ROUTES),
];

describe('route manifest', () => {
  it('reads the OpenAPI document from the repository root', () => {
    expect(existsSync(OPENAPI_DOCUMENT)).toBe(true);
  });

  it('measures or excludes every GET in the OpenAPI document', () => {
    const covered = new Set(namedTemplates());
    expect(openApiGets().filter((path) => !covered.has(path))).toEqual([]);
  });

  it('names no route the OpenAPI document lacks', () => {
    const known = new Set(openApiGets());
    expect(namedTemplates().filter((t) => !known.has(t))).toEqual([]);
  });

  it('never both measures and excludes a route', () => {
    expect(
      ROUTE_CASES.filter((c) => c.template in EXCLUDED_ROUTES).map(
        (c) => c.key,
      ),
    ).toEqual([]);
  });

  it('measures every route an MCP read tool calls, unless excluded', () => {
    const measured = new Set(ROUTE_CASES.map((c) => c.template));
    expect(
      toolTemplates(MCP_TOOLS).filter(
        (t) => !measured.has(t) && !(t in EXCLUDED_ROUTES),
      ),
    ).toEqual([]);
  });

  it('reads the deliveries of exactly one channel', () => {
    const deliveries = ROUTE_CASES.find(
      (c) => c.key === 'GET /alerts/deliveries',
    );
    expect(deliveries?.query?.(SAMPLE_IDS)).toEqual({
      webhookId: 'webhook-ws_default',
    });
  });

  it('gives every case a unique key', () => {
    const keys = ROUTE_CASES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('builds a path that fills every template parameter', () => {
    for (const c of ROUTE_CASES) {
      const filled = !/[{}]/.test(c.path(SAMPLE_IDS));
      expect({ key: c.key, filled }).toEqual({ key: c.key, filled: true });
    }
  });

  it('sends the widest ranges the web and the tools allow', () => {
    const query = (key: string) =>
      ROUTE_CASES.find((c) => c.key === key)?.query?.(SAMPLE_IDS);
    expect(query('GET /apps/{id}/rankings')).toEqual({
      from: '2025-12-15',
      to: '2026-12-14',
    });
    expect(query('GET /apps/{id}/peer-comparison')).toEqual({
      from: '2026-09-16',
      to: '2026-12-14',
    });
    expect(query('GET /apps/{id}/ratings-history')).toEqual({
      from: '2026-06-18',
      to: '2026-12-14',
    });
    expect(query('GET /apps/{id}/serp-movers')).toEqual({ days: '30' });
  });

  it('measures the heavy lists for the second persona and the token', () => {
    const keys = new Set(ROUTE_CASES.map((c) => c.key));
    for (const key of [
      'GET /apps as typical',
      'GET /jobs/run-status as typical',
      'GET /apps/{id}/keywords as operator-token',
      'GET /apps/{id}/rankings as operator-token',
      'GET /apps/{id}/keywords?app=play',
      'GET /apps/{id}/rankings?app=play',
    ]) {
      expect({ key, present: keys.has(key) }).toEqual({ key, present: true });
    }
  });
});
