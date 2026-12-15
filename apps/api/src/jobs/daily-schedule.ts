import { CronExpressionParser } from 'cron-parser';
import { startOfUtcDay } from '../analytics/days';
import { utcDateKey } from './jobs.types';

const WEEKLY_PATTERN = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+([0-7])$/;
const DAY_MS = 24 * 60 * 60_000;
const WEEK_DAYS = 7;

export function nextWeeklyRun(cron: string, now: Date): Date | null {
  const match = WEEKLY_PATTERN.exec(cron.trim());
  if (!match) return null;

  const minute = Number(match[1]);
  const hour = Number(match[2]);
  const weekday = Number(match[3]) % WEEK_DAYS;
  if (minute > 59 || hour > 23) return null;

  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    hour,
    minute,
  );
  const daysAhead =
    (weekday - new Date(today).getUTCDay() + WEEK_DAYS) % WEEK_DAYS;
  const candidate = today + daysAhead * DAY_MS;
  return new Date(
    candidate > now.getTime() ? candidate : candidate + WEEK_DAYS * DAY_MS,
  );
}

export function nextRun(cron: string, now: Date): Date | null {
  if (cron.trim() === '') return null;
  try {
    return CronExpressionParser.parse(cron, { currentDate: now, tz: 'UTC' })
      .next()
      .toDate();
  } catch {
    return null;
  }
}

function previousRun(cron: string, before: Date): Date | null {
  if (cron.trim() === '') return null;
  try {
    return CronExpressionParser.parse(cron, { currentDate: before, tz: 'UTC' })
      .prev()
      .toDate();
  } catch {
    return null;
  }
}

export function firstDueSlot(cron: string, now: Date): Date | null {
  const midnight = startOfUtcDay(now);
  const slot = nextRun(cron, new Date(midnight.getTime() - 1));
  return slot !== null && slot <= now ? slot : null;
}

export function nextDailyRun(cron: string, now: Date): Date | null {
  const midnight = startOfUtcDay(now).getTime();
  const first = nextRun(cron, new Date(midnight - 1));
  if (first === null || first > now) return first;
  return nextRun(cron, new Date(midnight + DAY_MS - 1));
}

export function previousDailyRun(cron: string, now: Date): Date | null {
  const due = firstDueSlot(cron, now);
  if (due !== null) return due;
  const earlier = previousRun(cron, startOfUtcDay(now));
  return earlier === null ? null : firstDueSlot(cron, earlier);
}

export function dueDailyRunDate(cron: string, now: Date): string | null {
  const slot = firstDueSlot(cron, now);
  return slot === null ? null : utcDateKey(slot);
}

export function completionHours(
  requests: number,
  capacityPerDay: number,
): number | null {
  if (requests <= 0) return 0;
  if (capacityPerDay <= 0) return null;
  return Math.round((requests / (capacityPerDay / 24)) * 100) / 100;
}
