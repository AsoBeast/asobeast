import { Injectable } from '@nestjs/common';
import type {
  FunnelSpikeReport,
  Store,
  StoreFunnelCounts,
} from '@asobeast/shared';
import {
  addDays,
  startOfUtcDay,
  toDateKey,
} from '../analytics/analytics.support';
import {
  SPIKE_LOOKBACK_DAYS,
  spikeRuns,
  type FunnelSeriesDay,
} from './funnel-spikes';
import {
  finalReportedThrough,
  funnelScope,
  pointCounts,
  reportScope,
  rowsByDate,
  type FunnelDayRow,
} from './store-funnel';
import {
  StoreFunnelService,
  type StoreFunnelQuery,
} from './store-funnel.service';

const seenIn = ({ impressions, pageViews }: StoreFunnelCounts): number =>
  impressions ?? pageViews;

function seriesOf(
  rows: FunnelDayRow[],
  store: Store,
  country?: string,
): Map<string, FunnelSeriesDay> {
  return new Map(
    [...rowsByDate(rows)].map(([date, day]) => {
      const { total, browse } = pointCounts(day, store, country);
      return [
        date,
        {
          browse: browse ? seenIn(browse) : null,
          gets: total.gets,
          activity: seenIn(total),
        },
      ];
    }),
  );
}

@Injectable()
export class FunnelSpikesService {
  constructor(private readonly funnel: StoreFunnelService) {}

  async report(
    appId: string,
    { country, days }: StoreFunnelQuery,
    now = new Date(),
  ): Promise<FunnelSpikeReport> {
    const { id, store, connected } = await this.funnel.reportedApp(appId);
    const unjudged: FunnelSpikeReport = {
      appId,
      store,
      country: country ?? null,
      connected,
      judgedThrough: null,
      spikes: [],
    };
    if (!connected) return unjudged;
    const today = startOfUtcDay(now);
    const from = addDays(today, 1 - days);
    const earliest = addDays(from, -SPIKE_LOOKBACK_DAYS);
    const [rows, reported, { firstDate, lastDate }] = await Promise.all([
      this.funnel.rows(id, earliest, funnelScope(store, country)),
      this.funnel.reportedDates(id, earliest, reportScope(store, country)),
      this.funnel.range(id),
    ]);
    if (!firstDate) return unjudged;
    const judgedThrough = finalReportedThrough(today, lastDate, store);
    const series = {
      days: seriesOf(rows, store, country),
      reported: new Set(reported),
      firstDate,
      country: unjudged.country,
    };
    return {
      ...unjudged,
      judgedThrough,
      spikes: spikeRuns(series, toDateKey(from), judgedThrough),
    };
  }
}
