import { BadRequestException } from '@nestjs/common';
import { QUERY_BOUNDS } from '@asobeast/shared';
import { addDays, DAY_MS, startOfUtcDay } from '../analytics/analytics.support';

export interface FunnelPeriodQuery {
  days?: number;
  from?: string;
  to?: string;
}

export interface FunnelPeriod {
  from: Date;
  to: Date;
  days: number;
}

const { default: DEFAULT_DAYS, max: MAX_DAYS } = QUERY_BOUNDS.storeFunnelDays;

const dayOf = (date: string): Date => startOfUtcDay(new Date(date));

export function funnelPeriod(
  query: FunnelPeriodQuery,
  today: Date,
): FunnelPeriod {
  const to = query.to ? dayOf(query.to) : today;
  if (to > today) throw new BadRequestException('to must not be after today');
  if (!query.from) {
    const days = query.days ?? DEFAULT_DAYS;
    return { from: addDays(to, 1 - days), to, days };
  }
  if (query.days !== undefined) {
    throw new BadRequestException('days cannot be combined with from');
  }
  const from = dayOf(query.from);
  if (from > to) throw new BadRequestException('from must not be after to');
  const days = (to.getTime() - from.getTime()) / DAY_MS + 1;
  if (days > MAX_DAYS) {
    throw new BadRequestException(`Range must not exceed ${MAX_DAYS} days`);
  }
  return { from, to, days };
}
