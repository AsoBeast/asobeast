import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { comparableVisibility } from './comparable-visibility';
import { listedDays } from './listed-days';

type RankingDays = ActionContextApp['rankingDaysByKeyword'];
type DayState = 'low' | 'between' | 'recovered' | null;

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

export const DROP_CONFIRMING_DAYS = 2;
export const DROP_CONFIRMING_WINDOW = 3;

type StateOf = (date: string) => DayState;

function lastRunStart(
  dates: readonly string[],
  stateOf: StateOf,
): string | null {
  let start: string | null = null;
  for (const date of [...dates].sort()) {
    const state = stateOf(date);
    if (state === 'recovered') start = null;
    else if (state === 'low' && start === null) start = date;
  }
  return start;
}

function lowOnNewestDays(dates: readonly string[], stateOf: StateOf): boolean {
  const newest = [...dates]
    .sort()
    .reverse()
    .map(stateOf)
    .filter((state) => state !== null)
    .slice(0, DROP_CONFIRMING_WINDOW);
  const recovered = newest.indexOf('recovered');
  const sinceRecovery = recovered < 0 ? newest : newest.slice(0, recovered);
  return (
    sinceRecovery[0] === 'low' &&
    sinceRecovery.filter((state) => state === 'low').length >=
      DROP_CONFIRMING_DAYS
  );
}

type LowNeeds = 'every keyword' | 'most keywords';

const mostOf = (count: number): number => Math.floor(count / 2) + 1;

function visibilityStates(
  {
    keywords,
    rankingDays,
    beforeDates,
    minDrop,
    recoveryTolerance,
  }: OnsetInput,
  lowNeeds: LowNeeds,
): StateOf {
  const active = keywords.filter((keyword) => keyword.active);
  const measured = active.filter((keyword) =>
    (rankingDays.get(keyword.keywordId) ?? []).some((day) =>
      beforeDates.includes(day.date),
    ),
  ).length;
  return (date) => {
    const comparison = comparableVisibility(active, rankingDays, beforeDates, [
      date,
    ]);
    if (comparison === null) return null;
    const complete = comparison.keywords >= measured;
    const low = comparison.before - comparison.after >= minDrop;
    if (!complete) {
      const enough =
        lowNeeds === 'most keywords' && comparison.keywords >= mostOf(measured);
      return low && enough ? 'low' : null;
    }
    if (comparison.after >= comparison.before - recoveryTolerance) {
      return 'recovered';
    }
    return low ? 'low' : 'between';
  };
}

export const dropOnset = (input: OnsetInput): string | null =>
  lastRunStart(input.laterDates, visibilityStates(input, 'every keyword'));

export const dropConfirmed = (input: OnsetInput): boolean =>
  lowOnNewestDays(input.laterDates, visibilityStates(input, 'most keywords'));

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

function keywordStates(
  {
    keywords,
    rankingDays,
    beforeDates,
    threshold,
    minKeywords,
  }: KeywordsOnsetInput,
  lowNeeds: 'minimum keywords' | 'most keywords',
): StateOf {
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
  const minChecked =
    lowNeeds === 'most keywords'
      ? Math.max(minKeywords, mostOf(judged.length))
      : minKeywords;
  return (date) => {
    const checked = judged.flatMap(({ before, days }) => {
      const day = days.get(date);
      return day === undefined ? [] : [{ before, position: day.position }];
    });
    if (checked.length < minChecked) return null;
    const below = checked.filter(
      ({ before, position }) =>
        position === null || position - before >= threshold,
    ).length;
    if (below >= minKeywords) return 'low';
    return checked.length < judged.length ? null : 'recovered';
  };
}

export const keywordsOnset = (input: KeywordsOnsetInput): string | null =>
  lastRunStart(input.laterDates, keywordStates(input, 'minimum keywords'));

export const keywordsFallConfirmed = (input: KeywordsOnsetInput): boolean =>
  lowOnNewestDays(input.laterDates, keywordStates(input, 'most keywords'));
