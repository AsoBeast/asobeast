import { MarketImproveCountryEvidence } from '@asobeast/shared';
import type { ActionContext, ActionContextApp } from '../action-context';
import { NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import {
  excludedTrafficShare,
  SteadyVisibility,
  steadyVisibility,
} from './comparable-visibility';
import { withinWindow } from './window';

export const MARKET_MIN_KEYWORDS = 5;
export const MARKET_MIN_OBSERVED_DAYS = 7;
export const MARKET_WINDOW_DAYS = 14;
export const MARKET_MIN_GAP = 15;
export const MARKET_TOTAL_SEVERITY_GAP = 40;
export const MARKET_MAX_EXCLUDED_TRAFFIC_SHARE = 0.25;

interface MarketSide {
  steady: SteadyVisibility | null;
  excludedShare: number;
}

function activeIn(app: ActionContextApp, country: string): number {
  return (app.keywordsByCountry.get(country) ?? []).filter(
    (keyword) => keyword.active,
  ).length;
}

function rankedIn(app: ActionContextApp, country: string): number {
  return (app.keywordsByCountry.get(country) ?? []).filter(
    (keyword) => keyword.active && keyword.latestPosition !== null,
  ).length;
}

function sideOf(app: ActionContextApp, country: string, now: Date): MarketSide {
  const keywords = app.keywordsByCountry.get(country) ?? [];
  const dates = withinWindow(
    app.visibilityByCountry.get(country) ?? [],
    now,
    MARKET_WINDOW_DAYS,
  ).map((point) => point.date);
  return {
    steady: steadyVisibility(keywords, app.rankingDaysByKeyword, dates),
    excludedShare: excludedTrafficShare(
      keywords,
      app.rankingDaysByKeyword,
      dates,
    ),
  };
}

function judged(side: MarketSide): boolean {
  return (
    side.steady !== null &&
    side.steady.days >= MARKET_MIN_OBSERVED_DAYS &&
    side.excludedShare <= MARKET_MAX_EXCLUDED_TRAFFIC_SHARE
  );
}

function marketDetection(
  app: ActionContextApp,
  country: string,
  home: MarketSide,
  market: MarketSide,
  totalTracked: number,
): DetectedAction | null {
  const trackedKeywords = activeIn(app, country);
  const observedDays = Math.min(
    market.steady?.days ?? 0,
    home.steady?.days ?? 0,
  );
  const held = !judged(home) || !judged(market);
  const homeVisibility = home.steady?.visibility ?? 0;
  const marketVisibility = market.steady?.visibility ?? 0;
  const gap = held
    ? 0
    : Math.round((homeVisibility - marketVisibility) * 10) / 10;
  if (!held && gap < MARKET_MIN_GAP) return null;

  const evidence: MarketImproveCountryEvidence = {
    rule: 'market.improve_country',
    country,
    homeCountry: app.country,
    marketVisibility,
    homeVisibility,
    gap,
    trackedKeywords,
    rankedKeywords: rankedIn(app, country),
    observedDays,
    windowDays: MARKET_WINDOW_DAYS,
  };

  return {
    rule: 'market.improve_country',
    appId: app.id,
    store: app.store,
    country,
    keywordId: null,
    discriminator: null,
    terms: held
      ? NO_TERMS
      : {
          reach: trackedKeywords / totalTracked,
          severity: gap / MARKET_TOTAL_SEVERITY_GAP,
          confidence: observedDays / MARKET_WINDOW_DAYS,
        },
    evidence,
    ...(held ? { withheld: true } : {}),
  };
}

function detectForApp(app: ActionContextApp, now: Date): DetectedAction[] {
  const totalTracked = app.trackedKeywords.filter(
    (keyword) => keyword.active,
  ).length;
  if (totalTracked === 0) return [];

  const home = sideOf(app, app.country, now);
  return [...app.keywordsByCountry.keys()]
    .sort()
    .filter(
      (country) =>
        country !== app.country &&
        activeIn(app, country) >= MARKET_MIN_KEYWORDS,
    )
    .map((country) =>
      marketDetection(
        app,
        country,
        home,
        sideOf(app, country, now),
        totalTracked,
      ),
    )
    .filter((detection): detection is DetectedAction => detection !== null);
}

export function detectMarketImproveCountry(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return context.apps.flatMap((app) => detectForApp(app, now));
}

export const marketImproveCountryDetector: ActionDetector = {
  rule: 'market.improve_country',
  detect: detectMarketImproveCountry,
};
