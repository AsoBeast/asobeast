import type { Store } from '../index';
import { SOURCE_LOCALE } from '../locale';
import { marketSize } from '../storefronts';

export const SEARCH_DOWNLOADS_MODEL = 'search-downloads-v1';
export const INSTALL_RATE = 0.05;
export const RANGE_LOW_SHARE = 0.1;
export const DAYS_PER_MONTH = 30;

export interface DownloadRange {
  low: number;
  high: number;
}

export type SearchCurve = ReadonlyArray<
  readonly [volume: number, searchesPerDay: number]
>;

const MAX_VOLUME = 100;

const STARTING_CURVE: SearchCurve = [
  [20, 35],
  [40, 70],
  [50, 280],
  [60, 1150],
  [70, 4600],
  [80, 19000],
  [90, 76000],
  [100, 300000],
];

export const SEARCH_CURVES: Record<Store, SearchCurve> = {
  APP_STORE: STARTING_CURVE,
  GOOGLE_PLAY: STARTING_CURVE,
};

export const TAP_THROUGH_TOP: readonly number[] = [
  0.3, 0.18, 0.12, 0.085, 0.06, 0.045, 0.033, 0.025, 0.019, 0.013,
];

const TAIL_ANCHOR = { position: 20, share: 0.0007 };
const LAST_NAMED_POSITION = TAP_THROUGH_TOP.length;
const LAST_NAMED_SHARE = TAP_THROUGH_TOP[LAST_NAMED_POSITION - 1];
const TAIL_EXPONENT =
  Math.log(LAST_NAMED_SHARE / TAIL_ANCHOR.share) /
  Math.log(TAIL_ANCHOR.position / LAST_NAMED_POSITION);

function searchesOnCurve(curve: SearchCurve, volume: number): number {
  const [firstVolume, firstSearches] = curve[0];
  if (volume <= firstVolume) {
    return (volume / firstVolume) * firstSearches;
  }
  const next = curve.findIndex(([anchor]) => anchor > volume);
  if (next === -1) return curve[curve.length - 1][1];
  const [fromVolume, fromSearches] = curve[next - 1];
  const [toVolume, toSearches] = curve[next];
  const travelled = (volume - fromVolume) / (toVolume - fromVolume);
  return fromSearches * (toSearches / fromSearches) ** travelled;
}

export function searchesPerDay(
  volume: number,
  store: Store,
  country: string,
): number | null {
  const size = marketSize(store, country);
  if (size === null || Number.isNaN(volume)) return null;
  const bounded = Math.min(MAX_VOLUME, Math.max(0, volume));
  return searchesOnCurve(SEARCH_CURVES[store], bounded) * size;
}

export function tapThrough(position: number): number {
  const rank = Math.max(1, Math.trunc(position));
  return (
    TAP_THROUGH_TOP[rank - 1] ??
    LAST_NAMED_SHARE * (rank / LAST_NAMED_POSITION) ** -TAIL_EXPONENT
  );
}

export function estimatedDownloads({
  volume,
  store,
  country,
  position,
}: {
  volume: number;
  store: Store;
  country: string;
  position: number | null;
}): DownloadRange | null {
  const searches = searchesPerDay(volume, store, country);
  if (searches === null || position === null || Number.isNaN(position)) {
    return null;
  }
  const high = searches * tapThrough(position) * INSTALL_RATE * DAYS_PER_MONTH;
  return { low: high * RANGE_LOW_SHARE, high };
}

const COUNT = new Intl.NumberFormat(SOURCE_LOCALE);

type RoundedRange =
  | { kind: 'underOne' }
  | { kind: 'upTo'; high: string }
  | { kind: 'between'; low: string; high: string };

const rounded = (value: number): string =>
  COUNT.format(Number(value.toPrecision(value < 10 ? 1 : 2)));

function roundedRange({ low, high }: DownloadRange): RoundedRange {
  if (high < 1) return { kind: 'underOne' };
  if (low < 1) return { kind: 'upTo', high: rounded(high) };
  return { kind: 'between', low: rounded(low), high: rounded(high) };
}

export function formatDownloadRange(range: DownloadRange): string {
  const figures = roundedRange(range);
  switch (figures.kind) {
    case 'underOne':
      return 'less than 1 a month';
    case 'upTo':
      return `up to ${figures.high} a month`;
    case 'between':
      return `${figures.low} to ${figures.high} a month`;
  }
}
