import {
  ACTION_FORMULA_VERSION,
  ACTION_PRIORITIES,
  ACTION_RULE_CATEGORY,
  ACTION_RULES,
} from '@asobeast/shared';
import { actionEvidence } from './action-evidence';
import { APP_MARKETS_FROM, appMarketParams, appMarkets } from './app-markets';
import {
  type BenchSql,
  appId,
  keywordId,
  keywordText,
  hasher,
} from './bench-sql';
import {
  ACTIONS_PER_APP,
  ALERTS_PER_DAY,
  REVIEWS,
  alertDays,
  deliveryDays,
} from './expected-rows';
import { trackedPhrases, trackingWindows } from './keyword-universe';
import type { DatasetShape, WorkspaceShape } from './sizes';

const ALERT_EVENTS = [
  'rank.dropped',
  'rank.improved',
  'metadata.changed',
  'rating.dropped',
];
const KEYWORD_RULE_PREFIXES = ['keyword.', 'rank.', 'serp.'];

function reviewSql(sql: BenchSql): string {
  const h = hasher(sql);
  const score = `(ARRAY[1, 2, 3, 4, 4, 5, 5, 5, 5, 5])[1 + ${h(`a.id || ':score:' || n`)} % 10]`;
  const reviewed = `('${sql.anchor}'::date - (n * a.history / $8))::timestamp + (n % 24) * interval '1 hour'`;
  const replied = `CASE WHEN n % 3 = 0 THEN ${reviewed} + interval '1 day' END`;
  return `INSERT INTO "Review" ("id", "appId", "reviewId", "userName", "score", "title", "text", "version", "reviewedAt", "repliedAt", "replyText", "firstReviewedAt", "firstRepliedAt", "createdAt")
    SELECT 'rev-' || a.id || '-' || n, a.id, 'bench-review-' || n, 'Bench reviewer ' || ${h(`a.id || ':u:' || n`)} % 9000,
      ${score},
      'Bench review title ' || n,
      repeat('This app helps with my daily work and the latest update ', (1 + ${h(`a.id || ':len:' || n`)} % 7)::int),
      '1.' || (n % 12),
      ${reviewed},
      ${replied},
      CASE WHEN n % 3 = 0 THEN 'Thank you for the feedback.' END,
      ${reviewed},
      ${replied},
      ${reviewed}
    FROM ${APP_MARKETS_FROM}
      CROSS JOIN LATERAL generate_series(0, $8 - 1) n
    WHERE a.stored_country IS NULL`;
}

interface AlertSubject {
  app: string;
  name: string;
  store: string;
  country: string;
  keyword: string;
  text: string;
}

