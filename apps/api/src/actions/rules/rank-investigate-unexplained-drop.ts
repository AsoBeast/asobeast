import type {
  ActionDroppedKeyword,
  RankInvestigateUnexplainedDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionContext } from '../action-context';
import type { ActionDetector, DetectedAction } from '../action-rule';
import {
  ActionAnchor,
  anchorExpired,
  anchorOf,
  isSmallRankFall,
  KEYWORD_ANCHOR_MAX_DAYS,
  RANK_ANCHOR_MAX_DAYS,
  smallRankFallRanOut,
  utcDayOf,
} from '../action-anchors';
import { searchChangedSince } from '../search-change-window';
import {
  checkedThrough,
  comparableVisibility,
  steadyVisibility,
  VisibilityComparison,
} from './comparable-visibility';
import {
  blamedChangeDay,
  REGRESSION_RECOVERY_TOLERANCE,
} from './rank-investigate-drop';
import {
  droppedSince,
  explainingChange,
  fallConfirmed,
  heldUnexplained,
  judgedDetection,
  Market,
  onsetIn,
  ownChangeDays,
  round1,
  subjectOf,
  UNEXPLAINED_BASELINE_FROM_DAYS,
  UNEXPLAINED_KEYWORD_LOOKBACK_DAYS,
  UNEXPLAINED_MIN_BASELINE_POINTS,
  UNEXPLAINED_MIN_DROPPED_KEYWORDS,
  UNEXPLAINED_MIN_KEYWORDS,
  UNEXPLAINED_MIN_VISIBILITY_DROP,
  UNEXPLAINED_RECENT_DAYS,
  UNEXPLAINED_WINDOW_DAYS,
  visibilityShift,
} from './unexplained-drop-market';
import { dateBefore, dateDaysAgo, withinWindow } from './window';

export {
  UNEXPLAINED_BASELINE_FROM_DAYS,
  UNEXPLAINED_KEYWORD_LOOKBACK_DAYS,
  UNEXPLAINED_MIN_BASELINE_POINTS,
  UNEXPLAINED_MIN_DROPPED_KEYWORDS,
  UNEXPLAINED_MIN_KEYWORDS,
  UNEXPLAINED_MIN_VISIBILITY_DROP,
  UNEXPLAINED_RECENT_DAYS,
  UNEXPLAINED_TOTAL_SEVERITY_DROP,
  UNEXPLAINED_WINDOW_DAYS,
} from './unexplained-drop-market';

function slidingJudgement(market: Market): DetectedAction | null {
  const { app, country, now } = market;
  const shift = visibilityShift(app, country, now);
  if (shift === null || shift.comparison === null) {
    return heldUnexplained(market);
  }
  const { comparison } = shift;
  const delta = round1(comparison.before - comparison.after);
  const lookback = dateDaysAgo(now, UNEXPLAINED_KEYWORD_LOOKBACK_DAYS);
  const fallen = droppedSince(
    app,
    market.active,
    lookback,
    market.rankDropThreshold,
  );
  if (delta <= 0) return null;
  if (
    delta < UNEXPLAINED_MIN_VISIBILITY_DROP &&
    fallen.length < UNEXPLAINED_MIN_DROPPED_KEYWORDS
  ) {
    return null;
  }
  if (comparison.after >= comparison.before - REGRESSION_RECOVERY_TOLERANCE) {
    return null;
  }
  const onset = onsetIn(market, shift);
  const underWay = onset === null || onset === shift.laterDates[0];
  const explained =
    explainingChange(ownChangeDays(app, country), onset, now) !== null ||
    (underWay && blamedChangeDay(market) !== null);
  return judgedDetection(market, {
    before: comparison.before,
    after: comparison.after,
    points: shift.points,
    since: utcDayOf(now),
    withheld: explained || !fallConfirmed(market, shift, fallen, lookback),
  });
}

function storedVisibilityBefore(evidence: unknown): number | null {
  if (typeof evidence !== 'object' || evidence === null) return null;
  const { visibilityBefore, visibilityDelta } = evidence as Partial<
    Record<string, unknown>
  >;
  return typeof visibilityBefore === 'number' &&
    typeof visibilityDelta === 'number' &&
    visibilityDelta > 0
    ? visibilityBefore
    : null;
}

function measuredBy(
  market: Market,
  since: string,
): (keyword: TrackedKeywordItem) => boolean {
  const lastDay = dateBefore(since, UNEXPLAINED_BASELINE_FROM_DAYS);
  return (keyword) =>
    (market.app.rankingDaysByKeyword.get(keyword.keywordId) ?? []).some(
      (day) => day.date <= lastDay,
    );
}

