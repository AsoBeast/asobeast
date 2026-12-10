import type { ActionRankingDay } from '../action-context';

export const listedDays = (
  days: readonly ActionRankingDay[],
): ActionRankingDay[] => days.filter((day) => day.resultCount !== 0);
