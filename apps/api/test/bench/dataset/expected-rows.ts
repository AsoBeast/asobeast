import { Store } from '@prisma/client';
import {
  DISCOVERIES_PER_APP,
  type KeywordGroup,
  type PlannedKeyword,
  keywordGroups,
  plannedKeywords,
  primaryApps,
  trackingWindows,
} from './keyword-universe';
import {
  type AppShape,
  type BenchSize,
  type DatasetShape,
  PAST_RETENTION_DAYS,
  RETENTION_DAYS,
  SHAPE_KEYWORDS_PER_SERP_CHUNK,
  type StatsMode,
  type WorkspaceShape,
  baseShape,
  shapeOf,
} from './sizes';

export const BENCH_TABLES = [
  'Workspace',
  'User',
  'App',
  'Keyword',
  'TrackedKeyword',
  'KeywordRanking',
  'SerpEntry',
  'KeywordMetric',
  'SearchTermPopularity',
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
  'ChartCapture',
  'ChartEntry',
  'CategoryRank',
  'AuditScore',
  'ShelfEntry',
  'ShelfRead',
  'DailyRun',
  'KeywordDiscovery',
  'AppAnnotation',
  'KeywordInspection',
  'SearchSourceEpoch',
  'ApiToken',
] as const;
export type BenchTable = (typeof BENCH_TABLES)[number];

export interface PlannedInsert {
  table: BenchTable;
  label: string;
  rows: number;
}

export const SCREENSHOTS = { primary: 8, competitor: 5 } as const;
export const REVIEWS = { operator: 300, light: 50 } as const;
export const ALERTS_PER_DAY = 20;
export const ALERT_DAYS = 45;
export const ACTIONS_PER_APP = 60;
export const ANNOTATIONS_PER_APP = 20;
export const INSPECTIONS_PER_WORKSPACE = 10;
export const SHELF_SIZE = 10;
export const CHART_COLLECTIONS = 2;
export const CHART_STORES = 2;
export const CHART_ENTRIES = 100;
export const CATEGORY_COLLECTIONS = 2;
export const CHANGE_EVERY_DAYS = 4;

export const CHART_DAYS = RETENTION_DAYS.charts + PAST_RETENTION_DAYS + 1;
export const SNAPSHOT_DAYS = RETENTION_DAYS.snapshots + PAST_RETENTION_DAYS + 1;
export const SHELF_DAYS = RETENTION_DAYS.shelves + PAST_RETENTION_DAYS + 1;
export const DELIVERY_DAYS =
  RETENTION_DAYS.deliveries + PAST_RETENTION_DAYS + 1;
export const SERP_DAYS = RETENTION_DAYS.serp + PAST_RETENTION_DAYS;
export const SERP_DEEP_DAYS = RETENTION_DAYS.serpDeep + PAST_RETENTION_DAYS;

export function checkedDays(n: number): number {
  let days = 0;
  for (let d = 0; d < n; d++) if (d % 23 !== 11) days++;
  return days;
}

export function serpRowsOf(history: number): number {
  const top = Math.min(SERP_DAYS, history);
  const deep = Math.min(SERP_DEEP_DAYS, history);
  return 10 * (top + 1) + 40 * (deep + 1);
}

export function weeksOf(history: number): number {
  return Math.floor(history / 7) + 1;
}

export function snapshotDays(app: AppShape): number {
  return Math.min(SNAPSHOT_DAYS, app.historyDays + 1);
}

export function shelfDays(app: AppShape): number {
  return Math.min(SHELF_DAYS, app.historyDays + 1);
}

export function alertDays(workspace: WorkspaceShape): number {
  return Math.min(ALERT_DAYS, longestHistory(workspace.apps));
}

export function deliveryDays(workspace: WorkspaceShape): number {
  return Math.min(DELIVERY_DAYS, alertDays(workspace));
}

export function dailyRunDays(shape: DatasetShape): number {
  return shape.globals
    ? Math.min(
        RETENTION_DAYS.rankings,
        longestHistory(shape.workspaces.flatMap((w) => w.apps)),
      )
    : 0;
}

