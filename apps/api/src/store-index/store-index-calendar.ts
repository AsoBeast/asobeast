import { addDays, startOfUtcDay } from '../analytics/days';
import { SearchSourceEpochRow } from './search-source-epochs';
import { BASELINE_DAYS } from './store-index-method';

export const CATCH_UP_DAYS = 7;

export interface DaySource {
  source: string;
  since: Date;
  changed: boolean;
}

export interface BaselineDays {
  inEpoch: Date[];
  inherited: Date[];
}

const daysBefore = (day: Date, count: number): Date[] =>
  Array.from({ length: count }, (_, index) => addDays(day, index - count));

export function closedDays(now: Date, firstEpochAt: Date | null): Date[] {
  if (firstEpochAt === null) return [];
  const first = startOfUtcDay(firstEpochAt);
  return daysBefore(startOfUtcDay(now), CATCH_UP_DAYS).filter(
    (day) => day >= first,
  );
}

export function daySource(
  day: Date,
  epochs: readonly SearchSourceEpochRow[],
): DaySource | null {
  const nextDay = addDays(day, 1);
  const epoch = epochs.filter((row) => row.firstSeenAt < nextDay).at(-1);
  if (epoch === undefined) return null;
  return {
    source: epoch.source,
    since: epoch.firstSeenAt,
    changed: epoch.firstSeenAt > addDays(day, -1),
  };
}

export function searchChangeDays(
  epochs: readonly SearchSourceEpochRow[],
  days: readonly Date[],
  pairGapDays: number,
): Date[] {
  const changes = epochs.slice(1).map(({ firstSeenAt }) => firstSeenAt);
  return days.filter((day) =>
    changes.some(
      (changedAt) =>
        changedAt > addDays(day, -pairGapDays) && changedAt < addDays(day, 1),
    ),
  );
}

export function baselineDays(
  day: Date,
  epochs: readonly SearchSourceEpochRow[],
): BaselineDays {
  const since = daySource(day, epochs)?.since ?? null;
  const days = daysBefore(day, BASELINE_DAYS).filter(
    (candidate) => daySource(candidate, epochs)?.changed !== true,
  );
  const isInEpoch = (candidate: Date): boolean =>
    since !== null && addDays(candidate, -1) >= since;
  return {
    inEpoch: days.filter(isInEpoch),
    inherited: days.filter((candidate) => !isInEpoch(candidate)),
  };
}
