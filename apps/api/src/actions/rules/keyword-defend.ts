import {
  ActionEvidence,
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
export const DEFEND_HELD_DAYS = 2;
export const DEFEND_LOST_CHECKS = 2;
export const DEFEND_SLIP_PLACES = 1;
export const DEFEND_NEUTRAL_VOLUME = 30;
export const DEFEND_PRESSURE_WEIGHT = 0.4;
export const DEFEND_ENTRANT_PRESSURE_CAP = 3;
export const DEFEND_NICHE_MIN_KEYWORDS = 2;

type SerpReach = ReadonlyMap<string, number>;

interface DefendPosition {
  latest: number | null;
  previous: number | null;
  lost: boolean;
}

const below = (position: number | null, held: number, places = 0): boolean =>
  position === null || position > held + places;

function positionsInWindow(days: ActionRankingDay[]): DefendPosition {
  const ordered = [...days].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const positions = ordered.map((day) => day.position);
  const held = positions
    .filter((place): place is number => place !== null && place <= SERP_DEPTH)
    .sort((left, right) => left - right)
    .at(DEFEND_HELD_DAYS - 1);
  const latest = positions.at(-1) ?? null;
  return {
    latest,
    previous: held ?? null,
    lost:
      held !== undefined &&
      (below(latest, held, DEFEND_SLIP_PLACES) ||
        positions
          .slice(-DEFEND_LOST_CHECKS)
          .every((position) => below(position, held))),
  };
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

type DefendMeasures = Pick<
  KeywordDefendEvidence,
  'observedDays' | 'entrants' | 'entrantsAtOrAbove' | 'volatility'
>;

function brandDoubt(
  keyword: TrackedKeywordItem,
): Pick<KeywordDefendEvidence, 'competitorBrand' | 'possibleBrand'> {
  if (!fitsOwnListing(keyword.keywordClass)) return { competitorBrand: true };
  return keyword.possibleBrand ? { possibleBrand: true } : {};
}

const isDefend = (evidence: unknown): evidence is KeywordDefendEvidence =>
  typeof evidence === 'object' &&
  evidence !== null &&
  'rule' in evidence &&
  evidence.rule === 'keyword.defend';

export function withBrandDoubtOf(
  stored: unknown,
  fresh: ActionEvidence,
): KeywordDefendEvidence | null {
  if (!isDefend(stored) || !isDefend(fresh)) return null;
  const { competitorBrand, possibleBrand, ...kept } = stored;
  if (
    competitorBrand === fresh.competitorBrand &&
    possibleBrand === fresh.possibleBrand
  ) {
    return null;
  }
  return {
    ...kept,
    ...(fresh.competitorBrand ? { competitorBrand: true } : {}),
    ...(fresh.possibleBrand ? { possibleBrand: true } : {}),
  };
}

function defendEvidence(
  keyword: TrackedKeywordItem,
  measured: DefendMeasures,
  position: DefendPosition,
): KeywordDefendEvidence {
  return {
    rule: 'keyword.defend',
    yourPosition: position.latest,
    previousPosition: position.previous,
    windowDays: DEFEND_WINDOW_DAYS,
    ...measured,
    volume: keyword.volume,
    ...brandDoubt(keyword),
  };
}

function heldDefend(
  app: ActionContextApp,
  keyword: TrackedKeywordItem,
  measured: DefendMeasures,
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
    evidence: defendEvidence(keyword, measured, position),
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
  const volatility = app.volatilityByKeyword.get(keyword.keywordId) ?? null;
  if (observedDays < DEFEND_MIN_OBSERVED_DAYS) {
    return heldDefend(
      app,
      keyword,
      { observedDays, entrants: [], entrantsAtOrAbove: 0, volatility },
      position,
    );
  }
  if (!position.lost) return null;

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

  const damped = isVolatile(volatility);
  const confidence = damped
    ? Math.min(VOLATILITY_DAMPED_CONFIDENCE, observedDays / DEFEND_WINDOW_DAYS)
    : observedDays / DEFEND_WINDOW_DAYS;

  const evidence = defendEvidence(
    keyword,
    { observedDays, entrants, entrantsAtOrAbove, volatility },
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
