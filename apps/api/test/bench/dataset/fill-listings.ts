import { Store } from '@prisma/client';
import { APP_MARKETS_FROM, appMarketParams, appMarkets } from './app-markets';
import { type BenchSql, appId, keywordText } from './bench-sql';
import { CHANGE_EVERY_DAYS, SNAPSHOT_DAYS, SCREENSHOTS } from './expected-rows';
import { trackedPhrases, trackingWindows } from './keyword-universe';
import { snapshotRaw } from './snapshot-raw';
import type { DatasetShape, WorkspaceShape } from './sizes';

const DESCRIPTION_WORDS = 600;
const FIELD_PHRASES = 7;
const CHANGE_FIELDS: Record<Store, string[]> = {
  APP_STORE: ['title', 'subtitle', 'description', 'version', 'screenshots'],
  GOOGLE_PLAY: ['title', 'summary', 'description', 'version', 'screenshots'],
};
const FIELD_LOCALIZATIONS: Record<string, string> = {
  us: 'en-US',
  gb: 'en-GB',
  de: 'de-DE',
};
const SHIPPED_LOCALIZATIONS: Record<string, string> = {
  us: 'es-MX',
  gb: 'en-GB',
  de: 'de-DE',
};

function snapshotSql(sql: BenchSql): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const day = `('${sql.anchor}'::date - d)`;
  const version = `'1.' || ((a.history - d) / 30)`;
  const count = `(1000 + ${h('a.id')} % 50000 + (a.history - d) * 7)`;
  return `INSERT INTO "AppSnapshot" ("id", "appId", "country", "localization", "title", "subtitle", "summary", "description", "ratingAvg", "ratingCount", "ratingHistogram", "price", "version", "releasedAt", "storeUpdatedAt", "raw", "capturedAt")
    SELECT 'snap-' || a.id || '-' || a.market || '-' || d, a.id, a.stored_country, NULL,
      'Bench ' || a.id,
      CASE WHEN a.store = 'APP_STORE' THEN 'Bench subtitle ' || ${h(`a.id || ':sub:' || (d / 45)`)} % 1000 END,
      CASE WHEN a.store = 'GOOGLE_PLAY' THEN 'Bench short description ' || ${h(`a.id || ':sum:' || (d / 45)`)} % 1000 END,
      w.text,
      round((3.5 + (${h(`a.id || ':avg:' || (d / 10)`)} % 15) / 10.0)::numeric, 2),
      ${count},
      CASE WHEN a.store = 'GOOGLE_PLAY' THEN jsonb_build_object('1', ${count} / 20, '2', ${count} / 20, '3', ${count} / 10, '4', ${count} / 5, '5', ${count} - ${count} / 20 * 2 - ${count} / 10 - ${count} / 5) END,
      0, ${version},
      ('${sql.anchor}'::date - a.history - 400)::timestamp,
      ('${sql.anchor}'::date - d - ((a.history - d) % 30))::timestamp,
      (CASE WHEN a.store = 'APP_STORE' THEN $8::jsonb ELSE $9::jsonb END) || jsonb_build_object('title', 'Bench ' || a.id, 'version', ${version}, 'description', w.text),
      ${day}::timestamp + interval '4 hours 30 minutes'
    FROM ${APP_MARKETS_FROM}
      CROSS JOIN LATERAL generate_series(0, least(${SNAPSHOT_DAYS}, a.history + 1) - 1) d
      CROSS JOIN LATERAL (
        SELECT string_agg('w' || ${h(`a.id || ':' || d || ':' || i`)} % 100000, ' ') AS text
        FROM generate_series(1, ${DESCRIPTION_WORDS}) i
      ) w`;
}

