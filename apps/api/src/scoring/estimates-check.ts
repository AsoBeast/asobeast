import { parseArgs } from 'node:util';
import {
  DAYS_PER_MONTH,
  DownloadRange,
  estimatedDownloads,
  KeywordClass,
  marketSize,
  Store,
} from '@asobeast/shared';
import { spearman } from './calibration';

export const ESTIMATES_CHECK_RULE = {
  firstMonth: '2026-08',
  minCheckedDaysShare: 0.9,
  GOOGLE_PLAY: {
    minPairs: 50,
    minApps: 5,
    minInsideShare: 0.7,
    minMedianRatio: 0.5,
    maxMedianRatio: 2,
    minRankCorrelation: 0.5,
    minTrackedInstallShare: 0.9,
    wellRankedPosition: 10,
  },
  APP_STORE: { minApps: 3, minAppMonths: 6 },
} as const;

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

export interface MarketMonth extends DownloadRange {
  bestPosition: number | null;
}

export interface PlayApp {
  appId: string;
  installs: ReadonlyMap<string, number>;
  terms: ReadonlyMap<string, ReadonlyMap<string, number>>;
  keywords: ReadonlyArray<{ term: string; markets: readonly CheckedMarket[] }>;
}

export interface PlayPair extends DownloadRange {
  appId: string;
  measured: number;
}

export interface PlayPairs {
  pairs: PlayPair[];
  underThreshold: number;
}

export interface PlayVerdict {
  status: CheckStatus;
  pairs: number;
  apps: number;
  underThreshold: number;
  insideShare: number | null;
  medianRatio: number | null;
  rankCorrelation: number | null;
}

export interface AppStoreApp {
  appId: string;
  rows: ReadonlyArray<{ date: string; country: string; gets: number }>;
  keywords: readonly CheckedMarket[];
}

export interface AppStoreMonth {
  appId: string;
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
  const workspaceIds = values.workspace ?? [];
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
  const pairs: PlayPair[] = [];
  let underThreshold = 0;
  const generic = app.keywords.filter(({ markets }) =>
    markets.every(({ keywordClass }) => keywordClass === 'generic'),
  );
  for (const { term, markets } of generic) {
    const pair = { appId: app.appId, measured: 0, low: 0, high: 0 };
    for (const [month, named] of app.terms) {
      const estimate = termMonth(markets, month);
      if (named.size === 0 || !estimate || estimate.high === 0) continue;
      const measured = named.get(term);
      if (measured === undefined) {
        if (isWellRanked(estimate)) underThreshold += 1;
        continue;
      }
      pair.measured += measured;
      pair.low += estimate.low;
      pair.high += estimate.high;
    }
    if (pair.high > 0) pairs.push(pair);
  }
  return { pairs, underThreshold };
}

export function playPairs(apps: readonly PlayApp[]): PlayPairs {
  const results = apps.filter(installsWhereTracked).map(pairsOfApp);
  return {
    pairs: results.flatMap(({ pairs }) => pairs),
    underThreshold: sum(results.map(({ underThreshold }) => underThreshold)),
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

export function judgePlay(
  pairs: readonly PlayPair[],
  underThreshold: number,
): PlayVerdict {
  const rule = ESTIMATES_CHECK_RULE.GOOGLE_PLAY;
  const apps = new Set(pairs.map(({ appId }) => appId)).size;
  const counts = { pairs: pairs.length, apps, underThreshold };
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

export function appStoreMonths(
  app: AppStoreApp,
  months: readonly string[],
): AppStoreMonth[] {
  return months.flatMap((month) => {
    const rows = app.rows.filter((row) => row.date.startsWith(month));
    if (!covers(new Set(rows.map((row) => row.date)).size, month)) return [];
    const estimated = app.keywords.flatMap((market) => {
      const estimate = marketMonth('APP_STORE', market, month);
      return estimate && estimate.low > 0
        ? [{ country: market.country, low: estimate.low }]
        : [];
    });
    if (estimated.length === 0) return [];
    const countries = new Set(estimated.map(({ country }) => country));
    return [
      {
        appId: app.appId,
        low: sum(estimated.map(({ low }) => low)),
        measured: sum(
          rows
            .filter((row) => countries.has(row.country))
            .map((row) => row.gets),
        ),
      },
    ];
  });
}

export function judgeAppStore(
  months: readonly AppStoreMonth[],
): AppStoreVerdict {
  const rule = ESTIMATES_CHECK_RULE.APP_STORE;
  const apps = new Set(months.map(({ appId }) => appId)).size;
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
