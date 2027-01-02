import {
  STORE_FUNNEL_COMPLETE_AFTER_DAYS,
  STORE_FUNNEL_WINDOWS,
  funnelChange,
  funnelConversion,
  type ChangeImpactStatus,
  type Store,
  type StoreFunnelChange,
  type StoreFunnelCounts,
  type StoreFunnelPage,
  type StoreFunnelPoint,
  type StoreFunnelReport,
  type StoreFunnelSource,
  type StoreFunnelWindow,
  type StoreFunnelWindowDays,
} from '@asobeast/shared';
import {
  addDays,
  startOfUtcDay,
  toDateKey,
} from '../analytics/analytics.support';

export interface FunnelDayRow {
  date: string;
  country: string | null;
  sourceType: string;
  pageType: string;
  impressions: number;
  uniqueImpressions: number;
  pageViews: number;
  uniquePageViews: number;
  gets: number;
  uniqueGets: number;
}

export interface StoreFunnelInput {
  rows: FunnelDayRow[];
  days: number;
  today: Date;
  store: Store;
  country?: string;
  firstDate: string | null;
  lastDate?: string | null;
}

export type StoreFunnelMeasurement = Pick<
  StoreFunnelReport,
  'completeThrough' | 'points' | 'windows'
>;

const LONGEST_WINDOW = Math.max(...STORE_FUNNEL_WINDOWS);

export const FUNNEL_LOOKBACK_DAYS =
  2 * LONGEST_WINDOW + STORE_FUNNEL_COMPLETE_AFTER_DAYS;

export const PLAY_ALL_MARKETS = 'all';

export interface FunnelScope {
  country?: string;
  territory?: string;
}

export function funnelScope(store: Store, country?: string): FunnelScope {
  if (country) return { country };
  return store === 'GOOGLE_PLAY' ? { territory: PLAY_ALL_MARKETS } : {};
}

export interface ReportScope {
  territory?: string | { not: string };
}

export function reportScope(store: Store, country?: string): ReportScope {
  if (store === 'APP_STORE') return {};
  return { territory: country ? { not: PLAY_ALL_MARKETS } : PLAY_ALL_MARKETS };
}

export const reportsBrowse = (store: Store, country?: string): boolean =>
  store === 'APP_STORE' || !country;

export const marketFunnelScope = (
  store: Store,
  market: string,
  homeCountry: string,
): FunnelScope =>
  funnelScope(
    store,
    store === 'GOOGLE_PLAY' && market === homeCountry ? undefined : market,
  );

export const marketReportScope = (
  store: Store,
  market: string,
  homeCountry: string,
): ReportScope =>
  reportScope(
    store,
    store === 'GOOGLE_PLAY' && market === homeCountry ? undefined : market,
  );

export const shiftDate = (date: string, days: number): string =>
  toDateKey(addDays(new Date(`${date}T00:00:00.000Z`), days));

export const completeThrough = (today: Date): string =>
  toDateKey(addDays(startOfUtcDay(today), -STORE_FUNNEL_COMPLETE_AFTER_DAYS));

export const PLAY_FINAL_AFTER_DAYS = 7;

export const finalAfterDays = (store: Store): number =>
  store === 'GOOGLE_PLAY'
    ? PLAY_FINAL_AFTER_DAYS
    : STORE_FUNNEL_COMPLETE_AFTER_DAYS;

export const finalThrough = (today: Date, store: Store): string =>
  toDateKey(addDays(startOfUtcDay(today), -finalAfterDays(store)));

const cappedAt = (through: string, lastDate: string | null | undefined) =>
  lastDate && lastDate < through ? lastDate : through;

export const reportedThrough = (
  today: Date,
  lastDate: string | null | undefined,
): string => cappedAt(completeThrough(today), lastDate);

export const finalReportedThrough = (
  today: Date,
  lastDate: string | null | undefined,
  store: Store,
): string => cappedAt(finalThrough(today, store), lastDate);

const sameMonth = (date: string, other: string): boolean =>
  date.slice(0, 7) === other.slice(0, 7);

export function importedThrough(
  reports: readonly (readonly string[])[],
  from: string,
  through: string,
): string {
  for (let date = from; date <= through; date = shiftDate(date, 1)) {
    const imported = reports.every((dates) =>
      dates.some((reported) => reported >= date && sameMonth(reported, date)),
    );
    if (!imported) return shiftDate(date, -1);
  }
  return through;
}

const sumOf = (
  rows: FunnelDayRow[],
  pick: (row: FunnelDayRow) => number,
): number => rows.reduce((total, row) => total + pick(row), 0);

function viewCounts(rows: FunnelDayRow[]): StoreFunnelCounts {
  const pageViews = sumOf(rows, (row) =>
    row.pageType === 'productPage' ? row.pageViews : 0,
  );
  const gets = sumOf(rows, (row) => row.gets);
  return {
    impressions: null,
    uniqueImpressions: null,
    pageViews,
    gets,
    conversion: funnelConversion(gets, pageViews),
  };
}

export function countsOf(
  rows: FunnelDayRow[],
  store: Store,
): StoreFunnelCounts {
  const views = viewCounts(rows);
  if (store === 'GOOGLE_PLAY') return views;
  const uniqueImpressions = sumOf(rows, (row) => row.uniqueImpressions);
  return {
    ...views,
    impressions: sumOf(rows, (row) => row.impressions),
    uniqueImpressions,
    conversion: funnelConversion(views.gets, uniqueImpressions),
  };
}

