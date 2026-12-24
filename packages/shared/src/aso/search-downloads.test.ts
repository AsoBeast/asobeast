import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { STORES } from '../index';
import { MARKET_SIZE } from '../storefronts';
import {
  estimatedDownloads,
  formatDownloadRange,
  SEARCH_CURVES,
  SEARCH_DOWNLOADS_MODEL,
  searchesPerDay,
  TAP_THROUGH_TOP,
  tapThrough,
} from './search-downloads';

const POPULARITIES = Array.from({ length: 201 }, (_, index) => index / 2);
const POSITIONS = Array.from({ length: 200 }, (_, index) => index + 1);
const TEST_MARKETS = { pl: 0.05, gb: 0.5, us: 1, in: 3 };

const captured = { ...MARKET_SIZE };

beforeEach(() => {
  for (const store of STORES) MARKET_SIZE[store] = TEST_MARKETS;
});

afterEach(() => {
  Object.assign(MARKET_SIZE, captured);
});

describe.each(STORES)('searches a day on %s', (store) => {
  it.each(SEARCH_CURVES[store])(
    'reads anchor %d back as %d',
    (volume, searches) => {
      expect(searchesPerDay(volume, store, 'us')).toBe(searches);
    },
  );

  it.each([
    [-5, 0],
    [0, 0],
    [100, 300000],
    [250, 300000],
    [10, 17.5],
    [30, 49.497475],
    [45, 140],
    [55, 567.450438],
    [65, 2300],
    [75, 9348.796714],
  ])('answers %d with %d', (volume, searches) => {
    expect(searchesPerDay(volume, store, 'us')).toBeCloseTo(searches, 5);
  });

  it('never gives fewer searches for more popularity', () => {
    const searches = POPULARITIES.map((v) => searchesPerDay(v, store, 'us')!);
    expect(searches).toEqual([...searches].sort((a, b) => a - b));
  });

  it('never gives fewer searches in a bigger market', () => {
    const searches = Object.keys(TEST_MARKETS).map((c) =>
      searchesPerDay(60, store, c)!,
    );
    expect(searches).toEqual([...searches].sort((a, b) => a - b));
  });

  it('scales by the market size factor', () => {
    expect(searchesPerDay(60, store, 'gb')).toBeCloseTo(575, 6);
  });

  it('answers nothing for a store with an empty market table', () => {
    MARKET_SIZE[store] = {};
    for (const country of Object.keys(TEST_MARKETS)) {
      expect(searchesPerDay(60, store, country)).toBeNull();
      expect(
        estimatedDownloads({ volume: 60, store, country, position: 1 }),
      ).toBeNull();
    }
  });
});

describe('searches a day', () => {
  it('is linear in the logarithm between two anchors', () => {
    expect(searchesPerDay(50, 'APP_STORE', 'us')).toBe(280);
    expect(searchesPerDay(45, 'APP_STORE', 'us')).toBeCloseTo(
      Math.sqrt(70 * 280),
      6,
    );
  });

  it('answers null for a market without a factor', () => {
    expect(searchesPerDay(50, 'GOOGLE_PLAY', 'cn')).toBeNull();
    expect(searchesPerDay(50, 'APP_STORE', 'zz')).toBeNull();
  });

  it('answers null for a popularity that is not a number', () => {
    expect(searchesPerDay(Number.NaN, 'APP_STORE', 'us')).toBeNull();
  });
});

describe('tap through', () => {
  it('names the shares of the first ten positions', () => {
    expect(TAP_THROUGH_TOP).toEqual([
      0.3, 0.18, 0.12, 0.085, 0.06, 0.045, 0.033, 0.025, 0.019, 0.013,
    ]);
    expect(POSITIONS.slice(0, 10).map(tapThrough)).toEqual(TAP_THROUGH_TOP);
  });

  it.each([
    [11, 0.0086991],
    [12, 0.0060283],
    [15, 0.0023535],
    [20, 0.0007],
    [21, 0.00056988],
    [30, 0.00012673],
    [50, 0.000014716],
    [100, 0.00000079237],
  ])('falls by a power law to %d', (position, share) => {
    expect(tapThrough(position) / share).toBeCloseTo(1, 3);
  });

  it('reads a position under 1 as the first', () => {
    expect(tapThrough(0)).toBe(0.3);
  });

  it('never gives a worse position a larger share', () => {
    const shares = POSITIONS.map(tapThrough);
    expect(shares).toEqual([...shares].sort((a, b) => b - a));
  });
});

describe('estimated downloads', () => {
  const at = (position: number | null) =>
    estimatedDownloads({
      volume: 40,
      store: 'APP_STORE',
      country: 'us',
      position,
    });

  it('answers a month, with the low end a tenth of the high', () => {
    expect(at(1)!.high).toBeCloseTo(31.5, 9);
    expect(at(1)!.low).toBeCloseTo(3.15, 9);
  });

  it('answers null for a keyword that is not ranked', () => {
    expect(at(null)).toBeNull();
  });

  it('answers null for a popularity or a position that is not a number', () => {
    expect(at(Number.NaN)).toBeNull();
    expect(
      estimatedDownloads({
        volume: Number.NaN,
        store: 'APP_STORE',
        country: 'us',
        position: 1,
      }),
    ).toBeNull();
  });

  it('answers null for a market without a factor', () => {
    expect(
      estimatedDownloads({
        volume: 40,
        store: 'GOOGLE_PLAY',
        country: 'cn',
        position: 1,
      }),
    ).toBeNull();
  });

  it.each(STORES)(
    'never gives fewer downloads for a better position on %s',
    (store) => {
      const highs = POSITIONS.map(
        (position) =>
          estimatedDownloads({ volume: 60, store, country: 'us', position })!
            .high,
      );
      expect(highs).toEqual([...highs].sort((a, b) => b - a));
    },
  );

  it('names its version', () => {
    expect(SEARCH_DOWNLOADS_MODEL).toBe('search-downloads-v1');
  });
});

describe('formatDownloadRange', () => {
  it.each([
    [0, 0, 'less than 1 a month'],
    [0.09, 0.9, 'less than 1 a month'],
    [0.1, 1, 'up to 1 a month'],
    [0.63, 6.3, 'up to 6 a month'],
    [0.999, 9.99, 'up to 10 a month'],
    [1, 10, '1 to 10 a month'],
    [3.15, 31.5, '3 to 32 a month'],
    [51.75, 517.5, '52 to 520 a month'],
    [210, 2100, '210 to 2,100 a month'],
    [15750, 157500, '16,000 to 160,000 a month'],
  ])('words %d to %d', (low, high, words) => {
    expect(formatDownloadRange({ low, high })).toBe(words);
  });

  it.each([
    [20, 1, '2 to 16 a month'],
    [20, 5, 'up to 3 a month'],
    [20, 10, 'less than 1 a month'],
    [40, 1, '3 to 32 a month'],
    [40, 5, 'up to 6 a month'],
    [40, 10, 'up to 1 a month'],
    [60, 1, '52 to 520 a month'],
    [60, 5, '10 to 100 a month'],
    [60, 10, '2 to 22 a month'],
  ])(
    'words popularity %d at position %d in the United States',
    (volume, position, words) => {
      const range = estimatedDownloads({
        volume,
        store: 'APP_STORE',
        country: 'us',
        position,
      });
      expect(formatDownloadRange(range!)).toBe(words);
    },
  );
});
