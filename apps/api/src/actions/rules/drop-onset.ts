import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { comparableVisibility } from './comparable-visibility';
import { listedDays } from './listed-days';

type RankingDays = ActionContextApp['rankingDaysByKeyword'];
type DayState = 'low' | 'recovered' | null;

export interface OnsetInput {
  keywords: readonly TrackedKeywordItem[];
  rankingDays: RankingDays;
  beforeDates: readonly string[];
  laterDates: readonly string[];
  minDrop: number;
  recoveryTolerance: number;
}

export interface KeywordsOnsetInput {
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId'>[];
  rankingDays: RankingDays;
  beforeDates: readonly string[];
  laterDates: readonly string[];
  threshold: number;
  minKeywords: number;
}

export const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) /
      86_400_000,
  );

function lastRunStart(
  dates: readonly string[],
  stateOf: (date: string) => DayState,
): string | null {
  let start: string | null = null;
  for (const date of [...dates].sort()) {
    const state = stateOf(date);
    if (state === 'recovered') start = null;
    else if (state === 'low' && start === null) start = date;
  }
  return start;
}

export function dropOnset({
  keywords,
  rankingDays,
  beforeDates,
  laterDates,
  minDrop,
  recoveryTolerance,
}: OnsetInput): string | null {
  const active = keywords.filter((keyword) => keyword.active);
  const measured = active.filter((keyword) =>
    (rankingDays.get(keyword.keywordId) ?? []).some((day) =>
      beforeDates.includes(day.date),
    ),
  ).length;
  return lastRunStart(laterDates, (date) => {
    const comparison = comparableVisibility(active, rankingDays, beforeDates, [
      date,
    ]);
    if (comparison === null || comparison.keywords < measured) return null;
    if (comparison.after >= comparison.before - recoveryTolerance) {
      return 'recovered';
    }
    return comparison.before - comparison.after >= minDrop ? 'low' : null;
  });
}

function positionBefore(
  rankingDays: RankingDays,
  keywordId: string,
  lastBeforeDate: string | undefined,
): number | null | undefined {
  if (lastBeforeDate === undefined) return undefined;
  return listedDays(rankingDays.get(keywordId) ?? [])
    .filter((day) => day.date <= lastBeforeDate)
    .sort((left, right) => left.date.localeCompare(right.date))
    .at(-1)?.position;
}

export function keywordsOnset({
  keywords,
  rankingDays,
  beforeDates,
  laterDates,
  threshold,
  minKeywords,
}: KeywordsOnsetInput): string | null {
  const lastBeforeDate = [...beforeDates].sort().at(-1);
  const judged = keywords.flatMap(({ keywordId }) => {
    const before = positionBefore(rankingDays, keywordId, lastBeforeDate);
    if (before === undefined || before === null) return [];
    const days = new Map(
      listedDays(rankingDays.get(keywordId) ?? []).map((day) => [
        day.date,
        day,
      ]),
    );
    return [{ before, days }];
  });
  return lastRunStart(laterDates, (date) => {
    const checked = judged.flatMap(({ before, days }) => {
      const day = days.get(date);
      return day === undefined ? [] : [{ before, position: day.position }];
    });
    if (checked.length < minKeywords) return null;
    const below = checked.filter(
      ({ before, position }) =>
        position === null || position - before >= threshold,
    ).length;
    if (below >= minKeywords) return 'low';
    return checked.length < judged.length ? null : 'recovered';
  });
}
