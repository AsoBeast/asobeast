import type {
  ActionDroppedKeyword,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { confirmedDays } from './confirmed-checks';
import { listedDays } from './listed-days';

export type FallChecks = 'seen' | 'confirmed';

export interface DropSearch {
  checks: FallChecks;
  baseline?: FallChecks;
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId' | 'text'>[];
  rankingDays: ActionContextApp['rankingDaysByKeyword'];
  since: string;
  threshold: number;
  comparable?: (beforeDate: string) => boolean;
}

export type ReadChecks = Pick<DropSearch, 'checks' | 'baseline'>;

export function droppedSince({
  checks,
  baseline = checks,
  keywords,
  rankingDays,
  since,
  threshold,
  comparable = () => true,
}: DropSearch): ActionDroppedKeyword[] {
  return keywords.flatMap(({ keywordId, text }) => {
    const seen = listedDays(rankingDays.get(keywordId) ?? []).sort(
      (left, right) => left.date.localeCompare(right.date),
    );
    const readsConfirmed = checks === 'confirmed' || baseline === 'confirmed';
    const days = { seen, confirmed: readsConfirmed ? confirmedDays(seen) : [] };
    const before = days[baseline].filter((day) => day.date <= since).at(-1);
    const latest = days[checks].at(-1);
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
