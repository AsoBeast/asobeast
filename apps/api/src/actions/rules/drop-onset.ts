import type { TrackedKeywordItem } from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { checkedThrough, comparableVisibility } from './comparable-visibility';
import { canConfirm, DROP_CONFIRMING_WINDOW } from './confirmed-checks';
import { FilledFrom, filledRankings } from './filled-checks';
import { listedDays } from './listed-days';

type RankingDays = ActionContextApp['rankingDaysByKeyword'];
type DayState = 'low' | 'between' | 'recovered' | 'unclear' | null;

export interface KeywordsOnsetInput {
  keywords: readonly Pick<TrackedKeywordItem, 'keywordId'>[];
  rankingDays: RankingDays;
  beforeDates: readonly string[];
  laterDates: readonly string[];
  threshold: number;
  minKeywords: number;
}

export interface OnsetInput extends KeywordsOnsetInput {
  keywords: readonly TrackedKeywordItem[];
  minDrop: number;
  recoveryTolerance: number;
}

type StateOf = (date: string) => DayState;
type RunState = DayState | 'seems-recovered';
type RunStateOf = (date: string) => RunState;
type ShowsFall = (date: string) => boolean;
type SameFall = (date: string, other: string) => boolean;

function lastRun(dates: readonly string[], stateOf: RunStateOf): string[] {
  let run: string[] = [];
  let previous: RunState = null;
  for (const date of [...dates].sort()) {
    const state = stateOf(date);
    if (state === null || state === 'unclear') continue;
    const confirmed = state === 'seems-recovered' && previous === state;
    if (state === 'recovered' || confirmed) run = [];
    else if (state === 'low') run.push(date);
    previous = state;
  }
  return run;
}

interface JudgedDay {
  date: string;
  state: NonNullable<DayState>;
}

function newestJudged(dates: readonly string[], stateOf: StateOf): JudgedDay[] {
  const window: JudgedDay[] = [];
  for (const date of [...dates].sort().reverse()) {
    const [newest] = window;
    if (window.length === DROP_CONFIRMING_WINDOW) break;
    if (newest && !canConfirm(date, newest.date)) break;
    const state = stateOf(date);
    if (state === null || (!newest && state === 'unclear')) continue;
    window.push({ date, state });
  }
  return window;
}

function lowOnNewestDays(
  dates: readonly string[],
  stateOf: StateOf,
  sameFall: SameFall,
): boolean {
  const newest = newestJudged(dates, stateOf);
  const recovered = newest.findIndex(({ state }) => state === 'recovered');
  const sinceRecovery = recovered < 0 ? newest : newest.slice(0, recovered);
  const low = sinceRecovery.filter(({ state }) => state === 'low');
  return (
    sinceRecovery[0]?.state === 'low' &&
    low.some(({ date }, index) =>
      low.slice(index + 1).some((other) => sameFall(date, other.date)),
    )
  );
}

const mostOf = (count: number): number => Math.floor(count / 2) + 1;

function stillFollowed(input: OnsetInput): OnsetInput {
  const { keywords, rankingDays, beforeDates, laterDates } = input;
  const newest = [...laterDates].sort().slice(-DROP_CONFIRMING_WINDOW);
  const measured = checkedThrough(
    keywords.filter((keyword) => keyword.active),
    rankingDays,
    [beforeDates],
  );
  const followed = checkedThrough(measured, rankingDays, [newest]);
  return followed.length < mostOf(measured.length)
    ? { ...input, keywords: followed }
    : input;
}

function visibilityStates({
  keywords,
  rankingDays,
  beforeDates,
  minDrop,
  recoveryTolerance,
}: OnsetInput): StateOf {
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
    if (comparison.keywords < mostOf(measured)) return null;
    if (!complete) return low ? 'low' : 'unclear';
    if (comparison.after >= comparison.before - recoveryTolerance) {
      return 'recovered';
    }
    return low ? 'low' : 'between';
  };
}

export interface Onset {
  mayStart: string;
  day: string;
}

const runStates =
  (seen: StateOf, next: StateOf, last: StateOf): RunStateOf =>
  (date) => {
    const state = next(date);
    if (state !== 'recovered' || seen(date) === 'recovered') return state;
    return last(date) === 'recovered' ? 'seems-recovered' : 'between';
  };

function onsetOf<Input extends OnsetInput | KeywordsOnsetInput>(
  input: Input,
  statesOf: (input: Input) => StateOf,
  showsFall: ShowsFall,
): Onset | null {
  const { rankingDays, keywords, laterDates } = input;
  const filled = (from: FilledFrom): StateOf =>
    statesOf({
      ...input,
      rankingDays: filledRankings(rankingDays, keywords, laterDates, from),
    });
  const run = lastRun(
    laterDates,
    runStates(statesOf(input), filled('next'), filled('last')),
  );
  const day = run.find(showsFall);
  return day === undefined ? null : { mayStart: run[0], day };
}

