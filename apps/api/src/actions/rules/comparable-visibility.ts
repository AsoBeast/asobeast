import {
  positionWeight,
  TrackedKeywordItem,
  UNSCORED_TRAFFIC,
} from '@asobeast/shared';
import type {
  ActionRankingDay,
  ActionVisibilityPoint,
} from '../action-context';

export const COMPARABLE_MIN_KEYWORDS = 3;
export const STEADY_EDGE_DAYS = 3;

export interface VisibilityComparison {
  before: number;
  after: number;
  keywords: number;
}

type RankingDays = ReadonlyMap<string, readonly ActionRankingDay[]>;

export type PanelSubject = Pick<TrackedKeywordItem, 'keywordId' | 'traffic'>;

interface PanelKeyword {
  traffic: number | null;
  positions: ReadonlyMap<string, number | null>;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return (
    Math.round(
      (values.reduce((sum, value) => sum + value, 0) / values.length) * 10,
    ) / 10
  );
}

const checkedOn = (
  days: RankingDays,
  keywordId: string,
  dates: readonly string[],
): boolean =>
  (days.get(keywordId) ?? []).some((day) => dates.includes(day.date));

const edgesOf = (dates: readonly string[]): readonly (readonly string[])[] => [
  dates.slice(0, STEADY_EDGE_DAYS),
  dates.slice(-STEADY_EDGE_DAYS),
];

const trafficSum = (keywords: readonly { traffic: number | null }[]): number =>
  keywords.reduce(
    (sum, keyword) => sum + (keyword.traffic ?? UNSCORED_TRAFFIC),
    0,
  );

export function checkedThrough<Keyword extends PanelSubject>(
  keywords: readonly Keyword[],
  days: RankingDays,
  sides: readonly (readonly string[])[],
): Keyword[] {
  return keywords.filter((keyword) =>
    sides.every((dates) => checkedOn(days, keyword.keywordId, dates)),
  );
}

function panelOf(
  keywords: readonly PanelSubject[],
  days: RankingDays,
  sides: readonly (readonly string[])[],
): PanelKeyword[] {
  return checkedThrough(keywords, days, sides).map((keyword) => ({
    traffic: keyword.traffic,
    positions: new Map(
      (days.get(keyword.keywordId) ?? []).map((day) => [
        day.date,
        day.position,
      ]),
    ),
  }));
}

function lastOnOrBefore(
  sorted: readonly string[],
  date: string,
): string | undefined {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] <= date) low = middle + 1;
    else high = middle;
  }
  return sorted[low - 1];
}

function averageWeight(
  keyword: PanelKeyword,
  dates: readonly string[],
): number {
  const weights = dates
    .filter((date) => keyword.positions.has(date))
    .map((date) => positionWeight(keyword.positions.get(date) ?? null));
  return weights.reduce((sum, weight) => sum + weight, 0) / weights.length;
}

function sideVisibility(
  panel: readonly PanelKeyword[],
  dates: readonly string[],
): number {
  let weighted = 0;
  let total = 0;
  for (const keyword of panel) {
    const traffic = keyword.traffic ?? UNSCORED_TRAFFIC;
    weighted += traffic * averageWeight(keyword, dates);
    total += traffic;
  }
  return total === 0 ? 0 : Math.round((weighted / total) * 1000) / 10;
}

export function comparableVisibility(
  keywords: readonly TrackedKeywordItem[],
  days: RankingDays,
  before: readonly string[],
  after: readonly string[],
): VisibilityComparison | null {
  const panel = panelOf(keywords, days, [before, after]);
  if (panel.length < COMPARABLE_MIN_KEYWORDS) return null;
  return {
    before: sideVisibility(panel, before),
    after: sideVisibility(panel, after),
    keywords: panel.length,
  };
}

export interface SteadyVisibility {
  visibility: number;
  days: number;
}

export function steadyVisibility(
  keywords: readonly TrackedKeywordItem[],
  days: RankingDays,
  dates: readonly string[],
): SteadyVisibility | null {
  if (dates.length === 0) return null;
  const panel = panelOf(keywords, days, edgesOf(dates));
  if (panel.length < COMPARABLE_MIN_KEYWORDS) return null;
  return {
    visibility: sideVisibility(panel, dates),
    days: dates.filter((date) =>
      panel.some((keyword) => keyword.positions.has(date)),
    ).length,
  };
}

export function excludedTrafficShare(
  keywords: readonly TrackedKeywordItem[],
  days: RankingDays,
  dates: readonly string[],
): number {
  const edges = edgesOf(dates);
  const [head, tail] = edges;
  const kept = trafficSum(panelOf(keywords, days, edges));
  const lost = trafficSum(
    keywords.filter(
      (keyword) =>
        keyword.active &&
        checkedOn(days, keyword.keywordId, head) &&
        !checkedOn(days, keyword.keywordId, tail),
    ),
  );
  return kept + lost === 0 ? 0 : lost / (kept + lost);
}

export function panelVisibilityPoints(
  keywords: readonly PanelSubject[],
  days: RankingDays,
  dates: readonly string[],
): ActionVisibilityPoint[] {
  const panel = panelOf(keywords, days, edgesOf(dates)).map((keyword) => ({
    keyword,
    checkDates: [...keyword.positions.keys()].sort(),
  }));
  return dates.flatMap((date) => {
    const current = panel.flatMap(({ keyword, checkDates }) => {
      const lastCheck = lastOnOrBefore(checkDates, date);
      return lastCheck === undefined
        ? []
        : [
            {
              traffic: keyword.traffic,
              positions: new Map([
                [date, keyword.positions.get(lastCheck) ?? null],
              ]),
            },
          ];
    });
    return current.length === 0 || current.length < panel.length
      ? []
      : [{ date, visibility: sideVisibility(current, [date]) }];
  });
}
