import {
  ComparedKeyword,
  RankingsComparison,
  RankingsComparisonSide,
  visibility,
  VisibilityKeyword,
} from '@asobeast/shared';
import type { TrackedRow } from './analytics.support';
import { baselineCheck, currentCheck, keywordOn } from './baseline';
import {
  CheckedPosition,
  checkedPosition,
  CheckPair,
  checkPairs,
  RankingPick,
} from './check-pairs';
import { addDays, isSameDay, Ranking, toDateKey } from './days';
import { rankDistributionOf } from './rank-distribution';

const TOP_TEN = 10;

export interface ComparisonInput {
  fromRows: TrackedRow[];
  toRows: TrackedRow[];
  trackedSince: ReadonlyMap<string, Date>;
  fromDay: Date | null;
  toDay: Date | null;
  requested: { from: string; to: string };
}

export type RankingsPositions = Omit<
  RankingsComparison,
  'changes' | 'annotations' | 'checkDays'
>;

interface ComparedPair extends CheckPair {
  isNew: boolean;
}

type CheckRead = (rankings: Ranking[], day: Date) => Ranking | null;

interface SideRead {
  check: CheckRead;
  weighOn: (check: CheckedPosition, day: Date) => Date;
}

const BASELINE_READ: SideRead = {
  check: baselineCheck,
  weighOn: (check) => check.date,
};
const CURRENT_READ: SideRead = {
  check: currentCheck,
  weighOn: (_, day) => day,
};

const startOfDay = (key: string): Date => new Date(`${key}T00:00:00.000Z`);

const pickOn =
  (read: SideRead, day: Date | null) =>
  (rankings: Ranking[]): Ranking | null =>
    day ? read.check(rankings, day) : null;

const fromReadOf = (fromDay: Date | null, toDay: Date | null): SideRead =>
  fromDay && toDay && isSameDay(fromDay, toDay) ? CURRENT_READ : BASELINE_READ;

const averageOf = (positions: number[]): number | null =>
  positions.length === 0
    ? null
    : Math.round(
        (positions.reduce((sum, position) => sum + position, 0) /
          positions.length) *
          10,
      ) / 10;

const sideFigures = (
  requested: string,
  day: Date | null,
  checks: Array<CheckedPosition | null>,
  keywords: VisibilityKeyword[],
): RankingsComparisonSide => {
  const positions = checks.flatMap((check) => (check ? [check.position] : []));
  const ranked = positions.filter(
    (position): position is number => position !== null,
  );
  return {
    requested,
    day: day ? toDateKey(day) : null,
    distribution: rankDistributionOf(positions),
    ranked: ranked.length,
    visibility: day ? visibility(keywords) : 0,
    averagePosition: averageOf(ranked),
    keywords: checks.length,
    unchecked: checks.length - positions.length,
    nearbyChecks: checks.filter(
      (check) => check !== null && day !== null && !isSameDay(check.date, day),
    ).length,
  };
};

const comparedKeyword = ({
  row,
  from,
  to,
  isNew,
}: ComparedPair & { to: CheckedPosition }): ComparedKeyword => ({
  keywordId: row.keywordId,
  text: row.keyword.text,
  country: row.keyword.country,
  from: from?.position ?? null,
  fromDepth: from?.depth ?? null,
  fromResultCount: from?.resultCount ?? null,
  to: to.position,
  toDepth: to.depth,
  toResultCount: to.resultCount,
  isNew,
});

const isRankedAt = (
  position: number | null,
  limit = Number.POSITIVE_INFINITY,
): position is number => position !== null && position <= limit;

const byPosition =
  (side: 'from' | 'to') =>
  (a: ComparedKeyword, b: ComparedKeyword): number =>
    (a[side] ?? 0) - (b[side] ?? 0) ||
    a.text.localeCompare(b.text) ||
    a.country.localeCompare(b.country);

