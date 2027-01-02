import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { comparableVisibility } from './comparable-visibility';
import { confirmedRankings } from './confirmed-checks';
import { dropOnset, OnsetInput } from './drop-onset';
import { datesOf } from './window';

export const REGRESSION_MIN_VISIBILITY_DROP = 5;
export const REGRESSION_MIN_DROPPED_KEYWORDS = 3;
export const REGRESSION_RECOVERY_TOLERANCE = 2;
export const REGRESSION_MEAN_DAYS = 3;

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

const checkedDates = ({ app, country }: ChangeMarket): string[] =>
  datesOf(app.visibilityByCountry.get(country) ?? []).sort();

function fellAgain(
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

export function fallStartBefore(
  market: ChangeMarket,
  changedOn: string,
): string | null {
  const dates = checkedDates(market);
  const before = dates.filter((date) => date < changedOn);
  const compared = before.slice(-REGRESSION_MEAN_DAYS);
  const onset = dropOnset(
    onsetInput(
      market,
      before.slice(-2 * REGRESSION_MEAN_DAYS, -REGRESSION_MEAN_DAYS),
      [...compared, ...dates.slice(before.length)],
    ),
  );
  if (onset === null || onset.day >= changedOn) return null;
  const sinceFall = compared.filter((date) => date >= onset.day);
  return fellAgain(market, sinceFall, dates.slice(-REGRESSION_MEAN_DAYS))
    ? null
    : onset.day;
}

export const wasCheckedBetween =
  ({ app }: ChangeMarket, fallStart: string, changedOn: string) =>
  ({ keywordId }: Pick<TrackedKeywordItem, 'keywordId'>): boolean =>
    (app.rankingDaysByKeyword.get(keywordId) ?? []).some(
      ({ date }) => date >= fallStart && date < changedOn,
    );
