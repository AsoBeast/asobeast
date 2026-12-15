import type { DailyRunDay, DailyRuns } from "@asobeast/shared";
import { utcDaysAgo } from "./fixtures.mts";

export const MISSED_DAYS_AGO = 5;
export const LATE_RUN_DAYS_AGO = 3;

const DAY_MS = 86_400_000;

function dayOf(date: string, missed: string, late: string): DailyRunDay {
  if (date === missed) {
    return { date, state: "missed", startedAt: null, completedAt: null };
  }
  return {
    date,
    state: "ran",
    startedAt: `${date}T${date === late ? "22" : "03"}:00:00.000Z`,
    completedAt:
      date === late
        ? `${utcDaysAgo(LATE_RUN_DAYS_AGO - 1)}T01:10:00.000Z`
        : `${date}T04:00:00.000Z`,
  };
}

export function dailyRunsOf(query: URLSearchParams): DailyRuns {
  const today = utcDaysAgo(0);
  const to = query.get("to") ?? today;
  const from = query.get("from") ?? utcDaysAgo(29);
  const last = Math.min(Date.parse(to), Date.parse(today));
  const missed = utcDaysAgo(MISSED_DAYS_AGO);
  const late = utcDaysAgo(LATE_RUN_DAYS_AGO);
  const days: DailyRunDay[] = [];
  for (let at = Date.parse(from); at <= last; at += DAY_MS) {
    days.push(dayOf(new Date(at).toISOString().slice(0, 10), missed, late));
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
