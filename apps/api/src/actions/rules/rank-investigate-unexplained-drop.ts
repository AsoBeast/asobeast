import {
  ActionDroppedKeyword,
  RankInvestigateUnexplainedDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionContext, ActionContextApp } from '../action-context';
import { clampUnit, NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import {
  ActionAnchor,
  anchorOf,
  RANK_ANCHOR_MAX_DAYS,
  utcDayOf,
} from '../action-anchors';
import { searchChangedSince } from '../search-change-window';
import {
  comparableVisibility,
  steadyVisibility,
  VisibilityComparison,
} from './comparable-visibility';
import { daysBetween, dropOnset } from './drop-onset';
import { indexedChangesOf } from './indexed-changes';
import { listedDays } from './listed-days';
import {
  meanVolatility,
  REGRESSION_MIN_DROPPED_KEYWORDS,
  REGRESSION_MIN_VISIBILITY_DROP,
  REGRESSION_ONSET_MAX_DAYS,
  REGRESSION_RECOVERY_TOLERANCE,
  REGRESSION_TOTAL_SEVERITY_DROP,
} from './rank-investigate-drop';
import { isVolatile, VOLATILITY_DAMPED_CONFIDENCE } from './serp-volatility';
import { dateBefore, dateDaysAgo, windowStart, withinWindow } from './window';

export const UNEXPLAINED_WINDOW_DAYS = 14;
export const UNEXPLAINED_RECENT_DAYS = 3;
export const UNEXPLAINED_BASELINE_FROM_DAYS = 8;
export const UNEXPLAINED_KEYWORD_LOOKBACK_DAYS = 7;
export const UNEXPLAINED_MIN_KEYWORDS = 5;
export const UNEXPLAINED_MIN_BASELINE_POINTS = 3;
export const UNEXPLAINED_MIN_VISIBILITY_DROP = REGRESSION_MIN_VISIBILITY_DROP;
export const UNEXPLAINED_MIN_DROPPED_KEYWORDS = REGRESSION_MIN_DROPPED_KEYWORDS;
export const UNEXPLAINED_TOTAL_SEVERITY_DROP = REGRESSION_TOTAL_SEVERITY_DROP;

const round1 = (value: number): number => Math.round(value * 10) / 10;

function ownChangeDays(app: ActionContextApp, country: string): string[] {
  return indexedChangesOf(app, country)
    .map((event) => event.capturedAt.toISOString().slice(0, 10))
    .sort();
}

function explainingChange(
  changeDays: readonly string[],
  onset: string | null,
  now: Date,
): string | null {
  const explaining = changeDays.filter(
    (date) =>
      date >= windowStart(now, UNEXPLAINED_WINDOW_DAYS) &&
      (onset === null ||
        (date <= onset &&
          daysBetween(date, onset) <= REGRESSION_ONSET_MAX_DAYS)),
  );
  return explaining.at(-1) ?? null;
}

function droppedSince(
  app: ActionContextApp,
  keywords: TrackedKeywordItem[],
  since: string,
  threshold: number,
): ActionDroppedKeyword[] {
  return keywords.flatMap((keyword) => {
    const days = listedDays(
      app.rankingDaysByKeyword.get(keyword.keywordId) ?? [],
    ).sort((left, right) => left.date.localeCompare(right.date));
    const before = days.filter((day) => day.date <= since).at(-1);
    const latest = days.at(-1);
    if (!before || !latest || latest.date <= before.date) return [];
    if (before.position === null) return [];
    const fall =
      latest.position === null
        ? Number.POSITIVE_INFINITY
        : latest.position - before.position;
    if (fall < threshold) return [];
    return [
      {
        keywordId: keyword.keywordId,
        text: keyword.text,
        from: before.position,
        to: latest.position,
      },
    ];
  });
}

interface VisibilityShift {
  comparison: VisibilityComparison | null;
  points: number;
  baselineDates: string[];
  laterDates: string[];
}

function visibilityShift(
  app: ActionContextApp,
  country: string,
  now: Date,
): VisibilityShift | null {
  const baselineTo = dateDaysAgo(now, UNEXPLAINED_BASELINE_FROM_DAYS);
  const points = withinWindow(
    app.visibilityByCountry.get(country) ?? [],
    now,
    UNEXPLAINED_WINDOW_DAYS,
  ).sort((left, right) => left.date.localeCompare(right.date));
  const baseline = points.filter((point) => point.date <= baselineTo);
  if (baseline.length < UNEXPLAINED_MIN_BASELINE_POINTS) return null;
  const baselineDates = baseline.map((point) => point.date);
  const comparison = comparableVisibility(
    app.keywordsByCountry.get(country) ?? [],
    app.rankingDaysByKeyword,
    baselineDates,
    points.slice(-UNEXPLAINED_RECENT_DAYS).map((point) => point.date),
  );
  return {
    comparison,
    points: points.length,
    baselineDates,
    laterDates: points
      .filter((point) => point.date > baselineTo)
      .map((point) => point.date),
  };
}

interface Market {
  app: ActionContextApp;
  country: string;
  active: TrackedKeywordItem[];
  rankDropThreshold: number;
  searchChanges: readonly Date[];
  now: Date;
}

const subjectOf = ({ app, country }: Market) => ({
  rule: 'rank.investigate_unexplained_drop' as const,
  appId: app.id,
  store: app.store,
  country,
  keywordId: null,
  discriminator: null,
});

function heldUnexplained(market: Market): DetectedAction {
  const { country, active } = market;
  return {
    ...subjectOf(market),
    terms: NO_TERMS,
    evidence: {
      rule: 'rank.investigate_unexplained_drop',
      country,
      visibilityBefore: 0,
      visibilityAfter: 0,
      visibilityDelta: 0,
      windowDays: UNEXPLAINED_WINDOW_DAYS,
      trackedKeywords: active.length,
      droppedKeywords: [],
      meanVolatility: null,
      lastOwnChangeAt: null,
    },
    withheld: true,
  };
}

interface Judged {
  before: number;
  after: number;
  points: number;
  since: string;
  withheld: boolean;
}

function judgedDetection(market: Market, judged: Judged): DetectedAction {
  const { app, country, active, rankDropThreshold, now } = market;
  const delta = round1(judged.before - judged.after);
  const volatility = meanVolatility(app, country);
  const baseConfidence =
    clampUnit(judged.points / UNEXPLAINED_WINDOW_DAYS) *
    (1 - (volatility ?? 0) / 100);
  const totalActive = app.trackedKeywords.filter(
    (keyword) => keyword.active,
  ).length;
  const evidence: RankInvestigateUnexplainedDropEvidence = {
    rule: 'rank.investigate_unexplained_drop',
    country,
    visibilityBefore: judged.before,
    visibilityAfter: judged.after,
    visibilityDelta: delta,
    windowDays: UNEXPLAINED_WINDOW_DAYS,
    trackedKeywords: active.length,
    droppedKeywords: droppedSince(
      app,
      active,
      dateDaysAgo(now, UNEXPLAINED_KEYWORD_LOOKBACK_DAYS),
      rankDropThreshold,
    ),
    meanVolatility: volatility,
    lastOwnChangeAt: ownChangeDays(app, country).at(-1) ?? null,
    since: judged.since,
  };
  return {
    ...subjectOf(market),
    terms: {
      reach: active.length / Math.max(totalActive, 1),
      severity: clampUnit(delta / UNEXPLAINED_TOTAL_SEVERITY_DROP),
      confidence: isVolatile(volatility)
        ? Math.min(VOLATILITY_DAMPED_CONFIDENCE, baseConfidence)
        : baseConfidence,
    },
    evidence,
    ...(judged.withheld ? { withheld: true as const } : {}),
  };
}

function onsetIn(market: Market, shift: VisibilityShift): string | null {
  const { app, country } = market;
  return dropOnset({
    keywords: app.keywordsByCountry.get(country) ?? [],
    rankingDays: app.rankingDaysByKeyword,
    beforeDates: shift.baselineDates,
    laterDates: shift.laterDates,
    minDrop: UNEXPLAINED_MIN_VISIBILITY_DROP,
    recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
  });
}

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
