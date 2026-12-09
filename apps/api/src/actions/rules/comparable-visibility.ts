import {
  positionWeight,
  TrackedKeywordItem,
  UNSCORED_TRAFFIC,
} from '@asobeast/shared';
import type { ActionRankingDay } from '../action-context';

export const COMPARABLE_MIN_KEYWORDS = 3;

export interface VisibilityComparison {
  before: number;
  after: number;
  keywords: number;
}

type RankingDays = ReadonlyMap<string, readonly ActionRankingDay[]>;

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

function panelOf(
  keywords: readonly TrackedKeywordItem[],
  days: RankingDays,
  sides: readonly (readonly string[])[],
): PanelKeyword[] {
  return keywords
    .map((keyword) => ({
      traffic: keyword.traffic,
      positions: new Map(
        (days.get(keyword.keywordId) ?? []).map((day) => [
          day.date,
          day.position,
        ]),
      ),
    }))
    .filter((keyword) =>
      sides.every((dates) => dates.some((date) => keyword.positions.has(date))),
    );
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
  const first = dates.at(0);
  const last = dates.at(-1);
  if (first === undefined || last === undefined) return null;
  const panel = panelOf(keywords, days, [[first], [last]]);
  if (panel.length < COMPARABLE_MIN_KEYWORDS) return null;
  return {
    visibility: sideVisibility(panel, dates),
    days: dates.filter((date) =>
      panel.some((keyword) => keyword.positions.has(date)),
    ).length,
  };
}
