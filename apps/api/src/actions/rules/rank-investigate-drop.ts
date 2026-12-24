import {
  ActionDroppedKeyword,
  ChangeField,
  RankInvestigateDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type {
  ActionChangeEvent,
  ActionContext,
  ActionContextApp,
  ActionVisibilityPoint,
} from '../action-context';
import { NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import {
  comparableVisibility,
  mean,
  VisibilityComparison,
} from './comparable-visibility';
import { isVolatile, VOLATILITY_DAMPED_CONFIDENCE } from './serp-volatility';
import { searchChangedSince } from '../search-change-window';
import {
  daysBetween,
  dropConfirmed,
  dropOnset,
  keywordsFallConfirmed,
  keywordsOnset,
} from './drop-onset';
import { listedDays } from './listed-days';
import { indexedChangesOf, REGRESSION_INDEXED_FIELDS } from './indexed-changes';
import { windowStart } from './window';

export const REGRESSION_WINDOW_DAYS = 27;
export { REGRESSION_INDEXED_FIELDS };
export const REGRESSION_MIN_VISIBILITY_DROP = 5;
export const REGRESSION_MIN_DROPPED_KEYWORDS = 3;
export const REGRESSION_RECOVERY_TOLERANCE = 2;
export const REGRESSION_MIN_OBSERVED_DAYS = 5;
export const REGRESSION_MEAN_DAYS = 3;
export const REGRESSION_TOTAL_SEVERITY_DROP = 20;
export const REGRESSION_ONSET_MAX_DAYS = 7;

interface ChangeDay {
  date: string;
  fields: ChangeField[];
}

function indexedChangeDays(
  events: ActionChangeEvent[],
  start: string,
): ChangeDay[] {
  const byDay = new Map<string, Set<ChangeField>>();
  for (const event of events) {
    const date = event.capturedAt.toISOString().slice(0, 10);
    if (date < start) continue;
    const fields = byDay.get(date) ?? new Set<ChangeField>();
    fields.add(event.field);
    byDay.set(date, fields);
  }
  return [...byDay.entries()]
    .map(([date, fields]) => ({ date, fields: [...fields].sort() }))
    .sort((left, right) => right.date.localeCompare(left.date));
}

export interface ChangeMarket {
  app: ActionContextApp;
  country: string;
  rankDropThreshold: number;
  searchChanges: readonly Date[];
  now: Date;
}

const activeKeywords = (
  app: ActionContextApp,
  country: string,
): TrackedKeywordItem[] =>
  (app.keywordsByCountry.get(country) ?? []).filter(
    (keyword) => keyword.active,
  );

function droppedKeywords(
  { app, country, rankDropThreshold, searchChanges, now }: ChangeMarket,
  changedAt: string,
): ActionDroppedKeyword[] {
  const dropped: ActionDroppedKeyword[] = [];
  for (const keyword of app.trackedKeywords) {
    if (keyword.country !== country || !keyword.active) continue;
    const days = listedDays(
      app.rankingDaysByKeyword.get(keyword.keywordId) ?? [],
    ).sort((left, right) => left.date.localeCompare(right.date));
    const before = days.filter((day) => day.date < changedAt).at(-1);
    const after = days.at(-1);
    if (!before || !after || before === after) continue;
    if (before.position === null) continue;
    if (searchChangedSince(searchChanges, before.date, now)) continue;
    const to = after.position;
    const fall = to === null ? Number.POSITIVE_INFINITY : to - before.position;
    if (fall < rankDropThreshold) continue;
    dropped.push({
      keywordId: keyword.keywordId,
      text: keyword.text,
      from: before.position,
      to,
    });
  }
  return dropped;
}

export function meanVolatility(
  app: ActionContextApp,
  country: string,
): number | null {
  const values = app.trackedKeywords
    .filter((keyword) => keyword.country === country)
    .map((keyword) => app.volatilityByKeyword.get(keyword.keywordId) ?? null)
    .filter((value): value is number => value !== null);
  return mean(values);
}

type ChangeSubject = Pick<
  DetectedAction,
  'rule' | 'appId' | 'store' | 'country' | 'keywordId' | 'discriminator'
> & { evidence: RankInvestigateDropEvidence };

function deltaOf(comparison: VisibilityComparison | null): number | null {
  return comparison === null
    ? null
    : Math.round((comparison.before - comparison.after) * 10) / 10;
}

function dropEvidence(
  { app, country }: ChangeMarket,
  change: ChangeDay,
  comparison: VisibilityComparison | null,
  dropped: ActionDroppedKeyword[],
): RankInvestigateDropEvidence {
  return {
    rule: 'rank.investigate_drop',
    changedAt: change.date,
    fields: change.fields,
    visibilityBefore: comparison?.before ?? null,
    visibilityAfter: comparison?.after ?? null,
    visibilityDelta: deltaOf(comparison),
    windowDays: REGRESSION_WINDOW_DAYS,
    trackedKeywords: app.trackedKeywords.filter(
      (keyword) => keyword.country === country && keyword.active,
    ).length,
    droppedKeywords: dropped,
    meanVolatility: meanVolatility(app, country),
  };
}

function liveDetection(
  subject: ChangeSubject,
  observedDays: number,
): DetectedAction {
  const { evidence } = subject;
  const volatility = evidence.meanVolatility;
  const damped = isVolatile(volatility);
  const baseConfidence =
    Math.min(1, observedDays / (2 * REGRESSION_MEAN_DAYS)) *
    (1 - (volatility ?? 0) / 100);
  return {
    ...subject,
    terms: {
      reach:
        evidence.droppedKeywords.length / Math.max(evidence.trackedKeywords, 1),
      severity:
        (evidence.visibilityDelta ?? 0) / REGRESSION_TOTAL_SEVERITY_DROP,
      confidence: damped
        ? Math.min(VOLATILITY_DAMPED_CONFIDENCE, baseConfidence)
        : baseConfidence,
    },
    ...(damped ? { dampenedBy: 'serp.hold_volatile' as const } : {}),
  };
}

interface Comparison {
  beforeDates: string[];
  laterDates: string[];
  visibilityFell: boolean;
  dropped: ActionDroppedKeyword[];
  changeDays: readonly ChangeDay[];
  observedDays: number;
}

interface FallReading {
  onset: string | null;
  confirmed: boolean;
}

function fallReading(
  { app, country, rankDropThreshold }: ChangeMarket,
  { beforeDates, laterDates, visibilityFell, dropped }: Comparison,
): FallReading {
  const shared = {
    rankingDays: app.rankingDaysByKeyword,
    beforeDates,
    laterDates,
  };
  const readings: FallReading[] = [];
  if (visibilityFell) {
    const input = {
      ...shared,
      keywords: activeKeywords(app, country),
      minDrop: REGRESSION_MIN_VISIBILITY_DROP,
      recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
    };
    readings.push({ onset: dropOnset(input), confirmed: dropConfirmed(input) });
  }
  if (dropped.length >= REGRESSION_MIN_DROPPED_KEYWORDS) {
    const input = {
      ...shared,
      keywords: dropped,
      threshold: rankDropThreshold,
      minKeywords: REGRESSION_MIN_DROPPED_KEYWORDS,
    };
    readings.push({
      onset: keywordsOnset(input),
      confirmed: keywordsFallConfirmed(input),
    });
  }
  const onsets = readings.flatMap(({ onset }) =>
    onset === null ? [] : [onset],
  );
  return {
    onset: onsets.sort()[0] ?? null,
    confirmed: readings.some(({ confirmed }) => confirmed),
  };
}

const followsWithin = (changeDate: string, onset: string): boolean =>
  onset >= changeDate &&
  daysBetween(changeDate, onset) <= REGRESSION_ONSET_MAX_DAYS;

const latestChangeBy = (
  changeDays: readonly ChangeDay[],
  onset: string,
): string | undefined => changeDays.find((day) => day.date <= onset)?.date;

interface JudgedChange {
  detection: DetectedAction;
  attributed: boolean;
}

const waiting = (subject: Omit<DetectedAction, 'terms'>): DetectedAction => ({
  ...subject,
  terms: NO_TERMS,
  withheld: true,
});

function detectForChange(
  market: ChangeMarket,
  points: readonly ActionVisibilityPoint[],
  change: ChangeDay,
  changeDays: readonly ChangeDay[],
): JudgedChange | null {
  const { app, country, searchChanges, now } = market;
  const before = points.filter((point) => point.date < change.date);
  const after = points.filter((point) => point.date >= change.date);
  const thin =
    before.length < REGRESSION_MIN_OBSERVED_DAYS ||
    after.length < REGRESSION_MIN_OBSERVED_DAYS;
  const beforeDates = before
    .slice(-REGRESSION_MEAN_DAYS)
    .map((point) => point.date);
  const crossed =
    !thin && searchChangedSince(searchChanges, beforeDates[0], now);

  const comparison =
    thin || crossed
      ? null
      : comparableVisibility(
          activeKeywords(app, country),
          app.rankingDaysByKeyword,
          beforeDates,
          points.slice(-REGRESSION_MEAN_DAYS).map((point) => point.date),
        );
  const dropped = droppedKeywords(market, change.date);
  const delta = deltaOf(comparison);
  const visibilityFell =
    delta !== null && delta >= REGRESSION_MIN_VISIBILITY_DROP;
  const keywordsFell = dropped.length >= REGRESSION_MIN_DROPPED_KEYWORDS;
  const held = thin || crossed || (comparison === null && !keywordsFell);
  if (!held && !visibilityFell && !keywordsFell) return null;
  if (
    comparison !== null &&
    comparison.after >= comparison.before - REGRESSION_RECOVERY_TOLERANCE
  ) {
    return null;
  }

  const subject: ChangeSubject = {
    rule: 'rank.investigate_drop',
    appId: app.id,
    store: app.store,
    country,
    keywordId: null,
    discriminator: change.date,
    evidence: dropEvidence(market, change, comparison, dropped),
  };
  if (held) return { detection: waiting(subject), attributed: false };
  return attributed(market, subject, {
    beforeDates,
    laterDates: after.map((point) => point.date),
    visibilityFell,
    dropped,
    changeDays,
    observedDays: Math.min(before.length, after.length),
  });
}

function attributed(
  market: ChangeMarket,
  subject: ChangeSubject,
  comparison: Comparison,
): JudgedChange | null {
  const { onset, confirmed } = fallReading(market, comparison);
  const { changedAt } = subject.evidence;
  if (
    onset === null ||
    !followsWithin(changedAt, onset) ||
    latestChangeBy(comparison.changeDays, onset) !== changedAt
  ) {
    return null;
  }
  return {
    detection: confirmed
      ? liveDetection(subject, comparison.observedDays)
      : waiting(subject),
    attributed: true,
  };
}

function judgeCountry(market: ChangeMarket): JudgedChange[] {
  const { app, country, now } = market;
  const changeDays = indexedChangeDays(
    indexedChangesOf(app, country),
    windowStart(now, REGRESSION_WINDOW_DAYS),
  );
  if (changeDays.length === 0) return [];
  const points = (app.visibilityByCountry.get(country) ?? [])
    .slice()
    .sort((left, right) => left.date.localeCompare(right.date));
  let blamed: JudgedChange | null = null;
  return changeDays.flatMap((change) => {
    const judged = detectForChange(market, points, change, changeDays);
    if (judged === null) return [];
    if (!judged.attributed) return [judged];
    if (blamed === null) {
      blamed = judged;
      return [judged];
    }
    return blamed.detection.withheld
      ? [{ ...judged, detection: waiting(judged.detection) }]
      : [];
  });
}

const detectInCountry = (market: ChangeMarket): DetectedAction[] =>
  judgeCountry(market).map(({ detection }) => detection);

export function blamedChangeDay(market: ChangeMarket): string | null {
  const blamed = judgeCountry(market).find(({ attributed }) => attributed);
  return blamed === undefined
    ? null
    : (blamed.detection.evidence as RankInvestigateDropEvidence).changedAt;
}

export function detectRankInvestigateDrop(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return context.apps.flatMap((app) =>
    [...app.visibilityByCountry.keys()].sort().flatMap((country) =>
      detectInCountry({
        app,
        country,
        rankDropThreshold: context.rankDropThreshold,
        searchChanges: context.searchRevisionChanges.get(app.store) ?? [],
        now,
      }),
    ),
  );
}

export const rankInvestigateDropDetector: ActionDetector = {
  rule: 'rank.investigate_drop',
  detect: detectRankInvestigateDrop,
};
