import { addUtcDays, utcDayOf } from '@asobeast/shared';
import {
  ExistingAction,
  LifecycleOutcome,
  nextLifecycle,
} from './action-lifecycle';

export type DampedRow = ExistingAction & {
  resolvedAt: Date | null;
  missedSince: Date | null;
};

export const DAMPING_MIN_GAP_HOURS = 12;

const HOUR_MS = 3_600_000;

const apartEnough = (earlier: Date, now: Date): boolean =>
  now.getTime() - earlier.getTime() >= DAMPING_MIN_GAP_HOURS * HOUR_MS;

export const missedOnEarlierDay = (
  row: Pick<DampedRow, 'missedSince'>,
  now: Date,
): boolean =>
  row.missedSince !== null &&
  utcDayOf(now) > utcDayOf(row.missedSince) &&
  apartEnough(row.missedSince, now);

export function isReturning(row: DampedRow): boolean {
  return (
    row.status === 'RESOLVED' ||
    (row.status === 'DONE' && row.verifiedAt !== null)
  );
}

export function returnsOnConsecutiveDays(row: DampedRow, now: Date): boolean {
  const closed = row.resolvedAt ?? row.verifiedAt;
  return (
    utcDayOf(row.lastSeenAt) === addUtcDays(utcDayOf(now), -1) &&
    (closed === null || row.lastSeenAt.getTime() > closed.getTime())
  );
}

export function firedLifecycle(row: DampedRow, now: Date): LifecycleOutcome {
  const outcome = nextLifecycle(row, true, now);
  return outcome.kind === 'reopen' &&
    isReturning(row) &&
    !returnsOnConsecutiveDays(row, now)
    ? { kind: 'touch' }
    : outcome;
}
