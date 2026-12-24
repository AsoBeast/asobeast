import { describe, expect, it } from 'vitest';

import type { Store } from '../index';
import {
  APP_STORE_STOREFRONTS,
  GOOGLE_PLAY_STOREFRONTS,
  MARKET_SIZE,
  MARKET_SIZE_CAPTURED,
  marketSize,
} from './index';

const STOREFRONTS: Record<Store, readonly string[]> = {
  APP_STORE: APP_STORE_STOREFRONTS,
  GOOGLE_PLAY: GOOGLE_PLAY_STOREFRONTS,
};

describe.each(['APP_STORE', 'GOOGLE_PLAY'] as const)(
  '%s market size',
  (store) => {
    const factors = Object.entries(MARKET_SIZE[store]);

    it('measures every market against the United States', () => {
      expect(marketSize(store, 'us')).toBe(1);
    });

    it('holds positive finite factors only', () => {
      expect(
        factors.filter(
          ([, factor]) => !(Number.isFinite(factor) && factor > 0),
        ),
      ).toEqual([]);
    });

    it('holds storefronts of its own store only', () => {
      expect(
        factors.filter(([country]) => !STOREFRONTS[store].includes(country)),
      ).toEqual([]);
    });

    it('answers null for a market without a factor', () => {
      expect(marketSize(store, 'zz')).toBeNull();
      expect(marketSize(store, 'constructor')).toBeNull();
    });

    it.each([
      'gb',
      'de',
      'fr',
      'es',
      'it',
      'nl',
      'pl',
      'br',
      'mx',
      'jp',
      'kr',
      'in',
      'au',
      'ca',
    ])('has a factor for %s', (country) => {
      expect(marketSize(store, country)).not.toBeNull();
    });
  },
);

describe('market size', () => {
  it('has no Google Play factor for China', () => {
    expect(marketSize('GOOGLE_PLAY', 'cn')).toBeNull();
  });

  it('says which source it was built from and when', () => {
    expect(['A', 'B', 'C']).toContain(MARKET_SIZE_CAPTURED.option);
    expect(MARKET_SIZE_CAPTURED.retrievedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('names the months its mobile shares were averaged over', () => {
    const { from, to } = MARKET_SIZE_CAPTURED.mobileSharePeriod!;
    expect(from).toMatch(/^\d{4}-\d{2}$/);
    expect(to).toMatch(/^\d{4}-\d{2}$/);
    expect(from <= to).toBe(true);
  });
});
