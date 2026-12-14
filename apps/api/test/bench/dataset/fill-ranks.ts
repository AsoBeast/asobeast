import { Store } from '@prisma/client';
import { chartGenresOf } from '@asobeast/shared';
import { AUDIT_RUBRIC_VERSION } from '../../../src/audit/rubric';
import { APP_MARKETS_FROM, appMarketParams, appMarkets } from './app-markets';
import { type BenchSql, storeAppIdOf } from './bench-sql';
import { SHELF_DAYS, SHELF_SIZE } from './expected-rows';
import type { WorkspaceShape } from './sizes';

export const CATEGORY_RANK_COLLECTIONS = ['free', 'grossing'];

export function benchGenre(store: Store): string {
  return chartGenresOf(store)[1].id;
}

function categoryRankSql(sql: BenchSql): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  return `INSERT INTO "CategoryRank" ("appId", "date", "collection", "genre", "position", "depth", "createdAt")
    SELECT a.id, '${sql.anchor}'::date - d, c,
      CASE WHEN a.store = 'APP_STORE' THEN $8 ELSE $9 END,
      CASE WHEN ${h(`a.id || ':' || c || ':' || d`)} % 10 = 0 THEN NULL
           ELSE 1 + (${h(`a.id || ':' || c`)} % 150 + ${h(`a.id || ':' || c || ':' || d`)} % 21) END,
      200, ('${sql.anchor}'::date - d)::timestamp + interval '3 hours'
    FROM ${APP_MARKETS_FROM}
      CROSS JOIN LATERAL generate_series(0, a.history) d
      CROSS JOIN unnest($10::text[]) c
    WHERE a.is_primary AND a.stored_country IS NULL`;
}

function auditSql(sql: BenchSql): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  return `INSERT INTO "AuditScore" ("appId", "date", "overall", "coveredWeight", "totalWeight", "factors", "rubricVersion", "confidence", "createdAt")
    SELECT a.id, '${sql.anchor}'::date - d, 40 + ${h(`a.id || ':audit:' || (d / 7)`)} % 55, 80, 100,
      jsonb_build_array(
        jsonb_build_object('id', 'title', 'score', ${h(`a.id || ':t:' || (d / 7)`)} % 100),
        jsonb_build_object('id', 'description', 'score', ${h(`a.id || ':d:' || (d / 7)`)} % 100),
        jsonb_build_object('id', 'ratings', 'score', ${h(`a.id || ':r:' || (d / 7)`)} % 100)),
      '${AUDIT_RUBRIC_VERSION}', 0.8, ('${sql.anchor}'::date - d)::timestamp + interval '6 hours'
    FROM ${APP_MARKETS_FROM}
      CROSS JOIN LATERAL generate_series(1, a.history) d
    WHERE a.is_primary AND a.stored_country IS NULL`;
}

const SHELF_PAGES = `${APP_MARKETS_FROM}
      CROSS JOIN LATERAL generate_series(0, least(${SHELF_DAYS}, a.history + 1) - 1) d`;
const APP_STORE_PAGES = `WHERE a.store = 'APP_STORE'`;

function shelfEntrySql(sql: BenchSql): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const host = `($8::text[])[array_position($1::text[], a.id)]`;
  const primary = `($8::text[])[array_position($1::text[], a.primary_id)]`;
  return `INSERT INTO "ShelfEntry" ("store", "hostStoreAppId", "country", "date", "position", "listedStoreAppId")
    SELECT 'APP_STORE', ${host}, a.market, '${sql.anchor}'::date - d, p,
      CASE WHEN NOT a.is_primary AND ${h(`a.id || ':shelf:' || (d / 5)`)} % 3 = 0
             AND p = 1 + ${h(`a.id || ':slot'`)} % ${SHELF_SIZE}
           THEN ${primary}
           ELSE '8' || lpad(((${h(`a.id || ':' || (d / 9)`)} + p * 37) % 100000)::text, 8, '0') END
    FROM ${SHELF_PAGES}
      CROSS JOIN generate_series(1, ${SHELF_SIZE}) p
    ${APP_STORE_PAGES}`;
}

function shelfReadSql(sql: BenchSql): string {
  return `INSERT INTO "ShelfRead" ("store", "hostStoreAppId", "country", "date", "size", "capturedAt")
    SELECT 'APP_STORE', ($8::text[])[array_position($1::text[], a.id)], a.market, '${sql.anchor}'::date - d,
      ${SHELF_SIZE}, ('${sql.anchor}'::date - d)::timestamp + interval '4 hours 30 minutes'
    FROM ${SHELF_PAGES}
    ${APP_STORE_PAGES}`;
}

export async function fillRanks(
  sql: BenchSql,
  workspace: WorkspaceShape,
): Promise<void> {
  const markets = appMarkets(workspace);
  const params = appMarketParams(markets);
  await sql.insert('CategoryRank', workspace.id, categoryRankSql(sql), [
    ...params,
    benchGenre(Store.APP_STORE),
    benchGenre(Store.GOOGLE_PLAY),
    CATEGORY_RANK_COLLECTIONS,
  ]);
  await sql.insert('AuditScore', workspace.id, auditSql(sql), params);
  if (!markets.some((a) => a.store === Store.APP_STORE)) return;
  const storeIds = [...params, markets.map((a) => storeAppIdOf(a.store, a.id))];
  await sql.insert('ShelfEntry', workspace.id, shelfEntrySql(sql), storeIds);
  await sql.insert('ShelfRead', workspace.id, shelfReadSql(sql), storeIds);
}
