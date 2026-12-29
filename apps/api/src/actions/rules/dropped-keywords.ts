import type {
  ActionDroppedKeyword,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { listedDays } from './listed-days';

export interface DropSearch {
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId' | 'text'>[];
  rankingDays: ActionContextApp['rankingDaysByKeyword'];
  since: string;
  threshold: number;
  comparable?: (beforeDate: string) => boolean;
}

export function droppedSince({
  keywords,
  rankingDays,
  since,
  threshold,
  comparable = () => true,
}: DropSearch): ActionDroppedKeyword[] {
  return keywords.flatMap(({ keywordId, text }) => {
    const days = listedDays(rankingDays.get(keywordId) ?? []).sort(
      (left, right) => left.date.localeCompare(right.date),
    );
    const before = days.filter((day) => day.date <= since).at(-1);
    const latest = days.at(-1);
    if (!before || !latest || latest.date <= before.date) return [];
    if (before.position === null || !comparable(before.date)) return [];
    const fall =
      latest.position === null
        ? Number.POSITIVE_INFINITY
        : latest.position - before.position;
    return fall < threshold
      ? []
      : [{ keywordId, text, from: before.position, to: latest.position }];
  });
}
