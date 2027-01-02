import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { comparableVisibility } from './comparable-visibility';
import { confirmedRankings } from './confirmed-checks';
import { dropOnset, OnsetInput } from './drop-onset';
import { datesOf, daysBetween } from './window';

export const REGRESSION_MIN_VISIBILITY_DROP = 5;
export const REGRESSION_MIN_DROPPED_KEYWORDS = 3;
export const REGRESSION_RECOVERY_TOLERANCE = 2;
export const REGRESSION_MEAN_DAYS = 3;
export const REGRESSION_ONSET_MAX_DAYS = 7;
export const EARLIER_FALL_BASELINE_MAX_DAYS = 14;

export interface ChangeMarket {
  app: ActionContextApp;
  country: string;
  rankDropThreshold: number;
  searchChanges: readonly Date[];
  now: Date;
}

export const activeKeywords = (
  app: ActionContextApp,
  country: string,
): TrackedKeywordItem[] =>
  (app.keywordsByCountry.get(country) ?? []).filter(
    (keyword) => keyword.active,
  );

export const onsetInput = (
  { app, country, rankDropThreshold }: ChangeMarket,
  beforeDates: readonly string[],
  laterDates: readonly string[],
): OnsetInput => ({
  keywords: activeKeywords(app, country),
  rankingDays: app.rankingDaysByKeyword,
  beforeDates,
  laterDates,
  threshold: rankDropThreshold,
  minKeywords: REGRESSION_MIN_DROPPED_KEYWORDS,
  minDrop: REGRESSION_MIN_VISIBILITY_DROP,
  recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
});

export const followsWithin = (changeDate: string, onset: string): boolean =>
  onset >= changeDate &&
  daysBetween(changeDate, onset) <= REGRESSION_ONSET_MAX_DAYS;

const checkedDates = ({ app, country }: ChangeMarket): string[] =>
  datesOf(app.visibilityByCountry.get(country) ?? []).sort();

function confirmedFall(
  { app, country }: ChangeMarket,
  beforeDates: readonly string[],
  recentDates: readonly string[],
): boolean {
  const keywords = activeKeywords(app, country);
  const comparison = comparableVisibility(
    keywords,
    confirmedRankings(app.rankingDaysByKeyword, keywords),
    beforeDates,
    recentDates,
  );
  return (
    comparison !== null &&
    comparison.before - comparison.after >= REGRESSION_MIN_VISIBILITY_DROP
  );
}

function fellAgain(
  market: ChangeMarket,
  sinceFall: readonly string[],
  changedOn: string,
  laterDates: readonly string[],
): boolean {
  const again = dropOnset(onsetInput(market, sinceFall, laterDates));
  return (
    again !== null &&
    followsWithin(changedOn, again.day) &&
    confirmedFall(market, sinceFall, laterDates.slice(-REGRESSION_MEAN_DAYS))
  );
}

export function fallStartBefore(
  market: ChangeMarket,
  changedOn: string,
): string | null {
  const dates = checkedDates(market);
  const before = dates.filter((date) => date < changedOn);
  const later = dates.slice(before.length);
  const compared = before.slice(-REGRESSION_MEAN_DAYS);
  const baseline = before
    .slice(-2 * REGRESSION_MEAN_DAYS, -REGRESSION_MEAN_DAYS)
    .filter(
      (date) => daysBetween(date, changedOn) <= EARLIER_FALL_BASELINE_MAX_DAYS,
    );
  if (baseline.length < REGRESSION_MEAN_DAYS) return null;
  const onset = dropOnset(
    onsetInput(market, baseline, [...compared, ...later]),
  );
  if (onset === null || onset.day >= changedOn) return null;
  const sinceFall = compared.filter((date) => date >= onset.day);
  return fellAgain(market, sinceFall, changedOn, later) ? null : onset.day;
}

export const wasCheckedBetween =
  ({ app }: ChangeMarket, fallStart: string, changedOn: string) =>
  ({ keywordId }: Pick<TrackedKeywordItem, 'keywordId'>): boolean =>
    (app.rankingDaysByKeyword.get(keywordId) ?? []).some(
      ({ date }) => date >= fallStart && date < changedOn,
    );
