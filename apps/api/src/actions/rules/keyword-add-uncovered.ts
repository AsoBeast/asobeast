import {
  freeChars,
  KeywordAddUncoveredEvidence,
  KeywordCoverageRow,
  MetadataField,
  MetadataFieldAudit,
  ScoringConfidence,
  Store,
  TrackedKeywordItem,
} from '@asobeast/shared';
import {
  OPPORTUNITY_HIGH,
  OPPORTUNITY_MIN_RELEVANCE,
} from '../../scoring/opportunity';
import { fitsOwnListing } from '../../keywords/keyword-class';
import {
  KEYWORD_FIELD_UNSAVED,
  type KeywordPlacement,
} from '../../metadata/keyword-placements';
import type {
  ActionContext,
  ActionContextApp,
  ActionRankingDay,
} from '../action-context';
import { keywordActionFingerprint } from '../action-fingerprint';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { ActionMarketMetadata, appListings } from '../action-market-metadata';
import { MarketPlan, openPlan } from '../placement-plan';
import {
  AccentGroups,
  accentSiblings,
  SiblingFacts,
  skippedForSibling,
} from './accent-siblings';
import { HeldKeywords, heldKeywords, withHold } from './held-keywords';
import {
  adviceFrom,
  inFields,
  isBlocked,
  isClean,
  MOVE_UNRELEASED_BLOCK,
  PlacementAdvice,
  planDetections,
} from './placement-advice';
import { withinWindow } from './window';

export const UNCOVERED_MIN_RELEVANCE = OPPORTUNITY_MIN_RELEVANCE;
export const UNCOVERED_MIN_VOLUME = 20;
export const UNCOVERED_WINDOW_DAYS = 7;
export const UNCOVERED_RANKS_WELL_MAX = 3;

const ranksWell = (days: readonly ActionRankingDay[], now: Date): boolean =>
  withinWindow(days, now, UNCOVERED_WINDOW_DAYS).some(
    ({ position }) => position !== null && position <= UNCOVERED_RANKS_WELL_MAX,
  );

export const UNCOVERED_PROVENANCE_CONFIDENCE: Record<
  ScoringConfidence,
  number
> = {
  HIGH: 1,
  MEDIUM: 0.6,
  LOW: 0.3,
};

export const UNCOVERED_UNSCORED_CONFIDENCE = 0.3;

export const UNCOVERED_ADVISED_FIELDS: Record<Store, readonly MetadataField[]> =
  {
    GOOGLE_PLAY: ['title', 'shortDescription'],
    APP_STORE: ['subtitle', 'keywordField'],
  };

export const UNCOVERED_FALLBACK_FIELDS: Record<
  Store,
  readonly MetadataField[]
> = {
  GOOGLE_PLAY: ['description'],
  APP_STORE: [],
};

function placementAdvice(
  store: Store,
  placements: readonly KeywordPlacement[],
): PlacementAdvice {
  const advised = placements.filter(inFields(UNCOVERED_ADVISED_FIELDS[store]));
  const fallback = placements.filter(
    inFields(UNCOVERED_FALLBACK_FIELDS[store]),
  );
  const clean = advised.filter(isClean);
  return adviceFrom(
    [...advised, ...fallback],
    clean.some((placement) => placement.room)
      ? clean
      : [...clean, ...fallback.filter(isClean)],
  );
}

function indexedFields(fields: MetadataFieldAudit[]): MetadataField[] {
  return fields.filter((field) => field.indexed).map((field) => field.field);
}

function keywordFieldCharsFree(
  store: Store,
  fields: MetadataFieldAudit[],
  placements: readonly KeywordPlacement[],
): number | null {
  if (store !== 'APP_STORE') return null;
  const declared = fields.find((field) => field.field === 'keywordField');
  if (declared) return freeChars(declared.limit, declared.chars);
  const placed = placements.find(
    (placement) => placement.field === 'keywordField',
  );
  return placed && !placed.blockedBy.includes(KEYWORD_FIELD_UNSAVED)
    ? placed.free
    : null;
}

function qualifyingOpportunity(keyword: TrackedKeywordItem): number | null {
  if (keyword.relevance === null || keyword.relevance < UNCOVERED_MIN_RELEVANCE)
    return null;
  if ((keyword.volume ?? 0) < UNCOVERED_MIN_VOLUME) return null;
  if (keyword.opportunity === null || keyword.opportunity < OPPORTUNITY_HIGH)
    return null;
  return keyword.opportunity;
}

const settledFor = (
  keyword: TrackedKeywordItem,
  app: ActionContextApp,
  covered: ReadonlySet<string>,
  now: Date,
): boolean =>
  covered.has(keyword.keywordId) ||
  !fitsOwnListing(keyword.keywordClass) ||
  ranksWell(app.rankingDaysByKeyword.get(keyword.keywordId) ?? [], now);

const qualifiesFor = (keyword: TrackedKeywordItem): boolean =>
  keyword.scoreOutdated === true || qualifyingOpportunity(keyword) !== null;

