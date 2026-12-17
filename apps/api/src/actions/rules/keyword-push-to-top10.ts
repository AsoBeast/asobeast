import {
  KeywordPushToTop10Evidence,
  MetadataField,
  Store,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { fitsOwnListing } from '../../keywords/keyword-class';
import {
  KeywordPlacement,
  placementPurpose,
} from '../../metadata/keyword-placements';
import { unreadCouldHold } from '../../metadata/keyword-coverage-judge';
import type { ActionCoverageRow } from '../../metadata/listing-audit-builder';
import { STRONG_FIELDS } from '../../metadata/strong-fields';
import { median } from '../../scoring/curves';
import { OPPORTUNITY_MIN_RELEVANCE } from '../../scoring/opportunity';
import type { ActionContext, ActionContextApp } from '../action-context';
import { actionFingerprint } from '../action-fingerprint';
import {
  clampUnit,
  ImpactTerms,
  NO_TERMS,
  scoreImpact,
} from '../action-impact';
import { ActionMarketMetadata, appListings } from '../action-market-metadata';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { MarketPlan } from '../placement-plan';
import { heldFirstWithin } from './held-first-within';
import { accentSiblings, yieldsToRepresentative } from './accent-siblings';
import { heldWhileLost, listingLost } from '../listing-loss';
import { unreadListing } from '../unread-listing';
import { HeldKeywords, heldKeywords, withHold } from './held-keywords';
import { plannedUncovered, planKey } from './keyword-add-uncovered';
import { detectKeywordDefend } from './keyword-defend';
import {
  adviceFrom,
  askedFirst,
  inFields,
  isClean,
  PlacementAdvice,
  planDetections,
  waits,
} from './placement-advice';
import { groupStartOf, planGrouping } from './plan-groups';
import { withinWindow } from './window';

export const PUSH_MIN_POSITION = 11;
export const PUSH_MAX_POSITION = 20;
export const PUSH_WINDOW_DAYS = 7;
export const PUSH_MIN_DAYS_IN_BAND = 5;
export const PUSH_MIN_VOLUME = 20;
export const PUSH_MIN_RELEVANCE = OPPORTUNITY_MIN_RELEVANCE;
export const PUSH_MAX_PER_APP = 5;
export const PUSH_TREND_DAYS = 3;
export const PUSH_WORSENING_POSITIONS = 2;

const inBand = (position: number | null): position is number =>
  position !== null &&
  position >= PUSH_MIN_POSITION &&
  position <= PUSH_MAX_POSITION;

interface BandHistory {
  observedDays: number;
  daysInBand: number;
  bestPosition: number;
  worsening: boolean;
}

function bandHistoryOf(
  app: ActionContextApp,
  keywordId: string,
  now: Date,
): BandHistory {
  const window = withinWindow(
    app.rankingDaysByKeyword.get(keywordId) ?? [],
    now,
    PUSH_WINDOW_DAYS,
  ).sort((left, right) => left.date.localeCompare(right.date));
  const ranked = window
    .map((day) => day.position)
    .filter((position): position is number => position !== null);
  return {
    observedDays: window.length,
    daysInBand: window.filter((day) => inBand(day.position)).length,
    bestPosition: Math.min(...ranked),
    worsening:
      median(ranked.slice(-PUSH_TREND_DAYS)) -
        median(ranked.slice(0, PUSH_TREND_DAYS)) >=
      PUSH_WORSENING_POSITIONS,
  };
}

const isJudged = ({ observedDays }: BandHistory): boolean =>
  observedDays >= PUSH_MIN_DAYS_IN_BAND;

const pushTerms = (
  latestPosition: number,
  volume: number | null,
  history: BandHistory,
): ImpactTerms =>
  isJudged(history)
    ? {
        reach: (volume ?? 0) / 100,
        severity: clampUnit((PUSH_MAX_POSITION + 1 - latestPosition) / 10),
        confidence: history.daysInBand / PUSH_WINDOW_DAYS,
      }
    : NO_TERMS;

function qualifies(
  keyword: TrackedKeywordItem,
  country: string,
): keyword is TrackedKeywordItem & { latestPosition: number } {
  return (
    keyword.active &&
    fitsOwnListing(keyword.keywordClass) &&
    keyword.country === country &&
    !keyword.scoreOutdated &&
    keyword.relevance !== null &&
    keyword.relevance >= PUSH_MIN_RELEVANCE &&
    (keyword.volume ?? 0) >= PUSH_MIN_VOLUME &&
    inBand(keyword.latestPosition)
  );
}

function weaklyCovered(
  row: ActionCoverageRow | undefined,
  store: Store,
): MetadataField[] | null {
  if (!row || placementPurpose(row, store) !== 'strengthen') return null;
  const covered = row.fields
    .filter((field) => field.covered)
    .map((field) => field.field);
  return unreadCouldHold(row, STRONG_FIELDS[store]) || covered.length === 0
    ? null
    : covered;
}

function strongAdvice(
  store: Store,
  placements: readonly KeywordPlacement[],
): PlacementAdvice {
  const strong = placements.filter(inFields(STRONG_FIELDS[store]));
  return adviceFrom(strong, strong.filter(isClean));
}

function candidate(
  app: ActionContextApp,
  market: ActionMarketMetadata,
  keyword: TrackedKeywordItem,
  now: Date,
): DetectedAction | null {
  if (!qualifies(keyword, market.country)) return null;
  const history = bandHistoryOf(app, keyword.keywordId, now);
  const judged = isJudged(history);
  if (
    judged &&
    (history.daysInBand < PUSH_MIN_DAYS_IN_BAND || history.worsening)
  ) {
    return null;
  }
  const coveredFields = weaklyCovered(
    market.coverage.find((row) => row.keywordId === keyword.keywordId),
    app.store,
  );
  if (coveredFields === null) return null;
  const advice = askedFirst(
    keyword,
    strongAdvice(app.store, market.placements.get(keyword.keywordId) ?? []),
  );

  const evidence: KeywordPushToTop10Evidence = {
    rule: 'keyword.push_to_top10',
    latestPosition: keyword.latestPosition,
    bestPosition: Math.min(keyword.latestPosition, history.bestPosition),
    daysInBand: history.daysInBand,
    windowDays: PUSH_WINDOW_DAYS,
    volume: keyword.volume,
    relevance: keyword.relevance,
    opportunity: keyword.opportunity,
    coveredFields,
    strongFields: [...STRONG_FIELDS[app.store]],
    ...advice,
  };
  return {
    rule: 'keyword.push_to_top10',
    appId: app.id,
    store: app.store,
    country: market.country,
    keywordId: keyword.keywordId,
    discriminator: null,
    terms: pushTerms(keyword.latestPosition, keyword.volume, history),
    evidence,
    ...(!judged || waits(advice) ? { withheld: true as const } : {}),
  };
}

const impactOf = (detection: DetectedAction): number =>
  scoreImpact(detection.rule, detection.terms).impact;

interface PushClaims {
  claimed: ReadonlySet<string>;
  holds: HeldKeywords;
  plans: ReadonlyMap<string, MarketPlan>;
}

function withoutSiblings(
  app: ActionContextApp,
  candidates: readonly DetectedAction[],
  now: Date,
): DetectedAction[] {
  const siblings = accentSiblings(app.trackedKeywords);
  const judgedIds = new Set(
    candidates.flatMap(({ keywordId }) =>
      keywordId && isJudged(bandHistoryOf(app, keywordId, now))
        ? [keywordId]
        : [],
    ),
  );
  return candidates.filter(
    ({ keywordId }) =>
      !keywordId ||
      !yieldsToRepresentative(siblings, keywordId, (id) => judgedIds.has(id)),
  );
}

function unreadHeldSlots(
  app: ActionContextApp,
  candidates: readonly DetectedAction[],
): number {
  const candidateFingerprints = new Set(candidates.map(actionFingerprint));
  return appListings(app)
    .flatMap((market) =>
      app.trackedKeywords.map((keyword) => ({
        rule: 'keyword.push_to_top10' as const,
        appId: app.id,
        store: app.store,
        country: market.country,
        keywordId: keyword.keywordId,
        discriminator: null,
      })),
    )
    .filter((subject) => {
      const fingerprint = actionFingerprint(subject);
      return (
        app.heldCappedFingerprints.has(fingerprint) &&
        !candidateFingerprints.has(fingerprint) &&
        !listingLost(app, subject.rule, subject.country) &&
        unreadListing(app, subject)
      );
    }).length;
}

function detectForApp(
  app: ActionContextApp,
  { claimed, holds, plans }: PushClaims,
  now: Date,
): DetectedAction[] {
  const candidates = withoutSiblings(
    app,
    appListings(app).flatMap((market) =>
      app.trackedKeywords
        .map((keyword) => candidate(app, market, keyword, now))
        .filter((detection): detection is DetectedAction => detection !== null)
        .map((detection) => heldWhileLost(app, withHold(detection, holds))),
    ),
    now,
  );
  const blocked = (detection: DetectedAction): boolean =>
    detection.withheld === true ||
    claimed.has(`${app.id}:${detection.keywordId}`);
  const heldSlots =
    candidates.filter(
      (detection) =>
        blocked(detection) &&
        app.heldCappedFingerprints.has(actionFingerprint(detection)),
    ).length + unreadHeldSlots(app, candidates);

  const ranked = candidates
    .filter((detection) => !blocked(detection))
    .sort(
      (left, right) =>
        impactOf(right) - impactOf(left) ||
        (left.keywordId ?? '').localeCompare(right.keywordId ?? ''),
    );
  return planDetections(
    [
      ...heldFirstWithin(
        ranked,
        app.heldCappedFingerprints,
        PUSH_MAX_PER_APP - heldSlots,
      ),
      ...candidates
        .filter(blocked)
        .map((detection) => ({ ...detection, withheld: true as const })),
    ],
    (group) => plans.get(planKey(app.id, group)) ?? groupStartOf(app, group),
    app.declinedKeywordFingerprints,
    planGrouping(app),
  ).detections;
}

export function detectKeywordPushToTop10(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  const claimed = new Set(
    detectKeywordDefend(context, now)
      .filter((detection) => !detection.withheld)
      .map((detection) => `${detection.appId}:${detection.keywordId}`),
  );
  const holds = heldKeywords(context, now);
  const plans = plannedUncovered(context, now, holds);
  return context.apps.flatMap((app) =>
    detectForApp(app, { claimed, holds, plans }, now),
  );
}

export const keywordPushToTop10Detector: ActionDetector = {
  rule: 'keyword.push_to_top10',
  detect: detectKeywordPushToTop10,
};
