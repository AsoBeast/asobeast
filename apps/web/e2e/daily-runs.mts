import type { DailyRunDay, DailyRuns } from "@asobeast/shared";
import { utcDaysAgo } from "./fixtures.mts";

export const MISSED_DAYS_AGO = 5;

const DAY_MS = 86_400_000;

function dayOf(date: string, missed: string): DailyRunDay {
  return date === missed
    ? { date, state: "missed", startedAt: null, completedAt: null }
    : {
        date,
        state: "ran",
        startedAt: `${date}T03:00:00.000Z`,
        completedAt: `${date}T04:00:00.000Z`,
      };
}

export function dailyRunsOf(query: URLSearchParams): DailyRuns {
  const today = utcDaysAgo(0);
  const to = query.get("to") ?? today;
  const from = query.get("from") ?? utcDaysAgo(29);
  const last = Math.min(Date.parse(to), Date.parse(today));
  const missed = utcDaysAgo(MISSED_DAYS_AGO);
  const days: DailyRunDay[] = [];
  for (let at = Date.parse(from); at <= last; at += DAY_MS) {
    days.push(dayOf(new Date(at).toISOString().slice(0, 10), missed));
  }
  return { days };
}

export function withoutMissedDay<T extends { date: string }>(
  points: readonly T[],
  missed: boolean,
  shiftedBy = 0,
): T[] {
  const day = utcDaysAgo(MISSED_DAYS_AGO + shiftedBy);
  return missed ? points.filter((point) => point.date !== day) : [...points];
}