export function chartCount(shape: DatasetShape): number {
  return shape.globals
    ? CHART_STORES *
        shape.chartCountries.length *
        CHART_COLLECTIONS *
        shape.chartGenres
    : 0;
}

export function isPopularityKeyword(group: KeywordGroup): boolean {
  return group.store === Store.APP_STORE && group.country === 'us';
}

function longestHistory(apps: AppShape[]): number {
  return Math.max(0, ...apps.map((a) => a.historyDays));
}

function reviewsPerApp(workspace: WorkspaceShape): number {
  return workspace.persona === 'operator' ? REVIEWS.operator : REVIEWS.light;
}

function emptyRows(): Record<BenchTable, number> {
  return Object.fromEntries(BENCH_TABLES.map((t) => [t, 0])) as Record<
    BenchTable,
    number
  >;
}

export function workspaceRows(
  workspace: WorkspaceShape,
): Record<BenchTable, number> {
  const rows = emptyRows();
  rows.Workspace = 1;
  rows.User = 1;
  rows.ApiToken = workspace.persona === 'operator' ? 1 : 0;
  rows.AlertEvent = ALERTS_PER_DAY * alertDays(workspace);
  rows.Webhook = 1;
  rows.AlertDelivery = ALERTS_PER_DAY * deliveryDays(workspace);
  rows.KeywordInspection = INSPECTIONS_PER_WORKSPACE;
  for (const app of workspace.apps) {
    const apps = 1 + app.competitors;
    const markets = app.markets.length;
    const tracked = markets * app.keywordsPerMarket;
    rows.App += apps;
    rows.TrackedKeyword += tracked;
    rows.KeywordRanking += apps * tracked * checkedDays(app.historyDays + 1);
    rows.AppSnapshot += apps * markets * snapshotDays(app);
    rows.SnapshotScreenshot +=
      markets *
      snapshotDays(app) *
      (SCREENSHOTS.primary + app.competitors * SCREENSHOTS.competitor);
    rows.ChangeEvent += apps * Math.floor(app.historyDays / CHANGE_EVERY_DAYS);
    rows.KeywordField += app.store === Store.APP_STORE ? markets : 0;
    rows.AppLocalization += app.store === Store.APP_STORE ? markets : 0;
    rows.Review += apps * reviewsPerApp(workspace);
    rows.ActionItem += ACTIONS_PER_APP;
    rows.CategoryRank += CATEGORY_COLLECTIONS * (app.historyDays + 1);
    rows.AuditScore += app.historyDays;
    const pages =
      app.store === Store.APP_STORE ? apps * markets * shelfDays(app) : 0;
    rows.ShelfRead += pages;
    rows.ShelfEntry += pages * SHELF_SIZE;
    rows.KeywordDiscovery += DISCOVERIES_PER_APP;
    rows.AppAnnotation += ANNOTATIONS_PER_APP;
  }
  return rows;
}

function keywordRows(
  shape: DatasetShape,
): Pick<
  Record<BenchTable, number>,
  'Keyword' | 'SerpEntry' | 'KeywordMetric' | 'SearchTermPopularity'
> {
  const groups = keywordGroups(shape);
  const keywords = plannedKeywords(shape);
  const sum = (list: PlannedKeyword[], f: (h: number) => number) =>
    list.reduce((n, k) => n + f(k.history), 0);
  return {
    Keyword: keywords.length + primaryApps(shape).length * DISCOVERIES_PER_APP,
    SerpEntry: sum(keywords, serpRowsOf),
    KeywordMetric: sum(keywords, weeksOf),
    SearchTermPopularity: sum(
      groups.filter(isPopularityKeyword).flatMap((g) => g.keywords),
      weeksOf,
    ),
  };
}

export function expectedRows(shape: DatasetShape): Record<BenchTable, number> {
  const rows = emptyRows();
  for (const workspace of shape.workspaces) {
    const own = workspaceRows(workspace);
    for (const table of BENCH_TABLES) rows[table] += own[table];
  }
  const charts = chartCount(shape) * CHART_DAYS;
  return {
    ...rows,
    ...keywordRows(shape),
    SearchSourceEpoch: shape.globals ? CHART_STORES : 0,
    DailyRun: dailyRunDays(shape),
    ChartCapture: charts,
    ChartEntry: charts * CHART_ENTRIES,
  };
}

