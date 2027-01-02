import {
  KEYWORD_DIFFICULTY_SIGNALS,
  KeywordDifficultySignal,
  KeywordDifficultyTier,
  KeywordDifficultyWeakestApp,
  Store,
} from '@asobeast/shared';
import { finiteNumbers, median } from './curves';
import {
  difficulty100,
  entryDifficulty100,
  STRENGTH_FLOOR_RATINGS,
} from './difficulty';
import { SerpApp } from './formulas';
import { titleTargets } from './serp-signals';

export const FULL_PAGE_RESULTS = 10;
export const TITLE_GAP_BELOW_TITLES = 3;
export const WEAK_COMPETITORS_MIN_APPS = 3;
export const ACTIVE_MARKET_MIN_APPS = 2;
export const ACTIVE_MARKET_MAX_DAYS = 365;

export interface DifficultyPage {
  store: Store;
  keywordText: string;
  resultCount: number;
  top10: SerpApp[];
  competitors: SerpApp[];
}

const canBeJudged = (apps: SerpApp[], store: Store): boolean =>
  apps.length > 0 &&
  (store !== 'GOOGLE_PLAY' ||
    finiteNumbers(apps.map((app) => app.ratingCount)).length > 0);

type RatedApp = SerpApp & { ratingCount: number; position: number };

const isRated = (app: SerpApp & { position: number }): app is RatedApp =>
  Number.isFinite(app.ratingCount);

function weakestApp(apps: SerpApp[]): KeywordDifficultyWeakestApp | null {
  const rated = apps
    .map((app, index) => ({ ...app, position: index + 1 }))
    .filter(isRated);
  if (rated.length === 0) {
    return null;
  }
  const { storeAppId, title, ratingCount, position } = rated.reduce(
    (weakest, app) => (app.ratingCount < weakest.ratingCount ? app : weakest),
  );
  return { storeAppId: storeAppId ?? null, title, ratingCount, position };
}

function tier(
  top: KeywordDifficultyTier['top'],
  apps: SerpApp[],
  { keywordText, store }: DifficultyPage,
): KeywordDifficultyTier {
  const counts = finiteNumbers(apps.map((app) => app.ratingCount));
  return {
    top,
    difficulty100: difficulty100(apps, keywordText, store),
    apps: apps.length,
    medianRatingCount: counts.length === 0 ? null : median(counts),
    weakestApp: weakestApp(apps),
  };
}

export function difficultyTiers(page: DifficultyPage): KeywordDifficultyTier[] {
  const deeper =
    page.competitors.length > FULL_PAGE_RESULTS ? page.competitors : [];
  const slices: [KeywordDifficultyTier['top'], SerpApp[]][] = [
    [5, page.top10.slice(0, 5)],
    [10, page.top10.slice(0, 10)],
    [20, deeper.slice(0, 20)],
  ];
  return slices
    .filter(([, apps]) => canBeJudged(apps, page.store))
    .map(([top, apps]) => tier(top, apps, page));
}

export const difficultyWithoutLeader = (page: DifficultyPage): number | null =>
  canBeJudged(page.top10.slice(1), page.store)
    ? entryDifficulty100(page)
    : null;

export function difficultySignals({
  top10,
  keywordText,
}: Pick<DifficultyPage, 'top10' | 'keywordText'>): KeywordDifficultySignal[] {
  if (top10.length < FULL_PAGE_RESULTS) {
    return [];
  }
  const targeting = top10.filter((app) => titleTargets(app.title, keywordText));
  const weak = finiteNumbers(top10.map((app) => app.ratingCount)).filter(
    (count) => count < STRENGTH_FLOOR_RATINGS,
  );
  const fresh = finiteNumbers(top10.map((app) => app.daysSinceRelease)).filter(
    (days) => days >= 0 && days <= ACTIVE_MARKET_MAX_DAYS,
  );
  const raised: Record<KeywordDifficultySignal, boolean> = {
    titleGap: targeting.length < TITLE_GAP_BELOW_TITLES,
    weakCompetitors: weak.length >= WEAK_COMPETITORS_MIN_APPS,
    activeMarket: fresh.length >= ACTIVE_MARKET_MIN_APPS,
  };
  return KEYWORD_DIFFICULTY_SIGNALS.filter((signal) => raised[signal]);
}
