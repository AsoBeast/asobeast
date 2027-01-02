import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Store } from '@prisma/client';
import type { StoreFunnelReport } from '@asobeast/shared';
import {
  addDays,
  startOfUtcDay,
  toDateKey,
} from '../analytics/analytics.support';
import type { SecretBox } from '../common/crypto/secret-box';
import { PrismaService } from '../prisma/prisma.service';
import { SECRET_BOX } from './secret-box.provider';
import {
  completeThrough,
  FUNNEL_LOOKBACK_DAYS,
  FUNNEL_PAGES_DAYS,
  funnelPages,
  funnelPagesRange,
  funnelScope,
  measureStoreFunnel,
  PLAY_ALL_MARKETS,
  type FunnelScope,
  type ReportScope,
  shiftDate,
  type FunnelDayRow,
  type PageDayRow,
} from './store-funnel';

const dateOf = (key: string): Date => new Date(`${key}T00:00:00.000Z`);

const monthKeyOf = (date: Date): string => `${toDateKey(date).slice(0, 7)}-01`;

export interface StoreFunnelQuery {
  country?: string;
  days: number;
}

export interface ReportedApp {
  id: string;
  store: Store;
  connected: boolean;
}

export interface MarketDayRow {
  date: Date;
  country: string;
  browseImpressions: number;
  impressions: number;
  pageViews: number;
  gets: number;
}

export interface FunnelRange {
  firstDate: string | null;
  lastDate: string | null;
}

const COUNTERS = {
  impressions: true,
  uniqueImpressions: true,
  pageViews: true,
  uniquePageViews: true,
  gets: true,
  uniqueGets: true,
} as const;

export const reporting = (store?: Store) => ({
  accessType: 'ONGOING',
  state: 'requested',
  connection: { status: 'active', ...(store ? { store } : {}) },
});

export const reportingRequest = (appIds: string[], store?: Store) => ({
  appId: { in: appIds },
  ...reporting(store),
});

