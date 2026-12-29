import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp, ActionRankingDay } from '../action-context';

type RankingDays = ActionContextApp['rankingDaysByKeyword'];

function filledDays(
  days: readonly ActionRankingDay[],
  dates: readonly string[],
): ActionRankingDay[] {
  const checks = [...days].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const checked = new Set(checks.map(({ date }) => date));
  return [
    ...checks,
    ...dates
      .filter((date) => !checked.has(date))
      .flatMap((date) => {
        const last = checks.filter((check) => check.date < date).at(-1);
        const next = checks.find((check) => check.date > date);
        const source = next ?? last;
        return source === undefined ? [] : [{ ...source, date }];
      }),
  ];
}

export const filledRankings = (
  rankingDays: RankingDays,
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId'>[],
  dates: readonly string[],
): RankingDays =>
  new Map(
    keywords.map(({ keywordId }) => [
      keywordId,
      filledDays(rankingDays.get(keywordId) ?? [], dates),
    ]),
  );
