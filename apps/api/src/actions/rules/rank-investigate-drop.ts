import {
  ActionDroppedKeyword,
  RankInvestigateDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type {
  ActionContext,
  ActionContextApp,
  ActionVisibilityPoint,
} from '../action-context';
import { NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import {
  checkedThrough,
  comparableVisibility,
  mean,
  VisibilityComparison,
} from './comparable-visibility';
import { confirmedRankings } from './confirmed-checks';
import { isVolatile, VOLATILITY_DAMPED_CONFIDENCE } from './serp-volatility';
import { searchChangedSince } from '../search-change-window';
import {
  dropConfirmed,
  dropOnset,
  keywordsFallConfirmed,
  keywordsOnset,
} from './drop-onset';
import { droppedSince, FallChecks } from './dropped-keywords';
import { lastKnownRankings } from './filled-checks';
import {
  ChangeDay,
  indexedChangeDays,
  indexedChangesOf,
  latestChangeBy,
  REGRESSION_INDEXED_FIELDS,
} from './indexed-changes';
import { dateBefore, daysBetween, windowStart } from './window';

export const REGRESSION_WINDOW_DAYS = 27;
export { REGRESSION_INDEXED_FIELDS };
export const REGRESSION_MIN_VISIBILITY_DROP = 5;
export const REGRESSION_MIN_DROPPED_KEYWORDS = 3;
export const REGRESSION_RECOVERY_TOLERANCE = 2;
export const REGRESSION_MIN_OBSERVED_DAYS = 5;
export const REGRESSION_MEAN_DAYS = 3;
export const REGRESSION_TOTAL_SEVERITY_DROP = 20;
export const REGRESSION_ONSET_MAX_DAYS = 7;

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

const droppedKeywords = (
  { app, country, rankDropThreshold, searchChanges, now }: ChangeMarket,
  changedAt: string,
  checks: FallChecks,
): ActionDroppedKeyword[] =>
  droppedSince({
    checks,
    keywords: activeKeywords(app, country),
    rankingDays: app.rankingDaysByKeyword,
    since: dateBefore(changedAt, 1),
    threshold: rankDropThreshold,
    comparable: (beforeDate) =>
      !searchChangedSince(searchChanges, beforeDate, now),
  });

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

interface Reading {
  comparison: VisibilityComparison | null;
  dropped: ActionDroppedKeyword[];
}

const visibilityFell = ({ comparison }: Reading): boolean => {
  const delta = deltaOf(comparison);
  return delta !== null && delta >= REGRESSION_MIN_VISIBILITY_DROP;
};

const keywordsFell = ({ dropped }: Reading): boolean =>
  dropped.length >= REGRESSION_MIN_DROPPED_KEYWORDS;

const recovered = ({ comparison }: Reading): boolean =>
  comparison !== null &&
  comparison.after >= comparison.before - REGRESSION_RECOVERY_TOLERANCE;

const fell = (reading: Reading): boolean =>
  (visibilityFell(reading) || keywordsFell(reading)) && !recovered(reading);

function dropEvidence(
  { app, country }: ChangeMarket,
  change: ChangeDay,
  { comparison, dropped }: Reading,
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

interface ComparedDays {
  beforeDates: string[];
  recentDates: string[];
}

interface Comparison extends ComparedDays {
  change: ChangeDay;
  changeDays: readonly ChangeDay[];
  laterDates: string[];
  observedDays: number;
  seen: Reading;
}

function readingOf(
  market: ChangeMarket,
  change: ChangeDay,
  days: ComparedDays | null,
  checks: FallChecks,
): Reading {
  const { app, country } = market;
  const keywords = activeKeywords(app, country);
  const rankings = app.rankingDaysByKeyword;
  return {
    comparison:
      days === null
        ? null
        : comparableVisibility(
            keywords,
            checks === 'confirmed'
              ? confirmedRankings(rankings, keywords)
              : rankings,
            days.beforeDates,
            days.recentDates,
          ),
    dropped: droppedKeywords(market, change.date, checks),
  };
}

function atLastChecks(
  market: ChangeMarket,
  recentDates: readonly string[],
): ChangeMarket | null {
  const { app, country } = market;
  const keywords = activeKeywords(app, country);
  const seen = app.rankingDaysByKeyword;
  const everyChecked =
    checkedThrough(keywords, seen, [recentDates]).length === keywords.length;
  if (everyChecked) return null;
  const rankingDaysByKeyword = lastKnownRankings(
    seen,
    confirmedRankings(seen, keywords),
    keywords,
    recentDates,
  );
  return { ...market, app: { ...app, rankingDaysByKeyword } };
}

interface FallReading {
  onset: string | null;
  confirmed: boolean;
}

function firstDayOf(readings: readonly FallReading[]): string | null {
  const daysOf = (chosen: readonly FallReading[]): string[] =>
    chosen.flatMap(({ onset }) => (onset === null ? [] : [onset])).sort();
  const [confirmedDay] = daysOf(readings.filter(({ confirmed }) => confirmed));
  return confirmedDay ?? daysOf(readings)[0] ?? null;
}

function fallReading(
  { app, country, rankDropThreshold }: ChangeMarket,
  { beforeDates, laterDates, seen }: Comparison,
): FallReading {
  const shared = {
    rankingDays: app.rankingDaysByKeyword,
    beforeDates,
    laterDates,
    threshold: rankDropThreshold,
    minKeywords: REGRESSION_MIN_DROPPED_KEYWORDS,
  };
  const readings: FallReading[] = [];
  if (visibilityFell(seen)) {
    const input = {
      ...shared,
      keywords: activeKeywords(app, country),
      minDrop: REGRESSION_MIN_VISIBILITY_DROP,
      recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
    };
    readings.push({
      onset: dropOnset(input)?.day ?? null,
      confirmed: dropConfirmed(input),
    });
  }
  if (keywordsFell(seen)) {
    const input = { ...shared, keywords: seen.dropped };
    readings.push({
      onset: keywordsOnset(input),
      confirmed: keywordsFallConfirmed({
        ...input,
        market: activeKeywords(app, country),
      }),
    });
  }
  return {
    onset: firstDayOf(readings),
    confirmed: readings.some(({ confirmed }) => confirmed),
  };
}

const followsWithin = (changeDate: string, onset: string): boolean =>
  onset >= changeDate &&
  daysBetween(changeDate, onset) <= REGRESSION_ONSET_MAX_DAYS;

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
  const { searchChanges, now } = market;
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

  const recentDates = points
    .slice(-REGRESSION_MEAN_DAYS)
    .map((point) => point.date);
  const unread = thin || crossed;
  const days = { beforeDates, recentDates };
  const seen = readingOf(market, change, unread ? null : days, 'seen');
  if (unread || (seen.comparison === null && !keywordsFell(seen))) {
    return {
      detection: waiting(subjectOf(market, change, seen)),
      attributed: false,
    };
  }
  const judge = (reading: Reading) =>
    fell(reading)
      ? attributed(market, {
          ...days,
          change,
          changeDays,
          laterDates: after.map((point) => point.date),
          observedDays: Math.min(before.length, after.length),
          seen: reading,
        })
      : null;
  if (fell(seen)) return judge(seen);
  const filled = atLastChecks(market, recentDates);
  if (filled === null) return null;
  const lastKnown = judge(readingOf(filled, change, days, 'seen'));
  return lastKnown && { ...lastKnown, detection: waiting(lastKnown.detection) };
}

const subjectOf = (
  market: ChangeMarket,
  change: ChangeDay,
  reading: Reading,
): ChangeSubject => ({
  rule: 'rank.investigate_drop',
  appId: market.app.id,
  store: market.app.store,
  country: market.country,
  keywordId: null,
  discriminator: change.date,
  evidence: dropEvidence(market, change, reading),
});

function attributed(
  market: ChangeMarket,
  comparison: Comparison,
): JudgedChange | null {
  const { change, changeDays, observedDays, seen } = comparison;
  const { onset, confirmed } = fallReading(market, comparison);
  if (
    onset === null ||
    !followsWithin(change.date, onset) ||
    latestChangeBy(changeDays, onset) !== change.date
  ) {
    return null;
  }
  const reading = confirmed
    ? readingOf(market, change, comparison, 'confirmed')
    : seen;
  const subject = subjectOf(market, change, reading);
  return {
    detection:
      confirmed && fell(reading)
        ? liveDetection(subject, observedDays)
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