function screenshotSql(sql: BenchSql): string {
  return `INSERT INTO "SnapshotScreenshot" ("snapshotId", "workspaceId", "position", "url", "assetKey", "status", "caption", "readAt")
    SELECT 'snap-' || a.id || '-' || a.market || '-' || d, $8, p,
      'https://bench.invalid/' || a.id || '/' || d || '/' || p || '.png',
      'bench/snap-' || a.id || '-' || a.market || '-' || d || '/' || p || '.png',
      'done',
      CASE WHEN p % 2 = 0 THEN 'Bench caption ' || p || ' for ' || a.id END,
      ('${sql.anchor}'::date - d)::timestamp + interval '5 hours'
    FROM ${APP_MARKETS_FROM}
      CROSS JOIN LATERAL generate_series(0, least(${SNAPSHOT_DAYS}, a.history + 1) - 1) d
      CROSS JOIN LATERAL generate_series(1, CASE WHEN a.is_primary THEN ${SCREENSHOTS.primary} ELSE ${SCREENSHOTS.competitor} END) p`;
}

function changeSql(sql: BenchSql): string {
  return `INSERT INTO "ChangeEvent" ("id", "appId", "country", "localization", "field", "before", "after", "capturedAt")
    SELECT 'chg-' || a.id || '-' || i, a.id, NULL, NULL,
      (string_to_array(CASE WHEN a.store = 'APP_STORE' THEN $8 ELSE $9 END, ','))[1 + i % 5],
      'Bench before ' || i, 'Bench after ' || i,
      ('${sql.anchor}'::date - i * ${CHANGE_EVERY_DAYS})::timestamp + interval '4 hours 30 minutes'
    FROM ${APP_MARKETS_FROM}
      CROSS JOIN LATERAL generate_series(1, a.history / ${CHANGE_EVERY_DAYS}) i
    WHERE a.stored_country IS NULL`;
}

async function fillFields(
  sql: BenchSql,
  workspace: WorkspaceShape,
  shape: DatasetShape,
): Promise<void> {
  const windows = trackingWindows(shape).filter(
    (w) =>
      w.workspaceId === workspace.id &&
      w.recorder === w.primary.key &&
      w.primary.store === Store.APP_STORE,
  );
  if (windows.length === 0) return;
  const fields = windows.map((w) => [
    appId(w.primary.key),
    FIELD_LOCALIZATIONS[w.market],
    trackedPhrases(w, FIELD_PHRASES).map(keywordText).join(','),
  ]);
  await sql.insert(
    'KeywordField',
    workspace.id,
    `INSERT INTO "KeywordField" ("appId", "workspaceId", "localization", "phrases", "updatedAt")
     SELECT t.app, $4, t.localization, string_to_array(t.phrases, ','), '${sql.anchor}'::timestamp
     FROM unnest($1::text[], $2::text[], $3::text[]) AS t(app, localization, phrases)`,
    [
      fields.map((f) => f[0]),
      fields.map((f) => f[1]),
      fields.map((f) => f[2]),
      workspace.id,
    ],
  );
  await sql.insert(
    'AppLocalization',
    workspace.id,
    `INSERT INTO "AppLocalization" ("appId", "workspaceId", "localization", "origin", "createdAt")
     SELECT t.app, $3, t.localization, 'detected', '${sql.anchor}'::timestamp
     FROM unnest($1::text[], $2::text[]) AS t(app, localization)`,
    [
      windows.map((w) => appId(w.primary.key)),
      windows.map((w) => SHIPPED_LOCALIZATIONS[w.market]),
      workspace.id,
    ],
  );
}

export async function fillListings(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  for (const workspace of shape.workspaces) {
    const params = appMarketParams(appMarkets(workspace));
    await sql.insert('AppSnapshot', workspace.id, snapshotSql(sql), [
      ...params,
      JSON.stringify(snapshotRaw(Store.APP_STORE)),
      JSON.stringify(snapshotRaw(Store.GOOGLE_PLAY)),
    ]);
    await sql.insert('SnapshotScreenshot', workspace.id, screenshotSql(sql), [
      ...params,
      workspace.id,
    ]);
    await sql.insert('ChangeEvent', workspace.id, changeSql(sql), [
      ...params,
      CHANGE_FIELDS.APP_STORE.join(','),
      CHANGE_FIELDS.GOOGLE_PLAY.join(','),
    ]);
    await fillFields(sql, workspace, shape);
  }
}
