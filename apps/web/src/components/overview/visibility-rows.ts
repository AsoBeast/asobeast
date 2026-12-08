import type { VisibilityPoint } from "@asobeast/shared";
import { dayBefore } from "@/lib/utc-day";

export interface VisibilityRow {
  date: string;
  visibility: number | null;
  previous: number | null;
}

export interface CheckedVisibilityRow extends VisibilityPoint {
  previous: number | null;
}

export function previousRange(
  range: { from: string; to: string },
  days: number,
): { from: string; to: string } {
  return { from: dayBefore(range.from, days), to: dayBefore(range.to, days) };
}

export function withPrevious(
  points: readonly VisibilityPoint[],
  earlier: readonly VisibilityPoint[],
  days: number,
): CheckedVisibilityRow[] {
  const before = new Map(
    earlier.map((point) => [point.date, point.visibility]),
  );
  return points.map((point) => ({
    ...point,
    previous: before.get(dayBefore(point.date, days)) ?? null,
  }));
}

export function withMissedDays(
  rows: readonly VisibilityRow[],
  missed: ReadonlySet<string>,
  to: string,
): VisibilityRow[] {
  const first = rows[0]?.date;
  if (first === undefined) return [];
  const plotted = new Set(rows.map((row) => row.date));
  const added = [...missed]
    .filter((date) => date > first && date <= to && !plotted.has(date))
    .map((date) => ({ date, visibility: null, previous: null }));
  if (added.length === 0) return [...rows];
  return [...rows, ...added].sort((a, b) => a.date.localeCompare(b.date));
}