export const dropConfirmed = (input: OnsetInput): boolean =>
  lowOnNewestDays(
    input.laterDates,
    visibilityStates(stillFollowed(input)),
    () => true,
  );

function positionBefore(
  rankingDays: RankingDays,
  keywordId: string,
  lastBeforeDate: string | undefined,
): number | null | undefined {
  if (lastBeforeDate === undefined) return undefined;
  return [...(rankingDays.get(keywordId) ?? [])]
    .filter((day) => day.date <= lastBeforeDate)
    .sort((left, right) => left.date.localeCompare(right.date))
    .at(-1)?.position;
}

interface CheckedKeywords {
  judged: number;
  belowOn: (date: string) => ReadonlyMap<string, boolean>;
  on: (date: string) => { checked: number; below: number };
}

function checkedKeywords({
  keywords,
  rankingDays,
  beforeDates,
  threshold,
}: KeywordsOnsetInput): CheckedKeywords {
  const lastBeforeDate = [...beforeDates].sort().at(-1);
  const judged = keywords.flatMap(({ keywordId }) => {
    const before = positionBefore(rankingDays, keywordId, lastBeforeDate);
    if (before === undefined || before === null) return [];
    const days = new Map(
      (rankingDays.get(keywordId) ?? []).map((day) => [day.date, day]),
    );
    return [{ keywordId, before, days }];
  });
  const belowOn = (date: string): ReadonlyMap<string, boolean> =>
    new Map(
      judged.flatMap(({ keywordId, before, days }) => {
        const day = days.get(date);
        return day === undefined
          ? []
          : [
              [
                keywordId,
                day.position === null || day.position - before >= threshold,
              ] as const,
            ];
      }),
    );
  return {
    judged: judged.length,
    belowOn,
    on: (date) => {
      const below = belowOn(date);
      return {
        checked: below.size,
        below: [...below.values()].filter(Boolean).length,
      };
    },
  };
}

function keywordStates(input: KeywordsOnsetInput): StateOf {
  const { minKeywords } = input;
  const { judged, on } = checkedKeywords(input);
  const minChecked = Math.max(minKeywords, mostOf(judged));
  return (date) => {
    const { checked, below } = on(date);
    if (checked < minChecked) return null;
    if (below >= minKeywords) return 'low';
    return checked < judged ? 'unclear' : 'recovered';
  };
}

function checkedVisibilityFell(input: OnsetInput): ShowsFall {
  const { rankingDays, beforeDates, minDrop, minKeywords } = input;
  const keywords = input.keywords.filter((keyword) => keyword.active);
  const { on } = checkedKeywords({ ...input, keywords });
  return (date) => {
    const checked = comparableVisibility(keywords, rankingDays, beforeDates, [
      date,
    ]);
    return (
      (checked !== null && checked.before - checked.after >= minDrop) ||
      on(date).below >= minKeywords
    );
  };
}

export function dropOnset(input: OnsetInput): Onset | null {
  const followed = stillFollowed(input);
  return onsetOf(followed, visibilityStates, checkedVisibilityFell(followed));
}

function checkedKeywordsFell(input: KeywordsOnsetInput): ShowsFall {
  const { on } = checkedKeywords(input);
  return (date) => on(date).below >= input.minKeywords;
}

const listedOnly = ({
  rankingDays,
  ...input
}: KeywordsOnsetInput): KeywordsOnsetInput => ({
  ...input,
  rankingDays: new Map(
    input.keywords.map(({ keywordId }) => [
      keywordId,
      listedDays(rankingDays.get(keywordId) ?? []),
    ]),
  ),
});

export function keywordsOnset(input: KeywordsOnsetInput): string | null {
  const listed = listedOnly(input);
  return (
    onsetOf(listed, keywordStates, checkedKeywordsFell(listed))?.day ?? null
  );
}

export interface KeywordsFallInput extends KeywordsOnsetInput {
  market: KeywordsOnsetInput['keywords'];
}

function sameKeywordsFell(input: KeywordsOnsetInput): SameFall {
  const { belowOn } = checkedKeywords(input);
  return (date, other) => {
    const below = belowOn(date);
    const belowOther = belowOn(other);
    const pairs = [...below].flatMap(([keywordId, fell]) => {
      const fellOther = belowOther.get(keywordId);
      return fellOther === undefined ? [] : [{ fell, fellOther }];
    });
    const onEither = pairs.filter(({ fell, fellOther }) => fell || fellOther);
    const onBoth = onEither.filter(({ fell, fellOther }) => fell && fellOther);
    return 2 * onBoth.length >= onEither.length;
  };
}

export function keywordsFallConfirmed({
  market,
  ...input
}: KeywordsFallInput): boolean {
  return lowOnNewestDays(
    input.laterDates,
    keywordStates(listedOnly(input)),
    sameKeywordsFell(listedOnly({ ...input, keywords: market })),
  );
}
