import {
  ActionDroppedKeyword,
  RankInvestigateUnexplainedDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { clampUnit, NO_TERMS } from '../action-impact';
import type { DetectedAction } from '../action-rule';
import {
  comparableVisibility,
  VisibilityComparison,
} from './comparable-visibility';
import {
  daysBetween,
  dropConfirmed,
  dropOnset,
  keywordsFallConfirmed,
  OnsetInput,
} from './drop-onset';
import { indexedChangesOf } from './indexed-changes';
import { listedDays } from './listed-days';
import {
  meanVolatility,
  REGRESSION_MIN_DROPPED_KEYWORDS,
  REGRESSION_MIN_VISIBILITY_DROP,
  REGRESSION_ONSET_MAX_DAYS,
  REGRESSION_RECOVERY_TOLERANCE,
  REGRESSION_TOTAL_SEVERITY_DROP,
  REGRESSION_WINDOW_DAYS,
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

export const round1 = (value: number): number => Math.round(value * 10) / 10;

export function ownChangeDays(
  app: ActionContextApp,
  country: string,
): string[] {
  return indexedChangesOf(app, country)
    .map((event) => event.capturedAt.toISOString().slice(0, 10))
    .sort();
}

export function explainingChange(
  changeDays: readonly string[],
  onset: string | null,
  now: Date,
): string | null {
  const explaining = changeDays.filter((date) =>
    onset === null
      ? date >= windowStart(now, UNEXPLAINED_WINDOW_DAYS)
      : date >= windowStart(now, REGRESSION_WINDOW_DAYS) &&
        date <= onset &&
        daysBetween(date, onset) <= REGRESSION_ONSET_MAX_DAYS,
  );
  return explaining.at(-1) ?? null;
}

export function droppedSince(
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

export interface VisibilityShift {
  comparison: VisibilityComparison | null;
  points: number;
  baselineDates: string[];
  laterDates: string[];
}

export function visibilityShift(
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

export interface Market {
  app: ActionContextApp;
  country: string;
  active: TrackedKeywordItem[];
  rankDropThreshold: number;
  searchChanges: readonly Date[];
  now: Date;
}

export const subjectOf = ({ app, country }: Market) => ({
  rule: 'rank.investigate_unexplained_drop' as const,
  appId: app.id,
  store: app.store,
  country,
  keywordId: null,
  discriminator: null,
});

export function heldUnexplained(market: Market): DetectedAction {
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

export interface Judged {
  before: number;
  after: number;
  points: number;
  since: string;
  withheld: boolean;
}

export function judgedDetection(
  market: Market,
  judged: Judged,
): DetectedAction {
  const { app, country, active, rankDropThreshold } = market;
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
      dateBefore(judged.since, UNEXPLAINED_KEYWORD_LOOKBACK_DAYS),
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

const onsetInput = (
  { app, country }: Market,
  shift: VisibilityShift,
): OnsetInput => ({
  keywords: app.keywordsByCountry.get(country) ?? [],
  rankingDays: app.rankingDaysByKeyword,
  beforeDates: shift.baselineDates,
  laterDates: shift.laterDates,
  minDrop: UNEXPLAINED_MIN_VISIBILITY_DROP,
  recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
});

export const onsetIn = (
  market: Market,
  shift: VisibilityShift,
): string | null => dropOnset(onsetInput(market, shift));

export function fallConfirmed(
  market: Market,
  shift: VisibilityShift,
  fallen: readonly ActionDroppedKeyword[],
  since: string,
): boolean {
  return (
    dropConfirmed(onsetInput(market, shift)) ||
    keywordsFallConfirmed({
      keywords: fallen,
      rankingDays: market.app.rankingDaysByKeyword,
      beforeDates: [since],
      laterDates: shift.laterDates.filter((date) => date > since),
      threshold: market.rankDropThreshold,
      minKeywords: UNEXPLAINED_MIN_DROPPED_KEYWORDS,
    })
  );
}
