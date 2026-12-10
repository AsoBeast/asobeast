import { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContext } from '../action-context';
import type { ActionDetector, DetectedAction } from '../action-rule';
import {
  ActionAnchor,
  anchorOf,
  RANK_ANCHOR_MAX_DAYS,
  utcDayOf,
} from '../action-anchors';
import { searchChangedSince } from '../search-change-window';
import { steadyVisibility } from './comparable-visibility';
import { REGRESSION_RECOVERY_TOLERANCE } from './rank-investigate-drop';
import {
  droppedSince,
  explainingChange,
  heldUnexplained,
  judgedDetection,
  Market,
  onsetIn,
  ownChangeDays,
  round1,
  subjectOf,
  UNEXPLAINED_BASELINE_FROM_DAYS,
  UNEXPLAINED_KEYWORD_LOOKBACK_DAYS,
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
  const fallen = droppedSince(
    app,
    market.active,
    dateDaysAgo(now, UNEXPLAINED_KEYWORD_LOOKBACK_DAYS),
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
  const explained =
    explainingChange(
      ownChangeDays(app, country),
      onsetIn(market, shift),
      now,
    ) !== null;
  return judgedDetection(market, {
    before: comparison.before,
    after: comparison.after,
    points: shift.points,
    since: utcDayOf(now),
    withheld: explained,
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

function anchoredJudgement(
  market: Market,
  anchor: ActionAnchor,
): DetectedAction | null | undefined {
  const { app, country, searchChanges, now } = market;
  if (searchChangedSince(searchChanges, anchor.since, now)) {
    return heldUnexplained(market);
  }
  const before = storedVisibilityBefore(anchor.evidence);
  if (before === null || storedPanelLeft(market, anchor)) return undefined;
  const points = withinWindow(
    app.visibilityByCountry.get(country) ?? [],
    now,
    UNEXPLAINED_WINDOW_DAYS,
  ).sort((left, right) => left.date.localeCompare(right.date));
  const current = steadyVisibility(
    anchoredPanel(market, anchor.since),
    app.rankingDaysByKeyword,
    points.slice(-UNEXPLAINED_RECENT_DAYS).map((point) => point.date),
  );
  if (current === null) return heldUnexplained(market);
  if (freshFallExplained(market, anchor.since)) return heldUnexplained(market);
  if (round1(before - current.visibility) < UNEXPLAINED_MIN_VISIBILITY_DROP) {
    return null;
  }
  return judgedDetection(market, {
    before,
    after: current.visibility,
    points: points.length,
    since: anchor.since,
    withheld: false,
  });
}

function detectInCountry(market: Market): DetectedAction | null {
  if (market.active.length < UNEXPLAINED_MIN_KEYWORDS) return null;
  const anchor = anchorOf(
    market.app,
    subjectOf(market),
    market.now,
    RANK_ANCHOR_MAX_DAYS,
  );
  const anchored =
    anchor === null ? undefined : anchoredJudgement(market, anchor);
  return anchored === undefined ? slidingJudgement(market) : anchored;
}

export function detectRankInvestigateUnexplainedDrop(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return context.apps.flatMap((app) =>
    [...app.keywordsByCountry.keys()]
      .map((country) =>
        detectInCountry({
          app,
          country,
          active: (app.keywordsByCountry.get(country) ?? []).filter(
            (keyword) => keyword.active,
          ),
          rankDropThreshold: context.rankDropThreshold,
          searchChanges: context.searchRevisionChanges.get(app.store) ?? [],
          now,
        }),
      )
      .filter((detection): detection is DetectedAction => detection !== null),
  );
}

export const rankInvestigateUnexplainedDropDetector: ActionDetector = {
  rule: 'rank.investigate_unexplained_drop',
  detect: detectRankInvestigateUnexplainedDrop,
};
