import { parseArgs } from 'node:util';
import {
  DAYS_PER_MONTH,
  DownloadRange,
  estimatedDownloads,
  ESTIMATES_CHECK_RULE,
  KeywordClass,
  marketSize,
  Store,
} from '@asobeast/shared';
import { spearman } from './calibration';

export type CheckStatus = 'passed' | 'bounded' | 'failed' | 'notChecked';

export interface CheckScope {
  all: boolean;
  workspaceIds: string[];
}

export interface CheckedMarket {
  country: string;
  volume: number | null;
  keywordClass?: KeywordClass;
  positions: ReadonlyMap<string, number | null>;
}

export interface CheckedKeyword {
  term: string;
  markets: readonly CheckedMarket[];
}

export interface MarketMonth extends DownloadRange {
  bestPosition: number | null;
}

export interface PlayApp {
  storeAppId: string;
  installs: ReadonlyMap<string, number>;
  terms: ReadonlyMap<string, ReadonlyMap<string, number>>;
  keywords: readonly CheckedKeyword[];
}

export interface PlayPair extends DownloadRange {
  storeAppId: string;
  measured: number;
}

export interface PlayPairs {
  pairs: PlayPair[];
  underThreshold: number;
  namedUnestimated: number;
}

export interface PlayVerdict {
  status: CheckStatus;
  pairs: number;
  apps: number;
  underThreshold: number;
  namedUnestimated: number;
  insideShare: number | null;
  medianRatio: number | null;
  rankCorrelation: number | null;
}

export interface AppStoreApp {
  storeAppId: string;
  reportedDays: readonly string[];
  rows: ReadonlyArray<{ date: string; country: string; gets: number }>;
  keywords: readonly CheckedKeyword[];
}

export interface AppStoreMonth {
  storeAppId: string;
  low: number;
  measured: number;
}

export interface AppStoreVerdict {
  status: CheckStatus;
  apps: number;
  appMonths: number;
  over: number;
  highestShare: number | null;
}

export function checkScope(args: string[]): CheckScope {
  const { values } = parseArgs({
    args: args.filter((arg) => arg !== '--'),
    options: {
      workspace: { type: 'string', multiple: true },
      'all-workspaces': { type: 'boolean' },
    },
  });
  const workspaceIds = [...new Set(values.workspace ?? [])];
  const all = values['all-workspaces'] === true;
  const named = workspaceIds.length > 0;
  if (all === named) {
    throw new Error(
      'name what to read: --workspace <id>, repeatable, or --all-workspaces',
    );
  }
  return { all, workspaceIds };
}

