import { addDays, startOfUtcDay } from '../../analytics/days';

export const utcCutoff = (days: number, now: Date): Date =>
  addDays(startOfUtcDay(now), -days);