function anchoredPanel(market: Market, since: string): TrackedKeywordItem[] {
  return market.active.filter(measuredBy(market, since));
}

function storedPanelLeft(market: Market, anchor: ActionAnchor): boolean {
  const tracked = market.app.keywordsByCountry.get(market.country) ?? [];
  const { trackedKeywords } = anchor.evidence as Partial<
    Record<string, unknown>
  >;
  const measured = measuredBy(market, anchor.since);
  return (
    tracked.some((keyword) => !keyword.active && measured(keyword)) ||
    (typeof trackedKeywords === 'number' && tracked.length < trackedKeywords)
  );
}

function freshFallExplained(market: Market, since: string): boolean {
  const shift = visibilityShift(market.app, market.country, market.now);
  if (shift === null) return false;
  const onset = onsetIn(market, shift);
  if (onset === null) return false;
  const change = explainingChange(
    ownChangeDays(market.app, market.country),
    onset,
    market.now,
  );
  return change !== null && change > since;
}

function windowPoints(market: Market) {
  return withinWindow(
    market.app.visibilityByCountry.get(market.country) ?? [],
    market.now,
    UNEXPLAINED_WINDOW_DAYS,
  ).sort((left, right) => left.date.localeCompare(right.date));
}

function anchorDates(market: Market, since: string) {
  const dates = (market.app.visibilityByCountry.get(market.country) ?? [])
    .map((point) => point.date)
    .sort();
  const baselineFrom = dateBefore(since, UNEXPLAINED_WINDOW_DAYS - 1);
  const baselineTo = dateBefore(since, UNEXPLAINED_BASELINE_FROM_DAYS);
  return {
    baseline: dates.filter(
      (date) => date >= baselineFrom && date <= baselineTo,
    ),
    fall: dates
      .filter((date) => date >= since)
      .slice(0, UNEXPLAINED_RECENT_DAYS),
    recent: windowPoints(market)
      .slice(-UNEXPLAINED_RECENT_DAYS)
      .map((point) => point.date),
  };
}

type Levels = Pick<VisibilityComparison, 'before' | 'after'>;

const droppedBy = (levels: Levels | null): boolean =>
  levels !== null &&
  round1(levels.before - levels.after) >= UNEXPLAINED_MIN_VISIBILITY_DROP;

interface FallenKeywords {
  down: boolean;
  mayBeDown: boolean;
}

function storedDroppedIds(evidence: unknown): string[] {
  const { droppedKeywords } =
    evidence as Partial<RankInvestigateUnexplainedDropEvidence>;
  return (droppedKeywords ?? []).map(({ keywordId }) => keywordId);
}

const fallenSinceAnchor = (
  { app, active, rankDropThreshold }: Market,
  anchor: ActionAnchor,
): ActionDroppedKeyword[] =>
  droppedSince(
    app,
    active,
    dateBefore(anchor.since, UNEXPLAINED_KEYWORD_LOOKBACK_DAYS),
    rankDropThreshold,
  );

function fallenKeywords(market: Market, anchor: ActionAnchor): FallenKeywords {
  const { active, now } = market;
  if (anchorExpired(anchor, now, KEYWORD_ANCHOR_MAX_DAYS)) {
    return { down: false, mayBeDown: false };
  }
  const fallen = fallenSinceAnchor(market, anchor).length;
  const activeIds = new Set(active.map(({ keywordId }) => keywordId));
  const left = storedDroppedIds(anchor.evidence).filter(
    (keywordId) => !activeIds.has(keywordId),
  ).length;
  return {
    down: fallen >= UNEXPLAINED_MIN_DROPPED_KEYWORDS,
    mayBeDown: fallen + left >= UNEXPLAINED_MIN_DROPPED_KEYWORDS,
  };
}

const stillFell = (levels: Levels, { down }: FallenKeywords): boolean =>
  droppedBy(levels) || (down && levels.after < levels.before);

