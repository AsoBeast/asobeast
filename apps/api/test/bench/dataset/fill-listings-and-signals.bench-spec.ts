import { Store } from '@prisma/client';
import { parseActionEvidence } from '../../../src/actions/actions.mapper';
import {
  AUDIT_MAX_FACTOR_SCORE,
  AUDIT_MIN_WEIGHT,
  AUDIT_WEAK_SCORE,
} from '../../../src/actions/rules/audit-fix-factor';
import { searchSource } from '../../../src/store-providers/search-source';
import type { BenchSql } from './bench-sql';
import {
  allRows,
  countRows,
  firstRow,
  openSpecSql,
  truncateBench,
} from './bench-spec-db';
import { type BenchTable, expectedRows } from './expected-rows';
import { fillCharts } from './fill-charts';
import { fillListings } from './fill-listings';
import { fillSignals } from './fill-signals';
import { fillTenants } from './fill-tenants';
import { baseShape, shapeOf } from './sizes';

const OWNED_TABLES: BenchTable[] = [
  'AppSnapshot',
  'SnapshotScreenshot',
  'ChangeEvent',
  'KeywordField',
  'AppLocalization',
  'Review',
  'AlertEvent',
  'Webhook',
  'AlertDelivery',
  'ActionItem',
  'CategoryRank',
  'AuditScore',
  'ShelfEntry',
  'ShelfRead',
  'DailyRun',
  'KeywordDiscovery',
  'AppAnnotation',
  'KeywordInspection',
  'SearchSourceEpoch',
  'ChartCapture',
  'ChartEntry',
];

