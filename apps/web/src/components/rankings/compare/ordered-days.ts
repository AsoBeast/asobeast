export interface DayPair {
  from: string | null;
  to: string | null;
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
