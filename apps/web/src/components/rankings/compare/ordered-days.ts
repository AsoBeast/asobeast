import { addUtcDays, QUERY_BOUNDS } from "@asobeast/shared";

export interface DayPair {
  from: string | null;
  to: string | null;
}

export interface CompareDays {
  from?: string;
  to?: string;
}

export function pickFrom(day: string, shown: DayPair): DayPair {
  return shown.to !== null && day > shown.to
    ? { from: day, to: day }
    : { from: day, to: shown.to };
}

export function pickTo(day: string, shown: DayPair): DayPair {
  return shown.from !== null && day < shown.from
    ? { from: day, to: day }
    : { from: shown.from, to: day };
}

export function answerableDays(asked: CompareDays, today: string): CompareDays {
  const end = asked.to ?? today;
  const earliest = addUtcDays(end, -QUERY_BOUNDS.historyDays.max);
  if (
    asked.from === undefined ||
    (asked.from >= earliest && asked.from <= end)
  ) {
    return asked;
  }
  return asked.to === undefined ? {} : { to: asked.to };
}
