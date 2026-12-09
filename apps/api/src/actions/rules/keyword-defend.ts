import {
  ActionSerpEntrant,
  isStopword,
  KeywordDefendEvidence,
  SERP_DEPTH,
  tokenize,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { fitsOwnListing } from '../../keywords/keyword-class';
import type { SerpSnapshotDay } from '../../rankings/serp-movers';
import type {
  ActionContext,
  ActionContextApp,
  ActionRankingDay,
} from '../action-context';
import { NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { withinWindow } from './window';
import { VOLATILITY_DAMPED_CONFIDENCE, isVolatile } from './serp-volatility';

export const DEFEND_WINDOW_DAYS = 7;
export const DEFEND_MIN_ENTRANTS = 2;
export const DEFEND_MIN_OBSERVED_DAYS = 4;
export const DEFEND_YOUR_POSITION_MAX = 20;
export const DEFEND_NEUTRAL_VOLUME = 30;
export const DEFEND_PRESSURE_WEIGHT = 0.4;
export const DEFEND_ENTRANT_PRESSURE_CAP = 3;
export const DEFEND_NICHE_MIN_KEYWORDS = 2;

type SerpReach = ReadonlyMap<string, number>;

interface DefendPosition {
  latest: number | null;
  previous: number | null;
  heldTopTen: boolean;
}

function positionsInWindow(days: ActionRankingDay[]): DefendPosition {
  const ordered = [...days].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const ranked = ordered.filter((day) => day.position !== null);
  return {
    latest: ordered.at(-1)?.position ?? null,
    previous: ranked[0]?.position ?? null,
    heldTopTen: ranked.some(
      (day) => day.position !== null && day.position <= SERP_DEPTH,
    ),
  };
}

function defensible(position: DefendPosition): boolean {
  if (position.latest !== null) {
    return position.latest <= DEFEND_YOUR_POSITION_MAX;
  }
  return position.heldTopTen;
}

function entrantsFor(
  snapshots: SerpSnapshotDay[],
  ownStoreAppId: string,
  competitorAppIds: Map<string, string>,
): ActionSerpEntrant[] {
  const ordered = [...snapshots].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const opening = ordered[0];
  const latest = ordered.at(-1);
  if (!opening || !latest || opening === latest) return [];
  const heldAtOpening = new Set(
    opening.entries.map((entry) => entry.storeAppId),
  );
  return latest.entries
    .filter(
      (entry) =>
        entry.storeAppId !== ownStoreAppId &&
        !heldAtOpening.has(entry.storeAppId),
    )
    .map((entry) => ({
      storeAppId: entry.storeAppId,
      title: entry.title,
      position: entry.position,
      appId: competitorAppIds.get(entry.storeAppId) ?? null,
      isCompetitor: competitorAppIds.has(entry.storeAppId),
    }))
    .sort((left, right) => left.position - right.position);
}

const contentWords = (text: string): string[] =>
  tokenize(text).filter((word) => !isStopword(word));

function serpReachByCountry(
  app: ActionContextApp,
  now: Date,
): Map<string, Map<string, number>> {
  const byCountry = new Map<string, Map<string, number>>();
  for (const keyword of app.trackedKeywords) {
    if (!keyword.active) continue;
    const reach = byCountry.get(keyword.country) ?? new Map<string, number>();
    byCountry.set(keyword.country, reach);
    const seen = new Set(
      withinWindow(
        app.serpDaysByKeyword.get(keyword.keywordId) ?? [],
        now,
        DEFEND_WINDOW_DAYS,
      ).flatMap((day) => day.entries.map((entry) => entry.storeAppId)),
    );
    for (const storeAppId of seen) {
      reach.set(storeAppId, (reach.get(storeAppId) ?? 0) + 1);
    }
  }
  return byCountry;
}

function inNiche(
  entrant: ActionSerpEntrant,
  keywordWords: ReadonlySet<string>,
  reach: SerpReach,
): boolean {
  return (
    entrant.isCompetitor ||
    (reach.get(entrant.storeAppId) ?? 0) >= DEFEND_NICHE_MIN_KEYWORDS ||
    contentWords(entrant.title).some((word) => keywordWords.has(word))
  );
}

function positionPressure(yourPosition: number | null): number {
  if (yourPosition === null) return 1;
  return Math.min(
    1,
    Math.max(0, (SERP_DEPTH + 1 - Math.min(yourPosition, SERP_DEPTH)) / 10),
  );
}

function defendEvidence(
  app: ActionContextApp,
  keyword: TrackedKeywordItem,
  measured: Pick<
    KeywordDefendEvidence,
    'observedDays' | 'entrants' | 'entrantsAtOrAbove'
  >,
  position: DefendPosition,
): KeywordDefendEvidence {
  return {
    rule: 'keyword.defend',
    yourPosition: position.latest,
    previousPosition: position.previous,
    windowDays: DEFEND_WINDOW_DAYS,
    ...measured,
    volatility: app.volatilityByKeyword.get(keyword.keywordId) ?? null,
    volume: keyword.volume,
    ...(fitsOwnListing(keyword.keywordClass)
      ? {}
      : { competitorBrand: true as const }),
  };
}

function heldDefend(
  app: ActionContextApp,
  keyword: TrackedKeywordItem,
  observedDays: number,
  position: DefendPosition,
): DetectedAction {
  return {
    rule: 'keyword.defend',
    appId: app.id,
    store: app.store,
    country: keyword.country,
    keywordId: keyword.keywordId,
    discriminator: null,
    terms: NO_TERMS,
    evidence: defendEvidence(
      app,
      keyword,
      { observedDays, entrants: [], entrantsAtOrAbove: 0 },
      position,
    ),
    withheld: true,
  };
}

function detectForKeyword(
  app: ActionContextApp,
  keyword: TrackedKeywordItem,
  reach: SerpReach,
  now: Date,
): DetectedAction | null {
  const snapshots = withinWindow(
    app.serpDaysByKeyword.get(keyword.keywordId) ?? [],
    now,
    DEFEND_WINDOW_DAYS,
  );
  const observedDays = new Set(snapshots.map((day) => day.date)).size;
  const position = positionsInWindow(
    withinWindow(
      app.rankingDaysByKeyword.get(keyword.keywordId) ?? [],
      now,
      DEFEND_WINDOW_DAYS,
    ),
  );
  if (observedDays < DEFEND_MIN_OBSERVED_DAYS) {
    return heldDefend(app, keyword, observedDays, position);
  }
  if (!defensible(position)) return null;

  const keywordWords = new Set(contentWords(keyword.text));
  const entrants = entrantsFor(
    snapshots,
    app.storeAppId,
    app.competitorAppIdsByStoreAppId,
  ).filter((entrant) => inNiche(entrant, keywordWords, reach));
  if (entrants.length < DEFEND_MIN_ENTRANTS) return null;

  const threshold = position.latest ?? Number.POSITIVE_INFINITY;
  const entrantsAtOrAbove = entrants.filter(
    (entrant) => entrant.position <= threshold,
  ).length;
  if (entrantsAtOrAbove === 0) return null;

  const volatility = app.volatilityByKeyword.get(keyword.keywordId) ?? null;
  const damped = isVolatile(volatility);
  const confidence = damped
    ? Math.min(VOLATILITY_DAMPED_CONFIDENCE, observedDays / DEFEND_WINDOW_DAYS)
    : observedDays / DEFEND_WINDOW_DAYS;

  const evidence = defendEvidence(
    app,
    keyword,
    { observedDays, entrants, entrantsAtOrAbove },
    position,
  );

  return {
    rule: 'keyword.defend',
    appId: app.id,
    store: app.store,
    country: keyword.country,
    keywordId: keyword.keywordId,
    discriminator: null,
    terms: {
      reach: (keyword.volume ?? DEFEND_NEUTRAL_VOLUME) / 100,
      severity:
        Math.min(1, entrantsAtOrAbove / DEFEND_ENTRANT_PRESSURE_CAP) *
          (1 - DEFEND_PRESSURE_WEIGHT) +
        positionPressure(position.latest) * DEFEND_PRESSURE_WEIGHT,
      confidence,
    },
    evidence,
    ...(damped ? { dampenedBy: 'serp.hold_volatile' as const } : {}),
  };
}

export function detectKeywordDefend(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return context.apps.flatMap((app) => {
    const reach = serpReachByCountry(app, now);
    return app.trackedKeywords
      .filter((keyword) => keyword.active)
      .map((keyword) =>
        detectForKeyword(
          app,
          keyword,
          reach.get(keyword.country) ?? new Map(),
          now,
        ),
      )
      .filter((detection): detection is DetectedAction => detection !== null);
  });
}

export const keywordDefendDetector: ActionDetector = {
  rule: 'keyword.defend',
  detect: detectKeywordDefend,
};
