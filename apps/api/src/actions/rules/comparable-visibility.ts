import { TrackedKeywordItem, visibility } from '@asobeast/shared';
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

function meanOver(
  panel: readonly PanelKeyword[],
  dates: readonly string[],
): number | null {
  return mean(
    dates.flatMap((date) => {
      const rows = panel
        .filter((keyword) => keyword.positions.has(date))
        .map((keyword) => ({
          traffic: keyword.traffic,
          position: keyword.positions.get(date) ?? null,
        }));
      return rows.length === 0 ? [] : [visibility(rows)];
    }),
  );
}

export function comparableVisibility(
  keywords: readonly TrackedKeywordItem[],
  days: RankingDays,
  before: readonly string[],
  after: readonly string[],
): VisibilityComparison | null {
  const panel = panelOf(keywords, days, [before, after]);
  if (panel.length < COMPARABLE_MIN_KEYWORDS) return null;
  const visibilityBefore = meanOver(panel, before);
  const visibilityAfter = meanOver(panel, after);
  if (visibilityBefore === null || visibilityAfter === null) return null;
  return {
    before: visibilityBefore,
    after: visibilityAfter,
    keywords: panel.length,
  };
}

export function steadyVisibility(
  keywords: readonly TrackedKeywordItem[],
  days: RankingDays,
  dates: readonly string[],
): number | null {
  const first = dates.at(0);
  const last = dates.at(-1);
  if (first === undefined || last === undefined) return null;
  const panel = panelOf(keywords, days, [[first], [last]]);
  if (panel.length < COMPARABLE_MIN_KEYWORDS) return null;
  return meanOver(panel, dates);
}
