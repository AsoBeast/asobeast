import { DISCOVERY_SOURCES } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { searchSource } from '../../../src/store-providers/search-source';
import { type BenchSql, appId, keywordId } from './bench-sql';
import {
  ANNOTATIONS_PER_APP,
  INSPECTIONS_PER_WORKSPACE,
  dailyRunDays,
} from './expected-rows';
import { fillFeedback } from './fill-feedback';
import { fillRanks } from './fill-ranks';
import {
  DISCOVERIES_PER_APP,
  discoveryPhrase,
  trackedPhrases,
  trackingWindows,
} from './keyword-universe';
import type { DatasetShape, WorkspaceShape } from './sizes';

const EPOCH_AGE_DAYS = 366;

function discoverySql(sql: BenchSql): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const day = `('${sql.anchor}'::date - n % 30)`;
  return `INSERT INTO "KeywordDiscovery" ("appId", "workspaceId", "keywordId", "source", "relevance", "position", "depth", "resultCount", "checkedOn", "ownSearch", "seenAt", "dismissedAt", "createdAt")
    SELECT $1, $2, $3 || n, ($4::text[])[1 + n % array_length($4::text[], 1)],
      ${h(`$1 || ':rel:' || n`)} % 100,
      CASE WHEN n % 3 = 0 THEN NULL ELSE 1 + ${h(`$1 || ':pos:' || n`)} % 200 END,
      200, 200, ${day}, n % 5 = 0, ${day}::timestamp + interval '8 hours',
      CASE WHEN n % 10 = 0 THEN ${day}::timestamp + interval '9 hours' END,
      ${day}::timestamp + interval '8 hours'
    FROM generate_series(0, ${DISCOVERIES_PER_APP - 1}) n`;
}

function annotationSql(sql: BenchSql): string {
  return `INSERT INTO "AppAnnotation" ("id", "appId", "date", "label", "market", "tag", "createdAt")
    SELECT 'note-' || $1 || '-' || n, $1, '${sql.anchor}'::date - (n * $2 / ${ANNOTATIONS_PER_APP}),
      'Bench annotation ' || n, CASE WHEN n % 2 = 0 THEN $3 END, NULL,
      ('${sql.anchor}'::date - (n * $2 / ${ANNOTATIONS_PER_APP}))::timestamp
    FROM generate_series(0, ${ANNOTATIONS_PER_APP - 1}) n`;
}

function inspectionSql(sql: BenchSql): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const requested = `('${sql.anchor}'::date - n * 3)::timestamp + interval '10 hours'`;
  const status = `CASE WHEN n = 8 THEN 'PENDING' WHEN n = 9 THEN 'FAILED' ELSE 'DONE' END`;
  const results = `(SELECT jsonb_agg(jsonb_build_object(
      'position', p, 'storeAppId', 'bench-store-app-' || p, 'title', 'Bench app ' || p,
      'developer', 'Bench developer ' || p, 'iconUrl', NULL, 'ratingAvg', 4.2,
      'ratingCount', 1000 * p, 'releasedAt', NULL, 'updatedAt', NULL,
      'titleMatch', 'none', 'titleSegments', '[]'::jsonb) ORDER BY p)
    FROM generate_series(1, 50) p)`;
  return `INSERT INTO "KeywordInspection" ("id", "workspaceId", "keywordId", "status", "traffic", "difficulty", "resultCount", "results", "requestedAt", "startedAt", "completedAt")
    SELECT 'inspect-' || $1 || '-' || n, $1, ($2::text[])[1 + n], ${status},
      CASE WHEN n < 8 THEN (${h(`$1 || ':it:' || n`)} % 101) / 10.0 END,
      CASE WHEN n < 8 THEN (${h(`$1 || ':id:' || n`)} % 101) / 10.0 END,
      CASE WHEN n < 8 THEN 200 END,
      CASE WHEN n < 8 THEN ${results} END,
      ${requested}, ${requested}, CASE WHEN n <> 8 THEN ${requested} + interval '1 minute' END
    FROM generate_series(0, ${INSPECTIONS_PER_WORKSPACE - 1}) n`;
}

async function fillWorkspaceSignals(
  sql: BenchSql,
  workspace: WorkspaceShape,
  shape: DatasetShape,
): Promise<void> {
  for (const app of workspace.apps) {
    const prefix = keywordId(
      app.store,
      app.markets[0],
      discoveryPhrase(app.key, 0),
    ).slice(0, -1);
    await sql.insert('KeywordDiscovery', app.key, discoverySql(sql), [
      appId(app.key),
      workspace.id,
      prefix,
      [...DISCOVERY_SOURCES],
    ]);
    await sql.insert('AppAnnotation', app.key, annotationSql(sql), [
      appId(app.key),
      app.historyDays,
      app.markets[0],
    ]);
  }
  const window = trackingWindows(shape).find(
    (w) => w.workspaceId === workspace.id && w.recorder === w.primary.key,
  );
  if (!window) return;
  const keywords = trackedPhrases(window, INSPECTIONS_PER_WORKSPACE).map(
    (phrase) => keywordId(window.primary.store, window.market, phrase),
  );
  await sql.insert('KeywordInspection', workspace.id, inspectionSql(sql), [
    workspace.id,
    keywords,
  ]);
}

async function fillGlobals(sql: BenchSql, shape: DatasetShape): Promise<void> {
  if (!shape.globals) return;
  await sql.insert(
    'DailyRun',
    'daily runs',
    `INSERT INTO "DailyRun" ("date", "claimedBy", "startedAt", "fannedOutAt", "completedAt")
     SELECT '${sql.anchor}'::date - d, 'bench',
       ('${sql.anchor}'::date - d)::timestamp + interval '3 hours',
       ('${sql.anchor}'::date - d)::timestamp + interval '3 hours',
       ('${sql.anchor}'::date - d)::timestamp + interval '5 hours'
     FROM generate_series(1, $1::int) d`,
    [dailyRunDays(shape)],
  );
  await sql.insert(
    'SearchSourceEpoch',
    'epochs',
    `INSERT INTO "SearchSourceEpoch" ("store", "source", "firstSeenAt")
     SELECT s::"Store", src, ('${sql.anchor}'::date - ${EPOCH_AGE_DAYS})::timestamp
     FROM unnest($1::text[], $2::text[]) AS t(s, src)`,
    [
      [Store.APP_STORE, Store.GOOGLE_PLAY],
      [
        searchSource(Store.APP_STORE, 'direct'),
        searchSource(Store.GOOGLE_PLAY, 'direct'),
      ],
    ],
  );
}

export async function fillSignals(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  await fillFeedback(sql, shape);
  for (const workspace of shape.workspaces) {
    await fillRanks(sql, workspace);
    await fillWorkspaceSignals(sql, workspace, shape);
  }
  await fillGlobals(sql, shape);
}