const listsOf = (compared: ComparedKeyword[]) => ({
  enteredTopTen: compared
    .filter(
      (keyword) =>
        isRankedAt(keyword.to, TOP_TEN) && !isRankedAt(keyword.from, TOP_TEN),
    )
    .sort(byPosition('to')),
  leftTopTen: compared
    .filter(
      (keyword) =>
        isRankedAt(keyword.from, TOP_TEN) && !isRankedAt(keyword.to, TOP_TEN),
    )
    .sort(byPosition('from')),
  newlyRanked: compared
    .filter((keyword) => isRankedAt(keyword.to) && !isRankedAt(keyword.from))
    .sort(byPosition('to')),
  noLongerRanked: compared
    .filter((keyword) => isRankedAt(keyword.from) && !isRankedAt(keyword.to))
    .sort(byPosition('from')),
});

const isListed = (
  pair: ComparedPair,
): pair is ComparedPair & {
  to: CheckedPosition;
} => pair.to !== null && (pair.from !== null || pair.isNew);

const checkedKeywords = (
  pairs: ComparedPair[],
  side: 'from' | 'to',
  read: SideRead,
  day: Date | null,
): VisibilityKeyword[] =>
  pairs.flatMap((pair) => {
    const check = pair[side];
    return check && day
      ? [keywordOn(pair.row, check, read.weighOn(check, day))]
      : [];
  });

const checkBefore = (
  pick: RankingPick,
  rankings: Ranking[],
  newAfter: Date,
): CheckedPosition | null => {
  const check = pick(rankings.filter((ranking) => ranking.date < newAfter));
  return check ? checkedPosition(check) : null;
};

const withFromChecks = (
  toRows: TrackedRow[],
  fromRows: TrackedRow[],
): TrackedRow[] => {
  const fromById = new Map(fromRows.map((row) => [row.keywordId, row]));
  return toRows.map((row) => ({
    ...row,
    keyword: {
      ...row.keyword,
      rankings: [
        ...row.keyword.rankings,
        ...(fromById.get(row.keywordId)?.keyword.rankings ?? []),
      ],
    },
  }));
};

export function compareRankings(input: ComparisonInput): RankingsPositions {
  const { trackedSince, fromDay, toDay, requested } = input;
  const fromRead = fromReadOf(fromDay, toDay);
  const rows = withFromChecks(input.toRows, input.fromRows);
  const newAfter = addDays(fromDay ?? startOfDay(requested.from), 1);
  const toNewAfter = addDays(toDay ?? startOfDay(requested.to), 1);
  const pickFrom = pickOn(fromRead, fromDay);
  const trackedAfter = (row: TrackedRow, after: Date): boolean => {
    const since = trackedSince.get(row.keywordId);
    return since !== undefined && since >= after;
  };

  const pairs: ComparedPair[] = checkPairs(
    rows,
    pickFrom,
    pickOn(CURRENT_READ, toDay),
  ).map((pair) => {
    if (!trackedAfter(pair.row, newAfter)) return { ...pair, isNew: false };
    const from = checkBefore(pickFrom, pair.row.keyword.rankings, newAfter);
    return { ...pair, from, isNew: from === null };
  });
  const fromSide = pairs.filter((pair) => !pair.isNew);
  const toSide = pairs.filter(
    (pair) => pair.to !== null || !trackedAfter(pair.row, toNewAfter),
  );

  return {
    from: sideFigures(
      requested.from,
      fromDay,
      fromSide.map((pair) => pair.from),
      checkedKeywords(fromSide, 'from', fromRead, fromDay),
    ),
    to: sideFigures(
      requested.to,
      toDay,
      toSide.map((pair) => pair.to),
      checkedKeywords(toSide, 'to', CURRENT_READ, toDay),
    ),
    newKeywords: toSide.filter((pair) => pair.isNew).length,
    ...listsOf(pairs.filter(isListed).map(comparedKeyword)),
  };
}
