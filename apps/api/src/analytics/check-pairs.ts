import { isRanked } from '@asobeast/shared';
import type { TrackedRow } from './analytics.support';
import type { Ranking } from './days';

export interface CheckedPosition {
  position: number | null;
  depth: number;
  resultCount: number | null;
  date: Date;
}

export interface CheckPair {
  row: TrackedRow;
  from: CheckedPosition | null;
  to: CheckedPosition | null;
}

export type RankingPick = (rankings: Ranking[]) => Ranking | null;

export const checkedPosition = (check: Ranking): CheckedPosition => ({
  position: isRanked(check.position) ? check.position : null,
  depth: check.depth,
  resultCount: check.resultCount ?? null,
  date: check.date,
});

const checkedBy = (
  pick: RankingPick,
  rankings: Ranking[],
): CheckedPosition | null => {
  const check = pick(rankings);
  return check ? checkedPosition(check) : null;
};

export const checkPairs = (
  rows: TrackedRow[],
  pickFrom: RankingPick,
  pickTo: RankingPick,
): CheckPair[] =>
  rows.map((row) => ({
    row,
    from: checkedBy(pickFrom, row.keyword.rankings),
    to: checkedBy(pickTo, row.keyword.rankings),
  }));
