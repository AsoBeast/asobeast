import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContext } from '../action-context';
import type { ActionDetector, DetectedAction } from '../action-rule';
import {
  ActionAnchor,
  anchorOf,
  isSmallRankFall,
  RANK_ANCHOR_MAX_DAYS,
  smallRankFallRanOut,
  utcDayOf,
} from '../action-anchors';
import { searchChangedSince } from '../search-change-window';
import {
  checkedThrough,
  comparableVisibility,
  steadyVisibility,
} from './comparable-visibility';
import { deepensEarlierDrop } from './blamed-drop';
import { confirmedRankings } from './confirmed-checks';
import { keywordsOnset } from './drop-onset';
import { lastKnownRankings } from './filled-checks';
import {
  fallenKeywords,
  FallenKeywords,
  fallenSinceAnchor,
  namedAreBack,
  namedIds,
} from './fallen-keywords';
import {
  blamedChangeDay,
  REGRESSION_ONSET_MAX_DAYS,
} from './rank-investigate-drop';
import {
  droppedBy,
  explainingChange,
  fallConfirmed,
  fallenSince,
  fellEnough,
  heldUnexplained,
  judgedDetection,
  Levels,
  Market,
  onsetIn,
  ownChangeDays,
  subjectOf,
  UNEXPLAINED_BASELINE_FROM_DAYS,
  UNEXPLAINED_KEYWORD_LOOKBACK_DAYS,
  UNEXPLAINED_MIN_BASELINE_POINTS,
  UNEXPLAINED_MIN_DROPPED_KEYWORDS,
  UNEXPLAINED_MIN_KEYWORDS,
  UNEXPLAINED_RECENT_DAYS,
  UNEXPLAINED_WINDOW_DAYS,
  visibilityShift,
} from './unexplained-drop-market';
import { dateBefore, dateDaysAgo, daysBetween, withinWindow } from './window';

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

const confirmedIn = ({ app, active }: Market) =>
  confirmedRankings(app.rankingDaysByKeyword, active);

