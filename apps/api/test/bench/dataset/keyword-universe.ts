import { Store } from '@prisma/client';
import type { AppShape, DatasetShape, WorkspaceShape } from './sizes';

export const PLACED_COMPETITORS = 2;
export const DISCOVERIES_PER_APP = 200;

export type Phrase = number | string;

export interface PlannedKeyword {
  phrase: Phrase;
  history: number;
  trackers: string[];
}

export interface KeywordGroup {
  store: Store;
  country: string;
  keywords: PlannedKeyword[];
}

export interface PrimaryApp {
  workspace: WorkspaceShape;
  app: AppShape;
}

export interface TrackingWindow {
  workspaceId: string;
  primary: AppShape;
  recorder: string;
  market: string;
  firstPhrase: number;
  pool: number;
}

export function competitorKeys(app: AppShape): string[] {
  return Array.from({ length: app.competitors }, (_, i) => `${app.key}-c${i}`);
}

export function primaryApps(shape: DatasetShape): PrimaryApp[] {
  return shape.workspaces.flatMap((workspace) =>
    workspace.apps.map((app) => ({ workspace, app })),
  );
}

export function ownPhrase(appKey: string, n: number): string {
  return `${appKey}-${n}`;
}

export function discoveryPhrase(appKey: string, n: number): string {
  return `${appKey}-d${n}`;
}

export function windowStart(workspaceIndex: number, pool: number): number {
  return (workspaceIndex * 37) % pool;
}

export function trackedPhrases(
  window: TrackingWindow,
  count: number,
): Phrase[] {
  return Array.from({ length: count }, (_, j) =>
    window.pool === 0
      ? ownPhrase(window.primary.key, window.firstPhrase + j)
      : (window.firstPhrase + j) % window.pool,
  );
}

function placedTrackers(app: AppShape): string[] {
  return [app.key, ...competitorKeys(app).slice(0, PLACED_COMPETITORS)];
}

export function trackingWindows(shape: DatasetShape): TrackingWindow[] {
  return shape.workspaces.flatMap((workspace, workspaceIndex) =>
    workspace.apps.flatMap((app) =>
      app.markets.flatMap((market) =>
        [app.key, ...competitorKeys(app)].map((recorder) => ({
          workspaceId: workspace.id,
          primary: app,
          recorder,
          market,
          firstPhrase: app.pooled
            ? windowStart(workspaceIndex - 1, shape.poolPerMarket)
            : 0,
          pool: app.pooled ? shape.poolPerMarket : 0,
        })),
      ),
    ),
  );
}

function ownGroups(app: AppShape): KeywordGroup[] {
  return app.markets.map((country) => ({
    store: app.store,
    country,
    keywords: Array.from({ length: app.keywordsPerMarket }, (_, n) => ({
      phrase: ownPhrase(app.key, n),
      history: app.historyDays,
      trackers: placedTrackers(app),
    })),
  }));
}

function pooledGroups(shape: DatasetShape): KeywordGroup[] {
  const pools = new Map<
    string,
    KeywordGroup & { byPhrase: Map<number, PlannedKeyword> }
  >();
  shape.workspaces.forEach((workspace, workspaceIndex) => {
    for (const app of workspace.apps.filter((a) => a.pooled)) {
      const start = windowStart(workspaceIndex - 1, shape.poolPerMarket);
      for (const country of app.markets) {
        const key = `${app.store}:${country}`;
        const pool = pools.get(key) ?? {
          store: app.store,
          country,
          keywords: [],
          byPhrase: new Map<number, PlannedKeyword>(),
        };
        pools.set(key, pool);
        for (let j = 0; j < app.keywordsPerMarket; j++) {
          const phrase = (start + j) % shape.poolPerMarket;
          const known = pool.byPhrase.get(phrase);
          if (known) known.history = Math.max(known.history, app.historyDays);
          else
            pool.byPhrase.set(phrase, {
              phrase,
              history: app.historyDays,
              trackers: placedTrackers(app),
            });
        }
      }
    }
  });
  return [...pools.values()].map(({ store, country, byPhrase }) => ({
    store,
    country,
    keywords: [...byPhrase.values()].sort(
      (a, b) => Number(a.phrase) - Number(b.phrase),
    ),
  }));
}

export function keywordGroups(shape: DatasetShape): KeywordGroup[] {
  return [
    ...primaryApps(shape)
      .filter(({ app }) => !app.pooled)
      .flatMap(({ app }) => ownGroups(app)),
    ...pooledGroups(shape),
  ];
}

export function plannedKeywords(shape: DatasetShape): PlannedKeyword[] {
  return keywordGroups(shape).flatMap((group) => group.keywords);
}