export function seededRows(
  size: BenchSize,
  stats: StatsMode,
): Record<BenchTable, number> {
  const rows = expectedRows(shapeOf(size));
  if (stats === 'fresh') return rows;
  const base = expectedRows(baseShape());
  return Object.fromEntries(
    BENCH_TABLES.map((t) => [t, rows[t] + base[t]]),
  ) as Record<BenchTable, number>;
}

export const PER_WORKSPACE_TABLES = BENCH_TABLES.filter(
  (t) =>
    ![
      'Keyword',
      'KeywordRanking',
      'SerpEntry',
      'KeywordMetric',
      'SearchTermPopularity',
      'ChartCapture',
      'ChartEntry',
      'DailyRun',
      'SearchSourceEpoch',
    ].includes(t),
);

export function keywordChunks(group: KeywordGroup): PlannedKeyword[][] {
  const chunks: PlannedKeyword[][] = [];
  for (
    let i = 0;
    i < group.keywords.length;
    i += SHAPE_KEYWORDS_PER_SERP_CHUNK
  ) {
    chunks.push(group.keywords.slice(i, i + SHAPE_KEYWORDS_PER_SERP_CHUNK));
  }
  return chunks;
}

export function groupLabel(group: KeywordGroup, index: number): string {
  return `${group.store}:${group.country}#${index}`;
}

function keywordPlan(shape: DatasetShape): PlannedInsert[] {
  const groups = keywordGroups(shape);
  const plan: PlannedInsert[] = groups.map((g) => ({
    table: 'Keyword',
    label: groupLabel(g, 0),
    rows: g.keywords.length,
  }));
  for (const { app } of primaryApps(shape)) {
    plan.push({
      table: 'Keyword',
      label: `${app.key} discoveries`,
      rows: DISCOVERIES_PER_APP,
    });
  }
  for (const group of groups) {
    keywordChunks(group).forEach((chunk, i) => {
      const label = groupLabel(group, i);
      const sum = (f: (h: number) => number) =>
        chunk.reduce((n, k) => n + f(k.history), 0);
      plan.push({ table: 'SerpEntry', label, rows: sum(serpRowsOf) });
      plan.push({ table: 'KeywordMetric', label, rows: sum(weeksOf) });
      if (isPopularityKeyword(group)) {
        plan.push({ table: 'SearchTermPopularity', label, rows: sum(weeksOf) });
      }
    });
  }
  return plan;
}

function rankingPlan(shape: DatasetShape): PlannedInsert[] {
  return trackingWindows(shape).map((w) => ({
    table: 'KeywordRanking',
    label: `${w.recorder}:${w.market}`,
    rows: w.primary.keywordsPerMarket * checkedDays(w.primary.historyDays + 1),
  }));
}

function globalPlan(shape: DatasetShape): PlannedInsert[] {
  if (!shape.globals) return [];
  const plan: PlannedInsert[] = [
    { table: 'SearchSourceEpoch', label: 'epochs', rows: CHART_STORES },
    { table: 'DailyRun', label: 'daily runs', rows: dailyRunDays(shape) },
    {
      table: 'ChartCapture',
      label: 'captures',
      rows: chartCount(shape) * CHART_DAYS,
    },
  ];
  for (let chart = 0; chart < chartCount(shape); chart++) {
    plan.push({
      table: 'ChartEntry',
      label: `chart ${chart}`,
      rows: CHART_DAYS * CHART_ENTRIES,
    });
  }
  return plan;
}

function workspacePlan(shape: DatasetShape): PlannedInsert[] {
  return shape.workspaces.flatMap((workspace) => {
    const rows = workspaceRows(workspace);
    return PER_WORKSPACE_TABLES.filter((table) => rows[table] > 0).map(
      (table) => ({
        table,
        label: workspace.id,
        rows: rows[table],
      }),
    );
  });
}

export function insertPlan(shape: DatasetShape): PlannedInsert[] {
  return [
    ...workspacePlan(shape),
    ...keywordPlan(shape),
    ...rankingPlan(shape),
    ...globalPlan(shape),
  ].filter((p) => p.rows > 0);
}
