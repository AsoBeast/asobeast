import { addUtcDays, CHECK_FRESH_DAYS, utcDayOf } from '@asobeast/shared';
import { startOfUtcDay } from '../analytics/days';

export const captureWindowStart = (trigger: Date, now: Date): Date =>
  new Date(Math.min(trigger.getTime(), startOfUtcDay(now).getTime()));

export const captureDayFloor = (since: Date): string =>
  addUtcDays(utcDayOf(since), -(CHECK_FRESH_DAYS + 1));
