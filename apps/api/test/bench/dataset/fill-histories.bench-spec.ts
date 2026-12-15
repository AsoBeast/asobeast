import { CURRENT_FORMULA_VERSIONS } from '@asobeast/shared';
import type { BenchSql } from './bench-sql';
import {
  countRows,
  firstRow,
  openSpecSql,
  truncateBench,
} from './bench-spec-db';
import { expectedRows } from './expected-rows';
import { fillMetrics } from './fill-metrics';
import { fillRankings } from './fill-rankings';
import { fillSerp } from './fill-serp';
import { fillTenants } from './fill-tenants';
import { shapeOf } from './sizes';

const HISTORY_TABLES = [
  'KeywordRanking',
  'SerpEntry',
  'KeywordMetric',
  'SearchTermPopularity',
] as const;

describe('histories at S', () => {
  jest.setTimeout(300_000);
  let sql: BenchSql;

  const refill = async () => {
    await truncateBench(sql);
    sql.inserted.clear();
    await fillTenants(sql, shapeOf('S'));
    await fillRankings(sql, shapeOf('S'));
    await fillSerp(sql, shapeOf('S'));
    await fillMetrics(sql, shapeOf('S'));
  };

  const checksum = async (table: string) =>
    (
      await firstRow<{ sum: string }>(
        sql,
        `SELECT md5(string_agg(t::text, ',' ORDER BY t::text)) AS sum FROM "${table}" t`,
      )
    ).sum;

  beforeAll(async () => {
    sql = await openSpecSql();
    await refill();
  });

  afterAll(() => sql.close());

  it('writes exactly the expected history rows', async () => {
    const expected = expectedRows(shapeOf('S'));
    for (const table of HISTORY_TABLES) {
      expect({ table, n: await countRows(sql, table) }).toEqual({
        table,
        n: expected[table],
      });
      expect({ table, n: sql.inserted.get(table) }).toEqual({
        table,
        n: expected[table],
      });
    }
  });

  it('ends every history on the anchor day and reaches one day past retention', async () => {
    expect(
      await firstRow(
        sql,
        'SELECT max(date)::text AS newest, min(date)::text AS oldest FROM "KeywordRanking"',
      ),
    ).toEqual({ newest: '2026-12-13', oldest: '2026-11-13' });
  });

  it('mixes ranked, unranked and empty searches', async () => {
    const mix = await firstRow<{ unranked: number; empty: number }>(
      sql,
      `SELECT count(*) FILTER (WHERE position IS NULL)::float / count(*) AS unranked, count(*) FILTER (WHERE "resultCount" = 0)::int AS empty FROM "KeywordRanking"`,
    );
    expect(mix.unranked).toBeGreaterThan(0.15);
    expect(mix.unranked).toBeLessThan(0.35);
    expect(mix.empty).toBeGreaterThan(0);
  });

  it('stores only empty searches with a zero result count and no position', async () => {
    expect(
      await firstRow(
        sql,
        'SELECT count(*)::int AS n FROM "KeywordRanking" WHERE "resultCount" = 0 AND position IS NOT NULL',
      ),
    ).toEqual({ n: 0 });
  });

  it('keeps positions 11 to 50 only for the deep window', async () => {
    const deep = await firstRow<{ age: number }>(
      sql,
      `SELECT max(('2026-12-13'::date - date))::int AS age FROM "SerpEntry" WHERE position > 10`,
    );
    expect(deep.age).toBeLessThanOrEqual(30);
  });

  it('places tracked apps in the top ten of some searches', async () => {
    const placed = await firstRow<{ n: number }>(
      sql,
      `SELECT count(DISTINCT s."keywordId")::int AS n FROM "SerpEntry" s JOIN "App" a ON a."storeAppId" = s."storeAppId" WHERE s.position <= 10`,
    );
    expect(placed.n).toBeGreaterThan(0);
  });

  it('writes the current formula version on every score', async () => {
    expect(
      await firstRow(
        sql,
        `SELECT count(*)::int AS n FROM "KeywordMetric" m JOIN "Keyword" k ON k.id = m."keywordId" WHERE m."formulaVersion" <> CASE k.store WHEN 'APP_STORE' THEN $1 ELSE $2 END`,
        [
          CURRENT_FORMULA_VERSIONS.APP_STORE,
          CURRENT_FORMULA_VERSIONS.GOOGLE_PLAY,
        ],
      ),
    ).toEqual({ n: 0 });
  });

  it('writes the same rows on a second run', async () => {
    const before = await checksum('KeywordRanking');
    const serp = await checksum('SerpEntry');
    await refill();
    expect(await checksum('KeywordRanking')).toBe(before);
    expect(await checksum('SerpEntry')).toBe(serp);
  });
});