function alertSql(sql: BenchSql, days: number): string {
  const created = `(('${sql.anchor}'::date - d)::timestamp + interval '6 hours' + i * interval '1 minute')`;
  const app = `jsonb_build_object('id', $1::text, 'name', $2::text, 'store', $3::text, 'country', $4::text, 'iconUrl', NULL)`;
  const keyword = `jsonb_build_object('id', $5::text, 'text', $6::text, 'store', $3::text, 'country', $4::text)`;
  const occurred = `to_char(${created}, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
  const event = `($7::text[])[1 + i % 4]`;
  return `INSERT INTO "AlertEvent" ("id", "workspaceId", "event", "appId", "keywordId", "dedupeKey", "payload", "createdAt", "flushedAt")
    SELECT 'alert-' || $8 || '-' || d || '-' || i, $8, ${event}, $1,
      CASE WHEN i % 4 < 2 THEN $5 END,
      'bench-' || d || '-' || i,
      CASE i % 4
        WHEN 0 THEN jsonb_build_object('event', 'rank.dropped', 'occurredAt', ${occurred}, 'app', ${app}, 'keyword', ${keyword}, 'from', 5 + i % 10, 'to', 30 + i, 'fromDepth', 200, 'toDepth', 200, 'threshold', 10)
        WHEN 1 THEN jsonb_build_object('event', 'rank.improved', 'occurredAt', ${occurred}, 'app', ${app}, 'keyword', ${keyword}, 'from', 40 + i, 'to', 3 + i % 10, 'fromDepth', 200, 'toDepth', 200, 'threshold', 10)
        WHEN 2 THEN jsonb_build_object('event', 'metadata.changed', 'occurredAt', ${occurred}, 'app', ${app} || jsonb_build_object('isCompetitor', false), 'changes', jsonb_build_array(jsonb_build_object('field', 'title', 'before', 'Bench before', 'after', 'Bench after ' || d)))
        ELSE jsonb_build_object('event', 'rating.dropped', 'occurredAt', ${occurred}, 'app', ${app}, 'country', $4::text, 'from', 4.6, 'to', 4.4, 'fromCount', 5000, 'toCount', 5100, 'fromDate', to_char(${created} - interval '1 day', 'YYYY-MM-DD'), 'toDate', to_char(${created}, 'YYYY-MM-DD'), 'dropTenths', 2, 'version', '1.' || d)
      END,
      ${created},
      CASE WHEN d > 0 THEN ${created} + interval '1 hour' END
    FROM generate_series(0, ${days - 1}) d, generate_series(0, ${ALERTS_PER_DAY - 1}) i`;
}

function webhookSql(): string {
  return `INSERT INTO "Webhook" ("id", "workspaceId", "url", "events", "createdAt")
    VALUES ('webhook-' || $1, $1, 'https://bench.invalid/hook', $2::text[], $3::timestamp)`;
}

function deliverySql(sql: BenchSql, days: number): string {
  return `INSERT INTO "AlertDelivery" ("id", "channel", "webhookId", "event", "status", "attempt", "createdAt")
    SELECT 'delivery-' || $1 || '-' || d || '-' || i, 'webhook', 'webhook-' || $1,
      ($2::text[])[1 + i % 4], 'success', 1,
      ('${sql.anchor}'::date - d)::timestamp + interval '7 hours' + i * interval '1 minute'
    FROM generate_series(0, ${days - 1}) d, generate_series(0, ${ALERTS_PER_DAY - 1}) i`;
}

async function fillDeliveries(
  sql: BenchSql,
  workspace: WorkspaceShape,
): Promise<void> {
  const createdAt = `${sql.anchor} 00:00:00`;
  await sql.insert('Webhook', workspace.id, webhookSql(), [
    workspace.id,
    ALERT_EVENTS,
    createdAt,
  ]);
  await sql.insert(
    'AlertDelivery',
    workspace.id,
    deliverySql(sql, deliveryDays(workspace)),
    [workspace.id, ALERT_EVENTS],
  );
}

function alertSubject(
  workspace: WorkspaceShape,
  shape: DatasetShape,
): AlertSubject {
  const window = trackingWindows(shape).find(
    (w) => w.workspaceId === workspace.id && w.recorder === w.primary.key,
  );
  if (!window) throw new Error(`${workspace.id} tracks nothing`);
  const [phrase] = trackedPhrases(window, 1);
  return {
    app: appId(window.primary.key),
    name: `Bench ${window.primary.key}`,
    store: window.primary.store,
    country: window.market,
    keyword: keywordId(window.primary.store, window.market, phrase),
    text: keywordText(phrase),
  };
}

function actionSql(sql: BenchSql): string {
  const h = hasher(sql);
  const seen = `('${sql.anchor}'::date - (i * 3) % 90)::timestamp + interval '7 hours'`;
  const rule = `($2::text[])[1 + i % array_length($2::text[], 1)]`;
  const status = `CASE WHEN i < 30 THEN 'OPEN' WHEN i < 35 THEN 'SNOOZED' WHEN i < 50 THEN 'DONE' ELSE 'DISMISSED' END`;
  return `INSERT INTO "ActionItem" ("id", "workspaceId", "appId", "keywordId", "rule", "category", "store", "country", "fingerprint", "status", "priority", "impact", "formulaVersion", "evidence", "firstSeenAt", "lastSeenAt", "resolvedAt", "snoozedUntil", "closedAt", "createdAt", "updatedAt")
    SELECT 'action-' || t.app || '-' || i, $1, t.app,
      CASE WHEN ($5::text[])[1 + i % array_length($5::text[], 1)] = 'yes' THEN (k.keywords)[1 + i % array_length(k.keywords, 1)] END,
      ${rule},
      ($3::text[])[1 + i % array_length($3::text[], 1)],
      t.store::"Store", t.country,
      'bench-' || t.app || '-' || i,
      ${status},
      ($4::text[])[1 + i % 4],
      ${h(`t.app || ':impact:' || i`)} % 100,
      '${ACTION_FORMULA_VERSION}',
      ($10::jsonb[])[1 + i % array_length($10::jsonb[], 1)] || jsonb_build_object('since', to_char(${seen}, 'YYYY-MM-DD')),
      ${seen} - interval '14 days', ${seen},
      CASE WHEN i >= 35 AND i < 50 THEN ${seen} END,
      CASE WHEN i >= 30 AND i < 35 THEN '${sql.anchor}'::timestamp + interval '7 days' END,
      CASE WHEN i >= 35 THEN ${seen} END,
      ${seen} - interval '14 days', ${seen}
    FROM unnest($6::text[], $7::text[], $8::text[], $9::text[]) AS t(app, store, country, keyword_list)
      CROSS JOIN LATERAL (SELECT string_to_array(t.keyword_list, ',') AS keywords) k
      CROSS JOIN LATERAL generate_series(0, ${ACTIONS_PER_APP - 1}) i`;
}

async function fillActions(
  sql: BenchSql,
  workspace: WorkspaceShape,
  shape: DatasetShape,
): Promise<void> {
  const windows = trackingWindows(shape).filter(
    (w) =>
      w.workspaceId === workspace.id &&
      w.recorder === w.primary.key &&
      w.market === w.primary.markets[0],
  );
  await sql.insert('ActionItem', workspace.id, actionSql(sql), [
    workspace.id,
    [...ACTION_RULES],
    ACTION_RULES.map((rule) => ACTION_RULE_CATEGORY[rule]),
    [...ACTION_PRIORITIES],
    ACTION_RULES.map((rule) =>
      KEYWORD_RULE_PREFIXES.some((p) => rule.startsWith(p)) ? 'yes' : 'no',
    ),
    windows.map((w) => appId(w.primary.key)),
    windows.map((w) => w.primary.store),
    windows.map((w) => w.market),
    windows.map((w) =>
      trackedPhrases(w, w.primary.keywordsPerMarket)
        .map((phrase) => keywordId(w.primary.store, w.market, phrase))
        .join(','),
    ),
    ACTION_RULES.map((rule) => JSON.stringify(actionEvidence(rule))),
  ]);
}

export async function fillFeedback(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  for (const workspace of shape.workspaces) {
    const reviews =
      workspace.persona === 'operator' ? REVIEWS.operator : REVIEWS.light;
    await sql.insert('Review', workspace.id, reviewSql(sql), [
      ...appMarketParams(appMarkets(workspace)),
      reviews,
    ]);
    const subject = alertSubject(workspace, shape);
    await sql.insert(
      'AlertEvent',
      workspace.id,
      alertSql(sql, alertDays(workspace)),
      [
        subject.app,
        subject.name,
        subject.store,
        subject.country,
        subject.keyword,
        subject.text,
        ALERT_EVENTS,
        workspace.id,
      ],
    );
    await fillDeliveries(sql, workspace);
    await fillActions(sql, workspace, shape);
  }
}