@Injectable()
export class StoreFunnelService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SECRET_BOX) private readonly box: SecretBox | null,
  ) {}

  async report(
    appId: string,
    { country, days }: StoreFunnelQuery,
    now = new Date(),
  ): Promise<StoreFunnelReport> {
    const app = await this.reportedApp(appId);
    const empty: StoreFunnelReport = {
      appId,
      store: app.store,
      country: country ?? null,
      connected: false,
      source: null,
      days,
      completeThrough: null,
      points: [],
      windows: [],
    };
    if (!app.connected) return empty;
    const today = startOfUtcDay(now);
    const from = addDays(today, 1 - Math.max(days, FUNNEL_LOOKBACK_DAYS));
    const [rows, range, pageRows, termsMonth] = await Promise.all([
      this.rows(app.id, from, funnelScope(app.store, country)),
      this.range(appId),
      this.pageRows(appId, today, country),
      this.noSearchTermsMonth(app, now),
    ]);
    return {
      ...empty,
      connected: true,
      source: app.store === 'APP_STORE' ? 'appStoreConnect' : 'playConsole',
      ...measureStoreFunnel({
        rows,
        days,
        today,
        store: app.store,
        country,
        ...range,
      }),
      ...(pageRows.length > 0
        ? {
            pages: funnelPages(pageRows),
            pagesRange: funnelPagesRange(pageRows) ?? undefined,
          }
        : {}),
      ...(termsMonth ? { noSearchTermsMonth: termsMonth } : {}),
    };
  }

  async reportedApp(appId: string): Promise<ReportedApp> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { id: true, store: true, isCompetitor: true },
    });
    if (!app) throw new NotFoundException(`App ${appId} not found`);
    const { id, store, isCompetitor } = app;
    const connected = !isCompetitor && (await this.connected(id, store));
    return { id, store, connected };
  }

  private async noSearchTermsMonth(
    app: {
      id: string;
      store: Store;
    },
    now: Date,
  ): Promise<string | null> {
    if (app.store !== 'GOOGLE_PLAY') return null;
    const latest = await this.prisma.storeFunnelDay.aggregate({
      where: { appId: app.id, territory: PLAY_ALL_MARKETS },
      _max: { date: true },
    });
    if (!latest._max.date) return null;
    const month = await this.newestCompleteMonth(app.id, latest._max.date, now);
    const named = await this.prisma.storeFunnelSearchTerm.count({
      where: { appId: app.id, month: dateOf(month) },
    });
    return named === 0 ? month : null;
  }

  private async newestCompleteMonth(
    appId: string,
    latestDate: Date,
    now: Date,
  ): Promise<string> {
    const currentMonth = monthKeyOf(startOfUtcDay(now));
    const latestMonth = monthKeyOf(latestDate);
    if (latestMonth < currentMonth) return latestMonth;
    const earlier = await this.prisma.storeFunnelDay.aggregate({
      where: {
        appId,
        territory: PLAY_ALL_MARKETS,
        date: { lt: dateOf(currentMonth) },
      },
      _max: { date: true },
    });
    return earlier._max.date ? monthKeyOf(earlier._max.date) : latestMonth;
  }

  async rows(
    appId: string,
    from: Date,
    scope: FunnelScope,
  ): Promise<FunnelDayRow[]> {
    const rows = await this.prisma.storeFunnelDay.groupBy({
      by: ['date', 'sourceType', 'pageType'],
      where: { appId, date: { gte: from }, ...scope },
      _sum: COUNTERS,
    });
    return rows.map((row): FunnelDayRow => ({
      date: toDateKey(row.date),
      country: scope.country ?? null,
      sourceType: row.sourceType,
      pageType: row.pageType,
      impressions: row._sum.impressions ?? 0,
      uniqueImpressions: row._sum.uniqueImpressions ?? 0,
      pageViews: row._sum.pageViews ?? 0,
      uniquePageViews: row._sum.uniquePageViews ?? 0,
      gets: row._sum.gets ?? 0,
      uniqueGets: row._sum.uniqueGets ?? 0,
    }));
  }

  async reportedDates(
    appId: string,
    from: Date,
    scope: ReportScope,
  ): Promise<string[]> {
    const days = await this.prisma.storeFunnelDay.groupBy({
      by: ['date'],
      where: { appId, date: { gte: from }, ...scope },
    });
    return days.map((day) => toDateKey(day.date));
  }

  marketDays(appId: string, from: Date): Promise<MarketDayRow[]> {
    return this.prisma.$queryRaw<MarketDayRow[]>`
      SELECT
        "date",
        "country",
        COALESCE(SUM("impressions") FILTER (WHERE "sourceType" = 'browse'), 0)::int
          AS "browseImpressions",
        SUM("impressions")::int AS "impressions",
        COALESCE(SUM("pageViews") FILTER (WHERE "pageType" = 'productPage'), 0)::int
          AS "pageViews",
        SUM("gets")::int AS "gets"
      FROM "StoreFunnelDay"
      WHERE "appId" = ${appId}
        AND "date" >= ${from}
        AND "country" IS NOT NULL
      GROUP BY "date", "country"
    `;
  }

  private async pageRows(
    appId: string,
    today: Date,
    country?: string,
  ): Promise<PageDayRow[]> {
    const to = completeThrough(today);
    const rows = await this.prisma.storeFunnelPageDay.findMany({
      where: {
        appId,
        date: {
          gte: dateOf(shiftDate(to, 1 - FUNNEL_PAGES_DAYS)),
          lte: dateOf(to),
        },
        ...(country ? { country } : {}),
      },
      select: {
        date: true,
        pageTitle: true,
        sourceType: true,
        impressions: true,
        uniqueImpressions: true,
        pageViews: true,
        uniquePageViews: true,
        gets: true,
        uniqueGets: true,
      },
    });
    return rows.map((row) => ({ ...row, date: toDateKey(row.date) }));
  }

  async range(appId: string): Promise<FunnelRange> {
    const range = await this.prisma.storeFunnelDay.aggregate({
      where: { appId },
      _min: { date: true },
      _max: { date: true },
    });
    return {
      firstDate: range._min.date ? toDateKey(range._min.date) : null,
      lastDate: range._max.date ? toDateKey(range._max.date) : null,
    };
  }

  async connected(appId: string, store: Store): Promise<boolean> {
    return (await this.connectedApps([appId], store)).has(appId);
  }

  async connectedApps(appIds: string[], store?: Store): Promise<Set<string>> {
    if (!this.box || appIds.length === 0) return new Set();
    const requests = await this.prisma.storeReportRequest.findMany({
      where: reportingRequest(appIds, store),
      select: { appId: true },
    });
    return new Set(requests.map((request) => request.appId));
  }
}