function remeasuredJudgement(
  market: Market,
  anchor: ActionAnchor,
): DetectedAction | null {
  const panel = anchoredPanel(market, anchor.since);
  const days = market.app.rankingDaysByKeyword;
  const dates = anchorDates(market, anchor.since);
  if (dates.baseline.length < UNEXPLAINED_MIN_BASELINE_POINTS) {
    return heldUnexplained(market);
  }
  const current = comparableVisibility(
    panel,
    days,
    dates.baseline,
    dates.recent,
  );
  const fallen = fallenKeywords(market, anchor);
  if (current !== null && stillFell(current, fallen)) {
    return judgedDetection(market, {
      before: current.before,
      after: current.after,
      points: windowPoints(market).length,
      since: anchor.since,
      withheld: false,
    });
  }
  if (fallen.down || isSmallRankFall(anchor.evidence)) {
    return fallen.mayBeDown ? heldUnexplained(market) : null;
  }
  const throughout = checkedThrough(panel, days, [
    dates.baseline,
    dates.fall,
    dates.recent,
  ]);
  const fell = comparableVisibility(
    throughout,
    days,
    dates.baseline,
    dates.fall,
  );
  const latest = comparableVisibility(
    throughout,
    days,
    dates.baseline,
    dates.recent,
  );
  return droppedBy(fell) && latest !== null && !droppedBy(latest)
    ? null
    : heldUnexplained(market);
}

function anchoredJudgement(
  market: Market,
  anchor: ActionAnchor,
): DetectedAction | null | undefined {
  const { app, searchChanges, now } = market;
  if (searchChangedSince(searchChanges, anchor.since, now)) {
    return heldUnexplained(market);
  }
  const before = storedVisibilityBefore(anchor.evidence);
  if (before === null) return undefined;
  if (freshFallExplained(market, anchor.since)) return heldUnexplained(market);
  if (storedPanelLeft(market, anchor)) {
    return remeasuredJudgement(market, anchor);
  }
  const points = windowPoints(market);
  const current = steadyVisibility(
    anchoredPanel(market, anchor.since),
    app.rankingDaysByKeyword,
    points.slice(-UNEXPLAINED_RECENT_DAYS).map((point) => point.date),
  );
  if (current === null) return heldUnexplained(market);
  const levels = { before, after: current.visibility };
  const fallen = fallenKeywords(market, anchor);
  if (!stillFell(levels, fallen)) {
    return fallen.mayBeDown ? heldUnexplained(market) : null;
  }
  return judgedDetection(market, {
    ...levels,
    points: points.length,
    since: anchor.since,
    withheld: false,
  });
}

function openAnchor(market: Market): ActionAnchor | null {
  const stored = anchorOf(
    market.app,
    subjectOf(market),
    market.now,
    RANK_ANCHOR_MAX_DAYS,
  );
  return stored !== null && smallRankFallRanOut(stored, market.now)
    ? null
    : stored;
}

function detectInCountry(market: Market): DetectedAction | null {
  const anchor = openAnchor(market);
  if (market.active.length < UNEXPLAINED_MIN_KEYWORDS) {
    return anchor === null ? null : heldUnexplained(market);
  }
  const anchored =
    anchor === null ? undefined : anchoredJudgement(market, anchor);
  return anchored === undefined ? slidingJudgement(market) : anchored;
}

const marketsOf = (context: ActionContext, now: Date): Market[] =>
  context.apps.flatMap((app) =>
    [...app.keywordsByCountry].map(([country, keywords]) => ({
      app,
      country,
      active: keywords.filter((keyword) => keyword.active),
      rankDropThreshold: context.rankDropThreshold,
      searchChanges: context.searchRevisionChanges.get(app.store) ?? [],
      now,
    })),
  );

export function detectRankInvestigateUnexplainedDrop(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return marketsOf(context, now)
    .map(detectInCountry)
    .filter((detection): detection is DetectedAction => detection !== null);
}

export interface FallenMarket {
  appId: string;
  country: string;
  keywords: ActionDroppedKeyword[];
}

function fallenIn(market: Market): ActionDroppedKeyword[] {
  const detection = detectInCountry(market);
  if (detection === null) return [];
  if (!detection.withheld) {
    return (detection.evidence as RankInvestigateUnexplainedDropEvidence)
      .droppedKeywords;
  }
  const anchor = openAnchor(market);
  if (
    anchor === null ||
    searchChangedSince(market.searchChanges, anchor.since, market.now)
  ) {
    return [];
  }
  const named = new Set(storedDroppedIds(anchor.evidence));
  return fallenSinceAnchor(market, anchor).filter(({ keywordId }) =>
    named.has(keywordId),
  );
}

export const fallenMarkets = (
  context: ActionContext,
  now: Date,
): FallenMarket[] =>
  marketsOf(context, now).map((market) => ({
    appId: market.app.id,
    country: market.country,
    keywords: fallenIn(market),
  }));

export const rankInvestigateUnexplainedDropDetector: ActionDetector = {
  rule: 'rank.investigate_unexplained_drop',
  detect: detectRankInvestigateUnexplainedDrop,
};