export function countsChange(
  current: StoreFunnelCounts,
  previous: StoreFunnelCounts,
): StoreFunnelChange {
  return {
    impressions: funnelChange(current.impressions, previous.impressions),
    pageViews: funnelChange(current.pageViews, previous.pageViews),
    gets: funnelChange(current.gets, previous.gets),
    conversion: funnelChange(current.conversion, previous.conversion),
  };
}

export const between = (rows: FunnelDayRow[], from: string, to: string) =>
  rows.filter((row) => row.date >= from && row.date <= to);

export function rowsByDate(rows: FunnelDayRow[]): Map<string, FunnelDayRow[]> {
  const byDate = new Map<string, FunnelDayRow[]>();
  for (const row of rows) {
    const day = byDate.get(row.date);
    if (day) day.push(row);
    else byDate.set(row.date, [row]);
  }
  return byDate;
}

export function pointCounts(
  rows: FunnelDayRow[],
  store: Store,
  country?: string,
): Pick<StoreFunnelPoint, 'total' | 'search' | 'browse'> {
  const countsFrom = (source: StoreFunnelSource) =>
    countsOf(
      rows.filter((row) => row.sourceType === source),
      store,
    );
  return {
    total: countsOf(rows, store),
    search: countsFrom('search'),
    ...(reportsBrowse(store, country) ? { browse: countsFrom('browse') } : {}),
  };
}

function funnelPoints(
  { rows, days, today, store, country }: StoreFunnelInput,
  through: string | null,
): StoreFunnelPoint[] {
  const last = toDateKey(startOfUtcDay(today));
  const byDate = rowsByDate(rows);
  return Array.from({ length: days }, (_, index) => {
    const date = shiftDate(last, index - days + 1);
    return {
      date,
      complete: through !== null && date <= through,
      ...pointCounts(byDate.get(date) ?? [], store, country),
    };
  });
}

function windowStatus(
  firstDate: string | null,
  from: string,
  to: string,
  previousFrom: string,
): ChangeImpactStatus {
  if (firstDate === null || firstDate > to) return 'unmeasured';
  return firstDate <= previousFrom ? 'measured' : 'pending';
}

function funnelWindow(
  { rows, store, firstDate }: StoreFunnelInput,
  days: StoreFunnelWindowDays,
  to: string,
): StoreFunnelWindow {
  const from = shiftDate(to, 1 - days);
  const previousTo = shiftDate(from, -1);
  const previousFrom = shiftDate(from, -days);
  const status = windowStatus(firstDate, from, to, previousFrom);
  const current =
    status === 'unmeasured' ? null : countsOf(between(rows, from, to), store);
  const previous =
    status === 'measured'
      ? countsOf(between(rows, previousFrom, previousTo), store)
      : null;
  return {
    days,
    status,
    from,
    to,
    current,
    previous,
    change: current && previous ? countsChange(current, previous) : null,
  };
}

export function measureStoreFunnel(
  input: StoreFunnelInput,
): StoreFunnelMeasurement {
  const through =
    input.lastDate === null
      ? null
      : reportedThrough(input.today, input.lastDate);
  return {
    completeThrough: through,
    points: funnelPoints(input, through),
    windows: STORE_FUNNEL_WINDOWS.map((days) =>
      funnelWindow(input, days, through ?? completeThrough(input.today)),
    ),
  };
}

export const DEFAULT_PAGE_TITLE = 'default product page';
export const FUNNEL_PAGES_DAYS = 28;

export interface PageDayRow {
  date: string;
  pageTitle: string;
  impressions: number;
  uniqueImpressions: number;
  pageViews: number;
  uniquePageViews: number;
  gets: number;
  uniqueGets: number;
}

const isDefaultPage = (title: string): boolean =>
  title.trim().toLowerCase() === DEFAULT_PAGE_TITLE;

const RATIO_PLACES = 1000;

function ratioOf(page: number | null, base: number | null): number | null {
  if (page === null || base === null || base === 0) return null;
  return Math.round((page / base) * RATIO_PLACES) / RATIO_PLACES;
}

export function funnelPages(rows: PageDayRow[]): StoreFunnelPage[] {
  const byTitle = new Map<string, FunnelDayRow[]>();
  for (const row of rows) {
    const asDay: FunnelDayRow = {
      ...row,
      country: null,
      sourceType: 'all',
      pageType: 'productPage',
    };
    const list = byTitle.get(row.pageTitle);
    if (list) list.push(asDay);
    else byTitle.set(row.pageTitle, [asDay]);
  }
  const pages = [...byTitle.entries()].map(([title, days]) => ({
    title,
    counts: viewCounts(days),
  }));
  const defaultConversion =
    pages.find((page) => isDefaultPage(page.title))?.counts.conversion ?? null;
  return pages
    .sort(
      (a, b) =>
        Number(isDefaultPage(b.title)) - Number(isDefaultPage(a.title)) ||
        b.counts.pageViews - a.counts.pageViews,
    )
    .map((page) => ({
      ...page,
      defaultConversion,
      ratio: ratioOf(page.counts.conversion, defaultConversion),
    }));
}
