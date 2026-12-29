import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp, ActionRankingDay } from '../action-context';
import { daysBetween } from './window';

export const DROP_CONFIRMING_DAYS = 2;
export const DROP_CONFIRMING_WINDOW = 3;

type RankingDays = ActionContextApp['rankingDaysByKeyword'];

const depthOf = ({ position }: ActionRankingDay): number =>
  position ?? Number.POSITIVE_INFINITY;

const deeperOf = (
  left: ActionRankingDay,
  right: ActionRankingDay,
): ActionRankingDay => (depthOf(right) > depthOf(left) ? right : left);

const isRecent = (other: ActionRankingDay, check: ActionRankingDay): boolean =>
  Math.abs(daysBetween(other.date, check.date)) <= DROP_CONFIRMING_WINDOW;

export function confirmedDays(
  days: readonly ActionRankingDay[],
): ActionRankingDay[] {
  const checks = [...days].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const reach = DROP_CONFIRMING_WINDOW - 1;
  return checks.flatMap((check, index) => {
    const near = [
      ...checks.slice(Math.max(0, index - reach), index),
      ...checks.slice(index + 1, index + 1 + reach),
    ];
    if (near.length === 0) return [check];
    const second = near.reduce(deeperOf);
    if (depthOf(second) >= depthOf(check)) return [check];
    return near.some((other) => isRecent(other, check))
      ? [{ ...check, position: second.position }]
      : [];
  });
}

export const confirmedRankings = (
  rankingDays: RankingDays,
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId'>[],
): RankingDays =>
  new Map(
    keywords.map(({ keywordId }) => [
      keywordId,
      confirmedDays(rankingDays.get(keywordId) ?? []),
    ]),
  );
