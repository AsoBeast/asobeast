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
  STARTING_SPIKE_LOOKBACK_DAYS,
  type FunnelSeriesDay,
  type SpikeSeries,
} from './funnel-spikes';
import {
  finalReportedThrough,
  funnelScope,
  pointCounts,
  reportsBrowse,
  reportScope,
  rowsByDate,
  type FunnelDayRow,
} from './store-funnel';
import {
  StoreFunnelService,
  type MarketDayRow,
  type StoreFunnelQuery,
} from './store-funnel.service';

type ScopeSeries = Omit<SpikeSeries, 'firstDate'>;

export interface SpikeApp {
  id: string;
  store: Store;
  country: string;
}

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

function seriesByMarket(
  rows: MarketDayRow[],
  store: Store,
): Map<string, Map<string, FunnelSeriesDay>> {
  const markets = new Map<string, Map<string, FunnelSeriesDay>>();
  for (const { date, country, browseImpressions, gets, ...row } of rows) {
    const days = markets.get(country) ?? new Map<string, FunnelSeriesDay>();
    markets.set(country, days);
    days.set(toDateKey(date), {
      browse: reportsBrowse(store, country) ? browseImpressions : null,
      gets,
      activity: store === 'GOOGLE_PLAY' ? row.pageViews : row.impressions,
    });
  }
  return markets;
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
    const [scope, { firstDate, lastDate }] = await Promise.all([
      this.scope({ id, store }, earliest, country),
      this.funnel.range(id),
    ]);
    if (!firstDate) return unjudged;
    const judgedThrough = finalReportedThrough(today, lastDate, store);
    const series = { ...scope, firstDate };
    return {
      ...unjudged,
      judgedThrough,
      spikes: spikeRuns(series, toDateKey(from), judgedThrough),
    };
  }

  async everyScope(
    app: SpikeApp,
    judgedFrom: string,
    firstDate: string,
  ): Promise<SpikeSeries[]> {
    const { id, store, country: home } = app;
    const earliest = addDays(
      new Date(judgedFrom),
      -STARTING_SPIKE_LOOKBACK_DAYS,
    );
    const [total, marketDays, reportedDates] = await Promise.all([
      this.scope(app, earliest),
      this.funnel.marketDays(id, earliest),
      this.funnel.reportedDates(id, earliest, reportScope(store, home)),
    ]);
    const reported = new Set(reportedDates);
    const markets = [...seriesByMarket(marketDays, store)].map(
      ([country, days]): ScopeSeries => ({ days, reported, country }),
    );
    return [total, ...markets].map((scope) => ({ ...scope, firstDate }));
  }

  private async scope(
    { id, store }: Pick<SpikeApp, 'id' | 'store'>,
    from: Date,
    country?: string,
  ): Promise<ScopeSeries> {
    const [rows, reported] = await Promise.all([
      this.funnel.rows(id, from, funnelScope(store, country)),
      this.funnel.reportedDates(id, from, reportScope(store, country)),
    ]);
    return {
      days: seriesOf(rows, store, country),
      reported: new Set(reported),
      country: country ?? null,
    };
  }
}