describe('listings, signals and charts at S', () => {
  jest.setTimeout(300_000);
  let sql: BenchSql;

  beforeAll(async () => {
    sql = await openSpecSql();
    await truncateBench(sql);
    await fillTenants(sql, shapeOf('S'));
    await fillListings(sql, shapeOf('S'));
    await fillSignals(sql, shapeOf('S'));
    await fillCharts(sql, shapeOf('S'));
  });

  afterAll(() => sql.close());

  it('writes exactly the expected rows for every table it owns', async () => {
    const expected = expectedRows(shapeOf('S'));
    for (const table of OWNED_TABLES) {
      expect({ table, n: await countRows(sql, table) }).toEqual({
        table,
        n: expected[table],
      });
      expect({ table, n: sql.inserted.get(table) ?? 0 }).toEqual({
        table,
        n: expected[table],
      });
    }
  });

  it('gives every snapshot a raw document of a few kilobytes', async () => {
    const raw = await firstRow<{ smallest: number }>(
      sql,
      'SELECT min(pg_column_size(raw))::int AS smallest FROM "AppSnapshot"',
    );
    expect(raw.smallest).toBeGreaterThan(2_000);
  });

  it('stores descriptions TOAST cannot shrink to nothing', async () => {
    const description = await firstRow<{ smallest: number }>(
      sql,
      'SELECT min(pg_column_size(description))::int AS smallest FROM "AppSnapshot"',
    );
    expect(description.smallest).toBeGreaterThan(2_000);
  });

  it('stores the home listing with a null country and the default localization as null', async () => {
    expect(
      await firstRow(
        sql,
        `SELECT count(*) FILTER (WHERE country IS NULL)::int AS home, count(*) FILTER (WHERE localization IS NOT NULL)::int AS tagged FROM "AppSnapshot" WHERE "appId" = 'bench-S-op-a0'`,
      ),
    ).toEqual({ home: 31, tagged: 0 });
  });

  it('delivers alerts to one webhook per workspace as far back as the alerts', async () => {
    expect(
      await firstRow(
        sql,
        `SELECT count(DISTINCT d."webhookId")::int AS hooks, max(d."createdAt"::date) - min(d."createdAt"::date) = (SELECT max("createdAt"::date) - min("createdAt"::date) FROM "AlertEvent") AS "sameReach" FROM "AlertDelivery" d JOIN "Webhook" w ON w.id = d."webhookId"`,
      ),
    ).toEqual({ hooks: shapeOf('S').workspaces.length, sameReach: true });
  });

  it('leaves one unflushed day of alerts per workspace', async () => {
    expect(
      await firstRow(
        sql,
        'SELECT count(DISTINCT "workspaceId")::int AS n FROM "AlertEvent" WHERE "flushedAt" IS NULL',
      ),
    ).toEqual({ n: shapeOf('S').workspaces.length });
  });

  it('reaches one day past each retention window', async () => {
    expect(
      await firstRow(
        sql,
        `SELECT max('2026-12-13'::date - date)::int AS age FROM "ChartCapture"`,
      ),
    ).toEqual({ age: 366 });
  });

  it('records a shelf read for every page and day it lists', async () => {
    expect(
      await firstRow(
        sql,
        `SELECT count(*)::int AS n FROM "ShelfEntry" e LEFT JOIN "ShelfRead" r USING (store, "hostStoreAppId", country, date) WHERE r.size IS NULL`,
      ),
    ).toEqual({ n: 0 });
  });

  it('dates the search source a year back, so closed days exist', async () => {
    expect(
      await allRows(
        sql,
        `SELECT store::text, source, ('2026-12-13'::date - "firstSeenAt"::date)::int AS age FROM "SearchSourceEpoch" ORDER BY store`,
      ),
    ).toEqual([
      {
        store: 'APP_STORE',
        source: searchSource(Store.APP_STORE, 'direct'),
        age: 366,
      },
      {
        store: 'GOOGLE_PLAY',
        source: searchSource(Store.GOOGLE_PLAY, 'direct'),
        age: 366,
      },
    ]);
  });

  it('settles every screenshot as read when it has a caption and blank when not', async () => {
    const rows = await allRows<{ status: string; captioned: boolean }>(
      sql,
      `SELECT DISTINCT status, caption IS NOT NULL AS captioned FROM "SnapshotScreenshot" ORDER BY status`,
    );
    expect(rows).toEqual([
      { status: 'blank', captioned: false },
      { status: 'read', captioned: true },
    ]);
  });

  it('seeds action evidence the Action Center reads whole', async () => {
    const rows = await allRows<{ rule: string; evidence: unknown }>(
      sql,
      `SELECT DISTINCT ON (rule) rule, evidence FROM "ActionItem" ORDER BY rule`,
    );
    const unreadable = rows
      .filter((row) => parseActionEvidence(row.rule, row.evidence) === null)
      .map((row) => row.rule);
    expect(unreadable).toEqual([]);
  });

  it('seeds audit factors the Action Center reads, one of them weak', async () => {
    const rows = await allRows<{
      unreadable: number;
      weak: number;
      audits: number;
    }>(
      sql,
      `SELECT
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM jsonb_array_elements(factors) f
           WHERE jsonb_typeof(f->'weight') <> 'number'
              OR (f->>'score')::numeric NOT BETWEEN 0 AND $1))::int AS unreadable,
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM jsonb_array_elements(factors) f
           WHERE f->>'id' = 'description'
             AND (f->>'weight')::numeric >= $2
             AND (f->>'score')::numeric < $3))::int AS weak,
         count(*)::int AS audits
       FROM "AuditScore"`,
      [AUDIT_MAX_FACTOR_SCORE, AUDIT_MIN_WEIGHT, AUDIT_WEAK_SCORE],
    );
    expect(rows[0]).toEqual({
      unreadable: 0,
      weak: rows[0].audits,
      audits: expect.any(Number),
    });
    expect(rows[0].audits).toBeGreaterThan(0);
  });

  it('writes no global rows for the base shape', async () => {
    await fillTenants(sql, baseShape());
    await fillSignals(sql, baseShape());
    await fillCharts(sql, baseShape());
    expect(await countRows(sql, 'DailyRun')).toBe(
      expectedRows(shapeOf('S')).DailyRun,
    );
    expect(await countRows(sql, 'ChartCapture')).toBe(
      expectedRows(shapeOf('S')).ChartCapture,
    );
  });
});
