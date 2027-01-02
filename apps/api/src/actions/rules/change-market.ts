import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import type { OnsetInput } from './drop-onset';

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
