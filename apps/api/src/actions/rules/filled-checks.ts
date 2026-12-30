import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp, ActionRankingDay } from '../action-context';

type RankingDays = ActionContextApp['rankingDaysByKeyword'];

export type FilledFrom = 'next' | 'last';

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
        const source = from === 'next' ? (next ?? last) : (last ?? next);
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

export function lastKnownRankings(
  rankingDays: RankingDays,
  lastChecks: RankingDays,
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId'>[],
  dates: readonly string[],
): RankingDays {
  const unchecked = keywords.filter(
    ({ keywordId }) =>
      !(rankingDays.get(keywordId) ?? []).some((day) =>
        dates.includes(day.date),
      ),
  );
  return new Map([
    ...rankingDays,
    ...filledRankings(lastChecks, unchecked, dates, 'last'),
  ]);
}