function daysOfMonth(month: string): string[] {
  const [year, number] = month.split('-').map(Number);
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from(
    { length },
    (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`,
  );
}

export const lastDayOf = (month: string): string =>
  daysOfMonth(month).slice(-1)[0];

export function completeMonths(first: string, through: string): string[] {
  const months: string[] = [];
  const [year, number] = first.split('-').map(Number);
  for (let offset = 0; ; offset += 1) {
    const month = new Date(Date.UTC(year, number - 1 + offset, 1))
      .toISOString()
      .slice(0, 7);
    if (lastDayOf(month) > through) return months;
    months.push(month);
  }
}

const covers = (checked: number, month: string): boolean =>
  checked >=
  daysOfMonth(month).length * ESTIMATES_CHECK_RULE.minCheckedDaysShare;

export function marketMonth(
  store: Store,
  { country, volume, positions }: CheckedMarket,
  month: string,
): MarketMonth | null {
  if (volume === null || marketSize(store, country) === null) return null;
  const checked = daysOfMonth(month).filter((day) => positions.has(day));
  if (!covers(checked.length, month)) return null;
  const total: MarketMonth = { low: 0, high: 0, bestPosition: null };
  for (const day of checked) {
    const position = positions.get(day) ?? null;
    const range = estimatedDownloads({ volume, store, country, position });
    if (position === null || range === null) continue;
    total.low += range.low / DAYS_PER_MONTH;
    total.high += range.high / DAYS_PER_MONTH;
    total.bestPosition = Math.min(total.bestPosition ?? position, position);
  }
  return total;
}

const sum = (values: Iterable<number>): number =>
  [...values].reduce((total, value) => total + value, 0);

function joinedMarket(copies: readonly CheckedMarket[]): CheckedMarket {
  const positions = new Map<string, number | null>();
  for (const [day, position] of copies.flatMap((copy) => [...copy.positions])) {
    const kept = positions.get(day) ?? null;
    positions.set(
      day,
      kept === null || position === null
        ? (kept ?? position)
        : Math.min(kept, position),
    );
  }
  const classes = copies.map(({ keywordClass }) => keywordClass);
  const volumes = copies.map(({ volume }) => volume);
  return {
    country: copies[0].country,
    volume: volumes.find((volume) => volume !== null) ?? null,
    keywordClass: classes.every((kind) => kind === 'generic')
      ? 'generic'
      : classes.find((kind) => kind !== 'generic'),
    positions,
  };
}

function mergedKeywords(
  copies: ReadonlyArray<{ keywords: readonly CheckedKeyword[] }>,
): CheckedKeyword[] {
  const terms = new Map<string, Map<string, CheckedMarket[]>>();
  for (const { term, markets } of copies.flatMap(({ keywords }) => keywords)) {
    const byCountry = terms.get(term) ?? new Map<string, CheckedMarket[]>();
    for (const market of markets) {
      byCountry.set(market.country, [
        ...(byCountry.get(market.country) ?? []),
        market,
      ]);
    }
    terms.set(term, byCountry);
  }
  return [...terms].map(([term, byCountry]) => ({
    term,
    markets: [...byCountry.values()].map(joinedMarket),
  }));
}

function copiesByStoreApp<Reading extends { storeAppId: string }>(
  readings: readonly Reading[],
): Reading[][] {
  const byApp = new Map<string, Reading[]>();
  for (const reading of readings) {
    byApp.set(reading.storeAppId, [
      ...(byApp.get(reading.storeAppId) ?? []),
      reading,
    ]);
  }
  return [...byApp.values()];
}

function fullest<Copy>(
  copies: readonly Copy[],
  ...measures: Array<(copy: Copy) => number>
): Copy {
  const holdsMore = (copy: Copy, best: Copy): boolean => {
    const gap = measures
      .map((measure) => measure(copy) - measure(best))
      .find((difference) => difference !== 0);
    return gap !== undefined && gap > 0;
  };
  return copies.reduce((best, copy) => (holdsMore(copy, best) ? copy : best));
}

function fullestTerms(copies: readonly PlayApp[]): PlayApp['terms'] {
  const months = new Set(copies.flatMap(({ terms }) => [...terms.keys()]));
  return new Map(
    [...months].map((month) => [
      month,
      fullest(
        copies.flatMap(({ terms }) => terms.get(month) ?? []),
        (named) => named.size,
        (named) => sum(named.values()),
      ),
    ]),
  );
}

function onePlayApp(copies: readonly PlayApp[]): PlayApp {
  return {
    storeAppId: copies[0].storeAppId,
    installs: fullest(copies, ({ installs }) => sum(installs.values()))
      .installs,
    terms: fullestTerms(copies),
    keywords: mergedKeywords(copies),
  };
}

function installsWhereTracked({ installs, keywords }: PlayApp): boolean {
  const tracked = new Set(
    keywords.flatMap(({ markets }) => markets.map(({ country }) => country)),
  );
  const total = sum(installs.values());
  const inside = sum(
    [...installs]
      .filter(([country]) => tracked.has(country))
      .map(([, count]) => count),
  );
  return (
    total > 0 &&
    inside / total >= ESTIMATES_CHECK_RULE.GOOGLE_PLAY.minTrackedInstallShare
  );
}

function termMonth(
  markets: readonly CheckedMarket[],
  month: string,
): MarketMonth | null {
  const months = markets.flatMap(
    (market) => marketMonth('GOOGLE_PLAY', market, month) ?? [],
  );
  if (months.length < markets.length) return null;
  const ranked = months.flatMap(({ bestPosition }) => bestPosition ?? []);
  return {
    low: sum(months.map(({ low }) => low)),
    high: sum(months.map(({ high }) => high)),
    bestPosition: ranked.length ? Math.min(...ranked) : null,
  };
}

const isWellRanked = ({ bestPosition }: MarketMonth): boolean =>
  bestPosition !== null &&
  bestPosition <= ESTIMATES_CHECK_RULE.GOOGLE_PLAY.wellRankedPosition;

function pairsOfApp(app: PlayApp): PlayPairs {
  const found: PlayPairs = {
    pairs: [],
    underThreshold: 0,
    namedUnestimated: 0,
  };
  const generic = app.keywords.filter(({ markets }) =>
    markets.every(({ keywordClass }) => keywordClass === 'generic'),
  );
  for (const { term, markets } of generic) {
    const pair = { storeAppId: app.storeAppId, measured: 0, low: 0, high: 0 };
    for (const [month, named] of app.terms) {
      const estimate = termMonth(markets, month);
      if (named.size === 0 || !estimate) continue;
      const measured = named.get(term);
      if (estimate.high === 0) {
        if (measured !== undefined) found.namedUnestimated += 1;
      } else if (measured === undefined) {
        if (isWellRanked(estimate)) found.underThreshold += 1;
      } else {
        pair.measured += measured;
        pair.low += estimate.low;
        pair.high += estimate.high;
      }
    }
    if (pair.high > 0) found.pairs.push(pair);
  }
  return found;
}

export function playPairs(apps: readonly PlayApp[]): PlayPairs {
  const found = copiesByStoreApp(apps)
    .map(onePlayApp)
    .filter(installsWhereTracked)
    .map(pairsOfApp);
  return {
    pairs: found.flatMap(({ pairs }) => pairs),
    underThreshold: sum(found.map(({ underThreshold }) => underThreshold)),
    namedUnestimated: sum(
      found.map(({ namedUnestimated }) => namedUnestimated),
    ),
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[half]
    : (sorted[half - 1] + sorted[half]) / 2;
}

const middleOf = ({ low, high }: DownloadRange): number =>
  Math.sqrt(low * high);

function playMeasures(pairs: readonly PlayPair[]) {
  const inside = pairs.filter(
    ({ measured, low, high }) => measured >= low && measured <= high,
  );
  return {
    insideShare: inside.length / pairs.length,
    medianRatio: median(pairs.map((pair) => pair.measured / middleOf(pair))),
    rankCorrelation: spearman(
      pairs.map(({ measured }) => measured),
      pairs.map(middleOf),
    ),
  };
}

export function judgePlay({
  pairs,
  underThreshold,
  namedUnestimated,
}: PlayPairs): PlayVerdict {
  const rule = ESTIMATES_CHECK_RULE.GOOGLE_PLAY;
  const apps = new Set(pairs.map(({ storeAppId }) => storeAppId)).size;
  const counts = {
    pairs: pairs.length,
    apps,
    underThreshold,
    namedUnestimated,
  };
  if (pairs.length === 0) {
    return {
      status: 'notChecked',
      ...counts,
      insideShare: null,
      medianRatio: null,
      rankCorrelation: null,
    };
  }
  const measures = playMeasures(pairs);
  const enough = pairs.length >= rule.minPairs && apps >= rule.minApps;
  const passes =
    measures.insideShare >= rule.minInsideShare &&
    measures.medianRatio >= rule.minMedianRatio &&
    measures.medianRatio <= rule.maxMedianRatio &&
    measures.rankCorrelation >= rule.minRankCorrelation;
  const verdict = passes ? 'passed' : 'failed';
  return { status: enough ? verdict : 'notChecked', ...counts, ...measures };
}

const reportedIn = (app: AppStoreApp, month: string): number =>
  new Set(app.reportedDays.filter((day) => day.startsWith(month))).size;

const searchGetsIn = (app: AppStoreApp, month: string): number =>
  sum(
    app.rows.filter((row) => row.date.startsWith(month)).map((row) => row.gets),
  );

function monthsOfApp(
  copies: readonly AppStoreApp[],
  months: readonly string[],
): AppStoreMonth[] {
  const markets = mergedKeywords(copies).flatMap((keyword) => keyword.markets);
  return months.flatMap((month) => {
    const report = fullest(
      copies,
      (copy) => reportedIn(copy, month),
      (copy) => searchGetsIn(copy, month),
    );
    if (!covers(reportedIn(report, month), month)) return [];
    const estimated = markets.flatMap((market) => {
      const estimate = marketMonth('APP_STORE', market, month);
      return estimate && estimate.low > 0
        ? [{ country: market.country, low: estimate.low }]
        : [];
    });
    if (estimated.length === 0) return [];
    const countries = new Set(estimated.map(({ country }) => country));
    return [
      {
        storeAppId: report.storeAppId,
        low: sum(estimated.map(({ low }) => low)),
        measured: sum(
          report.rows
            .filter(
              (row) => row.date.startsWith(month) && countries.has(row.country),
            )
            .map((row) => row.gets),
        ),
      },
    ];
  });
}

export function appStoreMonths(
  apps: readonly AppStoreApp[],
  months: readonly string[],
): AppStoreMonth[] {
  return copiesByStoreApp(apps).flatMap((copies) =>
    monthsOfApp(copies, months),
  );
}

export function judgeAppStore(
  months: readonly AppStoreMonth[],
): AppStoreVerdict {
  const rule = ESTIMATES_CHECK_RULE.APP_STORE;
  const apps = new Set(months.map(({ storeAppId }) => storeAppId)).size;
  const over = months.filter(({ low, measured }) => low > measured).length;
  const highestShare = months.length
    ? Math.max(...months.map(({ low, measured }) => low / measured))
    : null;
  const enough = apps >= rule.minApps && months.length >= rule.minAppMonths;
  const verdict = over === 0 ? 'bounded' : 'failed';
  return {
    status: enough ? verdict : 'notChecked',
    apps,
    appMonths: months.length,
    over,
    highestShare,
  };
}
