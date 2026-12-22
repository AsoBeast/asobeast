import * as argon2 from 'argon2';
import { TERMS_VERSION } from '../../../src/auth/terms-acceptance';
import {
  type BenchSql,
  type Column,
  appId,
  daySql,
  insertRows,
  keywordId,
  keywordText,
  storeAppIdOf,
} from './bench-sql';
import {
  DISCOVERIES_PER_APP,
  competitorKeys,
  discoveryPhrase,
  keywordGroups,
  primaryApps,
  trackedPhrases,
  trackingWindows,
} from './keyword-universe';
import {
  BASE_OWNER_EMAIL,
  BENCH_TOKEN,
  BENCH_TOKEN_DIGEST,
  benchPassword,
  lightOwnerEmail,
  personaEmail,
} from './personas';
import type { AppShape, DatasetShape, WorkspaceShape } from './sizes';

export const BENCH_TOKEN_ID = 'bench-token';

export function userIdOf(workspaceId: string): string {
  return `bench-user-${workspaceId}`;
}

function ownerEmail(workspace: WorkspaceShape, lightIndex: number): string {
  if (workspace.persona) return personaEmail(workspace.persona);
  return workspace.id.startsWith('bench-base-')
    ? BASE_OWNER_EMAIL
    : lightOwnerEmail(lightIndex);
}

function planOf(workspace: WorkspaceShape, lightIndex: number): string {
  if (workspace.persona === 'operator' || workspace.persona === 'portfolio') {
    return 'ultimate';
  }
  return lightIndex % 2 === 0 ? 'free' : 'indie';
}

function historyOf(workspace: WorkspaceShape): number {
  return Math.max(...workspace.apps.map((a) => a.historyDays));
}

const WORKSPACE_COLUMNS: Column[] = [
  { name: 'id', type: 'text' },
  { name: 'name', type: 'text' },
  { name: 'plan', type: 'text' },
  { name: 'createdAt', type: 'timestamp' },
];

const USER_COLUMNS: Column[] = [
  { name: 'id', type: 'text' },
  { name: 'workspaceId', type: 'text' },
  { name: 'email', type: 'text' },
  { name: 'passwordHash', type: 'text' },
  { name: 'name', type: 'text' },
  { name: 'role', type: 'text' },
  { name: 'emailVerifiedAt', type: 'timestamp' },
  { name: 'termsAcceptedAt', type: 'timestamp' },
  { name: 'termsVersion', type: 'text' },
  { name: 'createdAt', type: 'timestamp' },
  { name: 'updatedAt', type: 'timestamp' },
];

const APP_COLUMNS: Column[] = [
  { name: 'id', type: 'text' },
  { name: 'workspaceId', type: 'text' },
  { name: 'store', type: '"Store"' },
  { name: 'storeAppId', type: 'text' },
  { name: 'country', type: 'text' },
  { name: 'name', type: 'text' },
  { name: 'iconUrl', type: 'text' },
  { name: 'isCompetitor', type: 'bool' },
  { name: 'primaryAppId', type: 'text' },
  { name: 'createdAt', type: 'timestamp' },
];

const KEYWORD_COLUMNS: Column[] = [
  { name: 'id', type: 'text' },
  { name: 'text', type: 'text' },
  { name: 'store', type: '"Store"' },
  { name: 'country', type: 'text' },
  { name: 'createdAt', type: 'timestamp' },
];

const TOKEN_COLUMNS: Column[] = [
  { name: 'id', type: 'text' },
  { name: 'userId', type: 'text' },
  { name: 'name', type: 'text' },
  { name: 'tokenHash', type: 'text' },
  { name: 'prefix', type: 'text' },
  { name: 'scope', type: 'text' },
  { name: 'createdAt', type: 'timestamp' },
];

function createdAt(sql: BenchSql, daysBack: number): string {
  const day = new Date(`${sql.anchor}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - daysBack);
  return day.toISOString();
}

function appRows(
  sql: BenchSql,
  workspace: WorkspaceShape,
  app: AppShape,
): unknown[][] {
  const row = (key: string, primary: string | null) => [
    appId(key),
    workspace.id,
    app.store,
    storeAppIdOf(app.store, key),
    app.markets[0],
    `Bench ${key}`,
    `https://bench.invalid/${key}.png`,
    primary !== null,
    primary,
    createdAt(sql, app.historyDays + 1),
  ];
  return [
    row(app.key, null),
    ...competitorKeys(app).map((key) => row(key, appId(app.key))),
  ];
}

