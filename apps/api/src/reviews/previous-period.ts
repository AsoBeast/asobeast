import { addDays, DAY_MS } from '../analytics/days';

export interface ReviewPeriod {
  from: Date;
  before: Date;
}

export function previousPeriod(from: Date, today: Date): ReviewPeriod | null {
  const days = (today.getTime() - from.getTime()) / DAY_MS + 1;
  const start = addDays(from, -days);
  return days < 1 || start.getTime() < 0 ? null : { from: start, before: from };
}
