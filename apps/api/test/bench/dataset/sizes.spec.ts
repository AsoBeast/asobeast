import { Store } from '@prisma/client';
import { DEFAULT_WORKSPACE_ID } from '../../../src/common/tenancy/default-workspace';
import {
  BENCH_SIZES,
  baseShape,
  parseBenchSize,
  parseStatsMode,
  shapeOf,
} from './sizes';

describe('benchmark dataset sizes', () => {
  it.each(BENCH_SIZES)(
    'gives %s one operator workspace that is the default workspace',
    (size) => {
      const operators = shapeOf(size).workspaces.filter(
        (w) => w.persona === 'operator',
      );
      expect(operators.map((w) => w.id)).toEqual([DEFAULT_WORKSPACE_ID]);
    },
  );

  it('gives the typical persona to light workspace 0', () => {
    expect(
      shapeOf('M').workspaces.find((w) => w.persona === 'typical')?.id,
    ).toBe('bench-M-w0');
  });

  it('spreads light history between 30 and 365 days at M and L', () => {
    const days = shapeOf('L')
      .workspaces.filter((w) => w.apps.every((app) => app.pooled))
      .flatMap((w) => w.apps.map((a) => a.historyDays));
    expect(Math.min(...days)).toBeGreaterThanOrEqual(30);
    expect(Math.max(...days)).toBeLessThanOrEqual(365);
    expect(new Set(days).size).toBeGreaterThan(100);
  });

  it.each(['M', 'L'] as const)(
    'gives %s a portfolio workspace of a dozen apps on both stores with full histories',
    (size) => {
      const { workspaces } = shapeOf(size);
      const portfolio = workspaces.at(-1);

      expect(portfolio).toMatchObject({
        id: `bench-${size}-portfolio`,
        persona: 'portfolio',
      });
      const apps = portfolio?.apps ?? [];
      expect(apps).toHaveLength(12);
      expect(new Set(apps.map((app) => app.store))).toEqual(
        new Set([Store.APP_STORE, Store.GOOGLE_PLAY]),
      );
      for (const app of apps) {
        const keywords = app.markets.length * app.keywordsPerMarket;
        expect(keywords).toBeGreaterThanOrEqual(200);
        expect(app).toMatchObject({ historyDays: 366, pooled: false });
      }
    },
  );

  it('leaves the portfolio out of S', () => {
    expect(
      shapeOf('S').workspaces.filter((w) => w.persona === 'portfolio'),
    ).toEqual([]);
  });

  it('gives S an operator Play app and a second App Store market', () => {
    const [appStore, play] = shapeOf('S').workspaces[0].apps;
    expect(appStore).toMatchObject({
      key: 'bench-S-op-a0',
      store: Store.APP_STORE,
      markets: ['us', 'gb'],
    });
    expect(play).toMatchObject({
      key: 'bench-S-op-a1',
      store: Store.GOOGLE_PLAY,
      markets: ['us'],
    });
  });

  it('keeps the base shape apart from every size', () => {
    const base = baseShape();
    expect(base).toMatchObject({
      label: 'base',
      globals: false,
      chartCountries: [],
    });
    expect(base.workspaces.map((w) => w.id)).toEqual(['bench-base-w0']);
    const baseKeys = base.workspaces.flatMap((w) => [
      w.id,
      ...w.apps.map((a) => a.key),
    ]);
    for (const size of BENCH_SIZES) {
      const keys = new Set(
        shapeOf(size).workspaces.flatMap((w) => [
          w.id,
          ...w.apps.map((a) => a.key),
        ]),
      );
      expect(baseKeys.filter((k) => keys.has(k))).toEqual([]);
    }
  });

  it('matches the README table', () => {
    expect(shapeOf('S').workspaces).toHaveLength(2);
    expect(shapeOf('M').workspaces).toHaveLength(11);
    expect(shapeOf('L').workspaces).toHaveLength(402);
    const heavy = shapeOf('L').workspaces[0].apps[0];
    expect(heavy).toMatchObject({
      store: Store.GOOGLE_PLAY,
      markets: ['us', 'gb', 'de'],
      keywordsPerMarket: 1000,
      competitors: 24,
      historyDays: 366,
    });
  });

  it('keeps the App Store app as a0 and the Play app as a1 at every size', () => {
    for (const size of BENCH_SIZES) {
      const apps = shapeOf(size).workspaces[0].apps;
      expect(apps.find((a) => a.store === Store.APP_STORE)?.key).toBe(
        `bench-${size}-op-a0`,
      );
      expect(apps.find((a) => a.store === Store.GOOGLE_PLAY)?.key).toBe(
        `bench-${size}-op-a1`,
      );
    }
  });

  it('refuses an unknown size', () => {
    expect(() => parseBenchSize('XL')).toThrow(
      'BENCH_SIZE must be one of S, M, L',
    );
    expect(parseBenchSize(undefined)).toBe('S');
  });

  it('defaults to stale statistics', () => {
    expect(parseStatsMode(undefined)).toBe('stale');
    expect(() => parseStatsMode('warm')).toThrow(
      'BENCH_STATS must be stale or fresh',
    );
  });
});
