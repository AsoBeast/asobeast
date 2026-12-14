import { Store } from '@prisma/client';
import { type BenchSql, keywordId, storeAppIdOf } from './bench-sql';
import { groupLabel, keywordChunks } from './expected-rows';
import { keywordGroups } from './keyword-universe';
import { RETENTION_DAYS, type DatasetShape } from './sizes';

export const SERP_POOL_SIZE = 5000;

export function poolIdSql(store: Store, index: string): string {
  return store === Store.APP_STORE
    ? `'bench-store-app-' || (${index})`
    : `'com.bench.pool' || (${index})`;
}

function serpSql(sql: BenchSql, store: Store): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const poolIndex = `(${h(`s.id || ':' || (d / 7)`)} + s.p * 101) % ${SERP_POOL_SIZE}`;
  return `WITH k AS (
      SELECT * FROM unnest($1::text[], $2::int[], $3::int[], $4::text[]) AS k(id, top, deep, trackers)
    ), s AS (
      SELECT k.id, k.top, k.deep, p, (
        SELECT u.t FROM unnest(string_to_array(k.trackers, ',')) WITH ORDINALITY AS u(t, o)
        WHERE p <= 10 AND ${h('k.id')} % 10 < 3 AND 1 + ${h(`k.id || ':' || u.t`)} % 10 = p
        ORDER BY u.o LIMIT 1
      ) AS placed
      FROM k, generate_series(1, 50) p
    ), e AS (
      SELECT s.id, s.p, d, coalesce(s.placed, ${poolIdSql(store, poolIndex)}) AS app
      FROM s, generate_series(0, CASE WHEN s.p <= 10 THEN s.top ELSE s.deep END) d
    )
    INSERT INTO "SerpEntry" ("keywordId", "date", "position", "storeAppId", "title", "developer", "iconUrl", "ratingAvg", "ratingCount", "createdAt")
    SELECT e.id, '${sql.anchor}'::date - e.d, e.p, e.app, 'Bench app ' || e.app,
      'Bench developer ' || ${h('e.app')} % 400,
      'https://bench.invalid/' || e.app || '.png',
      3 + (${h(`e.app || ':r'`)} % 20) / 10.0,
      ${h(`e.app || ':c'`)} % 200001,
      ('${sql.anchor}'::date - e.d)::timestamp + interval '4 hours'
    FROM e
    ON CONFLICT DO NOTHING`;
}

export async function fillSerp(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  for (const group of keywordGroups(shape)) {
    const statement = serpSql(sql, group.store);
    for (const [index, chunk] of keywordChunks(group).entries()) {
      await sql.insert('SerpEntry', groupLabel(group, index), statement, [
        chunk.map((k) => keywordId(group.store, group.country, k.phrase)),
        chunk.map((k) => Math.min(RETENTION_DAYS.serp, k.history)),
        chunk.map((k) => Math.min(RETENTION_DAYS.serpDeep, k.history)),
        chunk.map((k) =>
          k.trackers.map((key) => storeAppIdOf(group.store, key)).join(','),
        ),
      ]);
    }
  }
}
