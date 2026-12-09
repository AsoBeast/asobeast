import { SERP_DEPTH } from '@asobeast/shared';
import { KeywordDays } from '../rankings/top-ten';
import { addDays, toDateKey } from './days';

export const PAIR_MAX_GAP_DAYS = 3;

export const leadOf = (from: Date): Date => addDays(from, -PAIR_MAX_GAP_DAYS);

export type DayLists = ReadonlyMap<string, readonly string[]>;

export interface KeywordCheck {
  day: string;
  empty: boolean;
}

export interface AppMoves {
  gained: number;
  lost: number;
}

export interface PresenceDay {
  date: string;
  live: number;
  checked: number;
  moves: ReadonlyMap<string, AppMoves>;
}

const gapKeys = (day: string): string[] =>
  Array.from({ length: PAIR_MAX_GAP_DAYS + 1 }, (_, back) =>
    toDateKey(addDays(new Date(day), -back)),
  );

function newestList(
  lists: DayLists,
  keys: readonly string[],
): readonly string[] | undefined {
  for (const key of keys) {
    const list = lists.get(key);
    if (list !== undefined) return list;
  }
  return undefined;
}

export const firstOccurrences = (apps: readonly string[]): string[] =>
  [...new Set(apps)].slice(0, SERP_DEPTH);

export function countedLists(
  checks: readonly KeywordCheck[],
  lists: KeywordDays | undefined,
): DayLists {
  const counted = new Map<string, readonly string[]>();
  for (const { day, empty } of checks) {
    const list = lists?.get(day);
    if (list !== undefined) counted.set(day, firstOccurrences(list.apps));
    else if (empty) counted.set(day, []);
  }
  return counted;
}

function addMoves(
  moves: Map<string, AppMoves>,
  before: readonly string[],
  today: readonly string[],
): void {
  const tally = (app: string): AppMoves => {
    const current = moves.get(app) ?? { gained: 0, lost: 0 };
    moves.set(app, current);
    return current;
  };
  for (const app of today) if (!before.includes(app)) tally(app).gained += 1;
  for (const app of before) if (!today.includes(app)) tally(app).lost += 1;
}

function presenceOn(
  keywords: ReadonlyMap<string, DayLists>,
  date: string,
): PresenceDay {
  const keys = gapKeys(date);
  const earlier = keys.slice(1);
  const moves = new Map<string, AppMoves>();
  let live = 0;
  let checked = 0;
  for (const lists of keywords.values()) {
    if (newestList(lists, keys) === undefined) continue;
    live += 1;
    const today = lists.get(date);
    if (today !== undefined) checked += 1;
    const before = newestList(lists, earlier);
    if (today !== undefined && before !== undefined) {
      addMoves(moves, before, today);
    }
  }
  return { date, live, checked, moves };
}

export const presenceDays = (
  keywords: ReadonlyMap<string, DayLists>,
  days: readonly string[],
): PresenceDay[] => days.map((date) => presenceOn(keywords, date));

export function heldOn(
  keywords: ReadonlyMap<string, DayLists>,
  day: string,
): { live: number; held: ReadonlyMap<string, number> } {
  const keys = gapKeys(day);
  const held = new Map<string, number>();
  let live = 0;
  for (const lists of keywords.values()) {
    const list = newestList(lists, keys);
    if (list === undefined) continue;
    live += 1;
    for (const app of list) held.set(app, (held.get(app) ?? 0) + 1);
  }
  return { live, held };
}

export function stepOf(day: PresenceDay, apps: readonly string[]): number {
  if (day.live === 0 || apps.length === 0) return 0;
  const net = apps.reduce((sum, app) => {
    const moves = day.moves.get(app);
    return moves === undefined ? sum : sum + moves.gained - moves.lost;
  }, 0);
  return (net / (day.live * apps.length)) * 100;
}

export function chainBackwards(
  anchor: number,
  steps: readonly number[],
): number[] {
  const levels = steps.map(() => anchor);
  for (let index = steps.length - 1; index > 0; index -= 1) {
    levels[index - 1] = levels[index] - steps[index];
  }
  return levels;
}