function siblingFacts(
  app: ActionContextApp,
  market: ActionMarketMetadata,
  siblings: AccentGroups,
  now: Date,
): SiblingFacts {
  const judged = (uncovered: boolean) =>
    new Set(
      market.coverage
        .filter((row) => row.uncovered === uncovered)
        .map((row) => row.keywordId),
    );
  const covered = judged(false);
  const uncovered = judged(true);
  const grouped = app.trackedKeywords.filter(
    (keyword) =>
      keyword.country === market.country && siblings.has(keyword.keywordId),
  );
  const settled = new Set(
    grouped
      .filter((keyword) => settledFor(keyword, app, covered, now))
      .map((keyword) => keyword.keywordId),
  );
  const qualifying = new Set(
    grouped
      .filter(
        (keyword) => uncovered.has(keyword.keywordId) && qualifiesFor(keyword),
      )
      .map((keyword) => keyword.keywordId),
  );
  return {
    settles: (keywordId) => settled.has(keywordId),
    qualifies: (keywordId) => qualifying.has(keywordId),
  };
}

function advisable(
  keyword: TrackedKeywordItem,
  country: string,
  siblings: AccentGroups,
  facts: SiblingFacts,
): boolean {
  return (
    keyword.active &&
    keyword.country === country &&
    fitsOwnListing(keyword.keywordClass) &&
    !skippedForSibling(siblings, keyword.keywordId, facts)
  );
}

function detectInMarket(
  app: ActionContextApp,
  market: ActionMarketMetadata,
  siblings: AccentGroups,
  now: Date,
): DetectedAction[] {
  const coverage = new Map<string, KeywordCoverageRow>(
    market.coverage.map((row) => [row.keywordId, row]),
  );
  const indexed = indexedFields(market.fields);
  const facts = siblingFacts(app, market, siblings, now);

  const detections: DetectedAction[] = [];
  for (const keyword of app.trackedKeywords) {
    if (!advisable(keyword, market.country, siblings, facts)) continue;
    const withheld = keyword.scoreOutdated === true;
    const opportunity = withheld
      ? (keyword.opportunity ?? 0)
      : qualifyingOpportunity(keyword);
    if (opportunity === null) continue;
    const row = coverage.get(keyword.keywordId);
    if (!row || !row.uncovered) continue;
    if (ranksWell(app.rankingDaysByKeyword.get(keyword.keywordId) ?? [], now)) {
      continue;
    }
    const unreleased = app.movedKeywordFingerprints.has(
      keywordActionFingerprint('keyword.add_uncovered', {
        appId: app.id,
        store: app.store,
        country: market.country,
        keywordId: keyword.keywordId,
      }),
    );
    const placements = unreleased
      ? []
      : (market.placements.get(keyword.keywordId) ?? []);
    const advice: PlacementAdvice = unreleased
      ? { blockedBy: [MOVE_UNRELEASED_BLOCK] }
      : placementAdvice(app.store, placements);
    const held = withheld || isBlocked(advice);

    const evidence: KeywordAddUncoveredEvidence = {
      rule: 'keyword.add_uncovered',
      opportunity,
      traffic: keyword.traffic,
      difficulty: keyword.difficulty,
      volume: keyword.volume,
      relevance: keyword.relevance,
      latestPosition: keyword.latestPosition,
      latestDepth: keyword.latestDepth,
      indexedFields: indexed,
      uncoveredFields: row.fields
        .filter((field) => !field.covered)
        .map((field) => field.field),
      keywordFieldCharsFree: keywordFieldCharsFree(
        app.store,
        market.fields,
        placements,
      ),
      scoreProvenance: keyword.scoreProvenance,
      ...advice,
    };

    detections.push({
      rule: 'keyword.add_uncovered',
      appId: app.id,
      store: app.store,
      country: market.country,
      keywordId: keyword.keywordId,
      discriminator: null,
      terms: {
        reach: (keyword.volume ?? 0) / 100,
        severity: opportunity / 100,
        confidence: keyword.scoreProvenance
          ? UNCOVERED_PROVENANCE_CONFIDENCE[keyword.scoreProvenance.confidence]
          : UNCOVERED_UNSCORED_CONFIDENCE,
      },
      evidence,
      ...(held ? { withheld: true as const } : {}),
    });
  }
  return detections;
}

export const marketKey = (appId: string, country: string): string =>
  `${appId}:${country}`;

interface PlannedMarket {
  key: string;
  detections: DetectedAction[];
  left: MarketPlan;
}

const NO_HOLDS: HeldKeywords = new Map();

const plannedMarkets = (
  context: ActionContext,
  holds: HeldKeywords,
  now: Date,
): PlannedMarket[] =>
  context.apps.flatMap((app) => {
    const siblings = accentSiblings(app.trackedKeywords);
    return appListings(app).map((market) => {
      const start = openPlan(market.fields);
      const plan = planDetections(
        detectInMarket(app, market, siblings, now).map((detection) =>
          withHold(detection, holds),
        ),
        () => start,
        app.declinedKeywordFingerprints,
      );
      return {
        key: marketKey(app.id, market.country),
        detections: plan.detections,
        left: plan.left.get(market.country) ?? start,
      };
    });
  });

export function detectKeywordAddUncovered(
  context: ActionContext,
  now: Date,
  holds: HeldKeywords = NO_HOLDS,
): DetectedAction[] {
  return plannedMarkets(context, holds, now).flatMap(
    (market) => market.detections,
  );
}

export function plannedUncovered(
  context: ActionContext,
  now: Date,
  holds: HeldKeywords,
): ReadonlyMap<string, MarketPlan> {
  return new Map(
    plannedMarkets(context, holds, now).map((market) => [
      market.key,
      market.left,
    ]),
  );
}

export const keywordAddUncoveredDetector: ActionDetector = {
  rule: 'keyword.add_uncovered',
  detect: (context, now) =>
    detectKeywordAddUncovered(context, now, heldKeywords(context, now)),
};
