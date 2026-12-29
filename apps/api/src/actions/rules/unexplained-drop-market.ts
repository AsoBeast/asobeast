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
import { confirmedRankings } from './confirmed-checks';
import {
  dropConfirmed,
  dropOnset,
  keywordsFallConfirmed,
  keywordsOnset,
  OnsetInput,
  Onset,
} from './drop-onset';
import { droppedSince, ReadChecks } from './dropped-keywords';
import { indexedChangesOf } from './indexed-changes';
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
import { dateDaysAgo, daysBetween, windowStart, withinWindow } from './window';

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

export type Levels = Pick<VisibilityComparison, 'before' | 'after'>;

export const droppedBy = (levels: Levels | null): boolean =>
  levels !== null &&
  round1(levels.before - levels.after) >= UNEXPLAINED_MIN_VISIBILITY_DROP;

export const fellEnough = (
  levels: Levels,
  fallen: readonly ActionDroppedKeyword[],
): boolean =>
  (droppedBy(levels) || fallen.length >= UNEXPLAINED_MIN_DROPPED_KEYWORDS) &&
  levels.after < levels.before - REGRESSION_RECOVERY_TOLERANCE;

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
  onset: Onset | null,
  now: Date,
): string | null {
  const explaining = changeDays.filter((date) =>
    onset === null
      ? date >= windowStart(now, UNEXPLAINED_WINDOW_DAYS)
      : date >= windowStart(now, REGRESSION_WINDOW_DAYS) &&
        date <= onset.day &&
        daysBetween(date, onset.day) <= REGRESSION_ONSET_MAX_DAYS,
  );
  return explaining.at(-1) ?? null;
}

export interface VisibilityShift {
  comparison: VisibilityComparison | null;
  confirmed: VisibilityComparison | null;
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
  const recentDates = points
    .slice(-UNEXPLAINED_RECENT_DAYS)
    .map((point) => point.date);
  const keywords = app.keywordsByCountry.get(country) ?? [];
  const compare = (rankings: ActionContextApp['rankingDaysByKeyword']) =>
    comparableVisibility(keywords, rankings, baselineDates, recentDates);
  return {
    comparison: compare(app.rankingDaysByKeyword),
    confirmed: compare(confirmedRankings(app.rankingDaysByKeyword, keywords)),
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

export const fallenSince = (
  { app, rankDropThreshold }: Market,
  keywords: readonly TrackedKeywordItem[],
  since: string,
  read: ReadChecks,
): ActionDroppedKeyword[] =>
  droppedSince({
    ...read,
    keywords,
    rankingDays: app.rankingDaysByKeyword,
    since,
    threshold: rankDropThreshold,
  });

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
  dropped: ActionDroppedKeyword[];
  withheld: boolean;
}

export function judgedDetection(
  market: Market,
  judged: Judged,
): DetectedAction {
  const { app, country, active } = market;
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
    droppedKeywords: judged.dropped,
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
  { app, country, rankDropThreshold }: Market,
  shift: VisibilityShift,
): OnsetInput => ({
  keywords: app.keywordsByCountry.get(country) ?? [],
  rankingDays: app.rankingDaysByKeyword,
  beforeDates: shift.baselineDates,
  laterDates: shift.laterDates,
  threshold: rankDropThreshold,
  minKeywords: UNEXPLAINED_MIN_DROPPED_KEYWORDS,
  minDrop: UNEXPLAINED_MIN_VISIBILITY_DROP,
  recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
});

export const onsetIn = (market: Market, shift: VisibilityShift): Onset | null =>
  dropOnset(onsetInput(market, shift));

export const keywordsFellOn = (
  { app, active, rankDropThreshold }: Market,
  { laterDates }: VisibilityShift,
  since: string,
): string | null =>
  keywordsOnset({
    keywords: active,
    rankingDays: app.rankingDaysByKeyword,
    beforeDates: [since],
    laterDates: laterDates.filter((date) => date > since),
    threshold: rankDropThreshold,
    minKeywords: UNEXPLAINED_MIN_DROPPED_KEYWORDS,
  });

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