async function fillWorkspace(
  sql: BenchSql,
  workspace: WorkspaceShape,
  lightIndex: number,
  passwordHash: string,
): Promise<void> {
  const born = createdAt(sql, historyOf(workspace) + 1);
  const verified = createdAt(sql, 0);
  await insertRows(
    sql,
    { table: 'Workspace', label: workspace.id, columns: WORKSPACE_COLUMNS },
    [
      [
        workspace.id,
        `Bench ${workspace.id}`,
        planOf(workspace, lightIndex),
        born,
      ],
    ],
  );
  await insertRows(
    sql,
    { table: 'User', label: workspace.id, columns: USER_COLUMNS },
    [
      [
        userIdOf(workspace.id),
        workspace.id,
        ownerEmail(workspace, lightIndex),
        passwordHash,
        `Owner ${workspace.id}`,
        'owner',
        verified,
        verified,
        TERMS_VERSION,
        born,
        verified,
      ],
    ],
  );
  await insertRows(
    sql,
    { table: 'App', label: workspace.id, columns: APP_COLUMNS },
    workspace.apps.flatMap((app) => appRows(sql, workspace, app)),
  );
}

async function fillKeywords(sql: BenchSql, shape: DatasetShape): Promise<void> {
  const born = createdAt(sql, 366);
  for (const group of keywordGroups(shape)) {
    await insertRows(
      sql,
      {
        table: 'Keyword',
        label: `${group.store}:${group.country}`,
        columns: KEYWORD_COLUMNS,
      },
      group.keywords.map(({ phrase }) => [
        keywordId(group.store, group.country, phrase),
        keywordText(phrase),
        group.store,
        group.country,
        born,
      ]),
    );
  }
  for (const { app } of primaryApps(shape)) {
    const phrases = Array.from({ length: DISCOVERIES_PER_APP }, (_, n) =>
      discoveryPhrase(app.key, n),
    );
    await insertRows(
      sql,
      {
        table: 'Keyword',
        label: `${app.key} discoveries`,
        columns: KEYWORD_COLUMNS,
      },
      phrases.map((phrase) => [
        keywordId(app.store, app.markets[0], phrase),
        keywordText(phrase),
        app.store,
        app.markets[0],
        born,
      ]),
    );
  }
}

async function fillTracked(
  sql: BenchSql,
  workspace: WorkspaceShape,
  shape: DatasetShape,
): Promise<void> {
  const rows = trackingWindows(shape)
    .filter(
      (w) => w.workspaceId === workspace.id && w.recorder === w.primary.key,
    )
    .flatMap((w) =>
      trackedPhrases(w, w.primary.keywordsPerMarket).map((phrase, j) => [
        appId(w.primary.key),
        keywordId(w.primary.store, w.market, phrase),
        j,
        w.primary.historyDays + 1,
      ]),
    );
  if (rows.length === 0) return;
  await sql.insert(
    'TrackedKeyword',
    workspace.id,
    `INSERT INTO "TrackedKeyword" ("appId", "keywordId", source, active, tags, note, "createdAt")
     SELECT t.app, t.keyword, 'MANUAL', t.j % 50 <> 49,
            CASE WHEN t.j % 7 = 0 THEN '{bench}'::text[] ELSE '{}'::text[] END,
            CASE WHEN t.j % 11 = 0 THEN 'bench note ' || t.j END,
            ${daySql(sql, 't.age')}::timestamp
     FROM unnest($1::text[], $2::text[], $3::int[], $4::int[]) AS t(app, keyword, j, age)`,
    [
      rows.map((r) => r[0]),
      rows.map((r) => r[1]),
      rows.map((r) => r[2]),
      rows.map((r) => r[3]),
    ],
  );
}

async function fillToken(
  sql: BenchSql,
  workspace: WorkspaceShape,
): Promise<void> {
  if (workspace.persona !== 'operator') return;
  await insertRows(
    sql,
    { table: 'ApiToken', label: workspace.id, columns: TOKEN_COLUMNS },
    [
      [
        BENCH_TOKEN_ID,
        userIdOf(workspace.id),
        'bench',
        BENCH_TOKEN_DIGEST,
        BENCH_TOKEN.slice(0, 12),
        'read',
        createdAt(sql, 0),
      ],
    ],
  );
}

export async function fillTenants(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  const passwordHash = await argon2.hash(benchPassword());
  for (const [index, workspace] of shape.workspaces.entries()) {
    const lightIndex = workspace.persona === 'operator' ? -1 : index - 1;
    await fillWorkspace(sql, workspace, lightIndex, passwordHash);
  }
  await fillKeywords(sql, shape);
  for (const workspace of shape.workspaces) {
    await fillTracked(sql, workspace, shape);
    await fillToken(sql, workspace);
  }
}
