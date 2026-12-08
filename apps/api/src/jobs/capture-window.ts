import { startOfUtcDay } from '../analytics/days';

export const captureWindowStart = (trigger: Date, now: Date): Date =>
  new Date(Math.min(trigger.getTime(), startOfUtcDay(now).getTime()));