function slidingJudgement(market: Market): DetectedAction | null {
  const { app, country, active, now } = market;
  const shift = visibilityShift(app, country, now);
  if (!shift?.comparison || !shift.confirmed) return heldUnexplained(market);
  const { comparison, confirmed } = shift;
  const lookback = dateDaysAgo(now, UNEXPLAINED_KEYWORD_LOOKBACK_DAYS);
  const seen = fallenSince(market, active, lookback, { checks: 'seen' });
  if (!fellEnough(comparison, seen)) return null;
  const dropped = fallenSince(market, active, lookback, {
    checks: 'confirmed',
  });
  const onset = onsetIn(market, shift);
  const underWay = onset === null || onset.mayStart === shift.laterDates[0];
  const explained = () =>
    explainingChange(ownChangeDays(app, country), onset, now) !== null ||
    (underWay && blamedChangeDay(market) !== null) ||
    deepensEarlierDrop(market, dropped);
  return judgedDetection(market, {
    before: confirmed.before,
    after: confirmed.after,
    points: shift.points,
    since: utcDayOf(now),
    dropped,
    withheld:
      !fallConfirmed(market, shift, seen, lookback) ||
      !fellEnough(confirmed, dropped) ||
      explained(),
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

function smallFallExplained(market: Market, since: string): boolean {
  const { app, country, active, rankDropThreshold } = market;
  const checkedDates = (app.visibilityByCountry.get(country) ?? []).map(
    (point) => point.date,
  );
  return ownChangeDays(app, country)
    .filter((change) => change > since)
    .some((change) => {
      const onset = keywordsOnset({
        keywords: active,
        rankingDays: app.rankingDaysByKeyword,
        beforeDates: [dateBefore(change, 1)],
        laterDates: checkedDates.filter((date) => date >= change),
        threshold: rankDropThreshold,
        minKeywords: UNEXPLAINED_MIN_DROPPED_KEYWORDS,
      });
      return (
        onset !== null &&
        daysBetween(change, onset) <= REGRESSION_ONSET_MAX_DAYS
      );
    });
}

function freshFallExplained(market: Market, since: string): boolean {
  if (smallFallExplained(market, since)) return true;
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

const stillFell = (levels: Levels, { down }: FallenKeywords): boolean =>
  droppedBy(levels) || (down && levels.after < levels.before);

function remeasuredJudgement(
  market: Market,
  anchor: ActionAnchor,
): DetectedAction | null {
  const panel = anchoredPanel(market, anchor.since);
  const days = confirmedIn(market);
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
      dropped: fallen.named,
      withheld: false,
    });
  }
  const lastKnown = comparableVisibility(
    panel,
    lastKnownRankings(days, days, panel, dates.recent),
    dates.baseline,
    dates.recent,
  );
  if (droppedBy(lastKnown)) return heldUnexplained(market);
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
  const { searchChanges, now } = market;
  if (searchChangedSince(searchChanges, anchor.since, now)) {
    return heldUnexplained(market);
  }
  const before = storedVisibilityBefore(anchor.evidence);
  if (before === null) return undefined;
  if (freshFallExplained(market, anchor.since)) {
    return namedAreBack(market, anchor) ? null : heldUnexplained(market);
  }
  if (storedPanelLeft(market, anchor)) {
    return remeasuredJudgement(market, anchor);
  }
  const points = windowPoints(market);
  const recentDates = points
    .slice(-UNEXPLAINED_RECENT_DAYS)
    .map((point) => point.date);
  const panel = anchoredPanel(market, anchor.since);
  const days = confirmedIn(market);
  const current = steadyVisibility(panel, days, recentDates);
  if (current === null) return heldUnexplained(market);
  const levels = { before, after: current.visibility };
  const fallen = fallenKeywords(market, anchor);
  if (!stillFell(levels, fallen)) {
    const lastKnown = steadyVisibility(
      panel,
      lastKnownRankings(days, days, panel, recentDates),
      recentDates,
    );
    return fallen.mayBeDown ||
      (lastKnown && droppedBy({ before, after: lastKnown.visibility }))
      ? heldUnexplained(market)
      : null;
  }
  return judgedDetection(market, {
    ...levels,
    points: points.length,
    since: anchor.since,
    dropped: fallen.named,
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

interface JudgedMarket {
  market: Market;
  detection: DetectedAction | null;
}

const judgedRuns = new WeakMap<
  ActionContext,
  { at: number; markets: readonly JudgedMarket[] }
>();

function judgedMarkets(
  context: ActionContext,
  now: Date,
): readonly JudgedMarket[] {
  const at = now.getTime();
  const judged = judgedRuns.get(context);
  if (judged?.at === at) return judged.markets;
  const markets = marketsOf(context, now).map((market) => ({
    market,
    detection: detectInCountry(market),
  }));
  judgedRuns.set(context, { at, markets });
  return markets;
}

export function detectRankInvestigateUnexplainedDrop(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return judgedMarkets(context, now)
    .map(({ detection }) => detection)
    .filter((detection) => detection !== null);
}

export interface UnexplainedFall {
  appId: string;
  country: string;
  keywordIds: string[];
}

function fallenIn({ market, detection }: JudgedMarket): string[] {
  if (detection === null) return [];
  if (!detection.withheld) return namedIds(detection.evidence);
  const anchor = openAnchor(market);
  if (
    anchor === null ||
    searchChangedSince(market.searchChanges, anchor.since, market.now)
  ) {
    return [];
  }
  const named = new Set(namedIds(anchor.evidence));
  return fallenSinceAnchor(market, anchor, market.active).filter((keywordId) =>
    named.has(keywordId),
  );
}

export const unexplainedFalls = (
  context: ActionContext,
  now: Date,
): UnexplainedFall[] =>
  judgedMarkets(context, now).map((judged) => ({
    appId: judged.market.app.id,
    country: judged.market.country,
    keywordIds: fallenIn(judged),
  }));

export const rankInvestigateUnexplainedDropDetector: ActionDetector = {
  rule: 'rank.investigate_unexplained_drop',
  detect: detectRankInvestigateUnexplainedDrop,
};
