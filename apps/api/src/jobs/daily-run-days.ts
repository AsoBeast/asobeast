import type { DailyRunDay } from '@asobeast/shared';
import { addDays, toDateKey } from '../analytics/days';

export interface DailyRunRow {
  date: Date;
  startedAt: Date;
  fannedOutAt: Date | null;
  completedAt: Date | null;
}

export interface DailyRunWindow {
  from: Date;
  to: Date;
  today: Date;
  firstRun: Date | null;
}

const isoOrNull = (date: Date | null | undefined): string | null =>
  date ? date.toISOString() : null;

const dayOf = (date: Date, row: DailyRunRow | undefined): DailyRunDay => ({
  date: toDateKey(date),
  state: row?.fannedOutAt ? 'ran' : 'missed',
  startedAt: isoOrNull(row?.startedAt),
  completedAt: row?.fannedOutAt ? isoOrNull(row.completedAt) : null,
});

export function dailyRunDays(
  rows: readonly DailyRunRow[],
  { from, to, today, firstRun }: DailyRunWindow,
): DailyRunDay[] {
  if (!firstRun) return [];
  const byDate = new Map(rows.map((row) => [toDateKey(row.date), row]));
  const start = Math.max(from.getTime(), firstRun.getTime());
  const end = Math.min(to.getTime(), today.getTime());
  const days: DailyRunDay[] = [];
  for (let at = start; at <= end; at = addDays(new Date(at), 1).getTime()) {
    const date = new Date(at);
    const row = byDate.get(toDateKey(date));
    const pending = at === today.getTime() && !row?.fannedOutAt;
    if (!pending) days.push(dayOf(date, row));
  }
  return days;
}
