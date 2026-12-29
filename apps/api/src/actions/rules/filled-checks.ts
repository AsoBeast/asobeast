import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp, ActionRankingDay } from '../action-context';

type RankingDays = ActionContextApp['rankingDaysByKeyword'];

export type FilledFrom = 'next check' | 'last check';

function filledDays(
  days: readonly ActionRankingDay[],
  dates: readonly string[],
  from: FilledFrom,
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
        const source = from === 'next check' ? (next ?? last) : (last ?? next);
        return source === undefined ? [] : [{ ...source, date }];
      }),
  ];
}

export const filledRankings = (
  rankingDays: RankingDays,
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId'>[],
  dates: readonly string[],
  from: FilledFrom,
): RankingDays =>
  new Map(
    keywords.map(({ keywordId }) => [
      keywordId,
      filledDays(rankingDays.get(keywordId) ?? [], dates, from),
    ]),
  );
