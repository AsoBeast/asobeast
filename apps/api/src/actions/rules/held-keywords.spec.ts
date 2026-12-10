import type { ActionChangeEvent, ActionContextApp } from '../action-context';
import { heldKey, heldKeywords } from './held-keywords';
import {
  actionContext,
  contextApp,
  rankedMarkets,
  rankedSeries,
  trackedKeyword,
} from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const day = (offset: number): string =>
  new Date(NOW.getTime() - offset * 86_400_000).toISOString().slice(0, 10);

const fallen = new Set(['kw_us_1', 'kw_us_2', 'kw_us_3']);

const marketSeries = (country: string) =>
  rankedSeries(
    country,
    Object.fromEntries(
      Array.from({ length: 5 }, (_, index) => {
        const keywordId = `kw_${country}_${index + 1}`;
        return [
          keywordId,
          Array.from({ length: 21 }, (_, position) =>
            20 - position < 3 && fallen.has(keywordId) ? 20 : 10,
          ),
        ];
      }),
    ),
    day(20),
    (keywordId) => ({ text: `phrase ${keywordId.split('_').at(-1)}` }),
  );

const dropApp = (overrides: Partial<ActionContextApp> = {}): ActionContextApp =>
  contextApp({
    ...rankedMarkets(marketSeries('us'), marketSeries('de')),
    ...overrides,
  });

const titleChange: ActionChangeEvent = {
  field: 'title',
  capturedAt: new Date(`${day(4)}T03:00:00.000Z`),
};

describe('heldKeywords', () => {
  it('holds a volatile keyword', () => {
    const app = contextApp({
      trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
      volatilityByKeyword: new Map([['kw_1', 60]]),
    });

    expect(heldKeywords(actionContext([app]), NOW)).toEqual(
      new Map([[heldKey('app_1', 'us', 'kw_1'), 'serp.hold_volatile']]),
    );
  });

  it('holds nothing below the volatility threshold', () => {
    const app = contextApp({
      trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
      volatilityByKeyword: new Map([['kw_1', 44]]),
    });

    expect(heldKeywords(actionContext([app]), NOW).size).toBe(0);
  });

  it('holds a keyword an unexplained drop names', () => {
    const held = heldKeywords(actionContext([dropApp()]), NOW);

    expect([...held]).toEqual(
      [...fallen].map((keywordId) => [
        heldKey('app_1', 'us', keywordId),
        'rank.investigate_unexplained_drop',
      ]),
    );
  });

  it('a withheld unexplained drop holds nothing', () => {
    const app = dropApp({ changeEvents: [titleChange] });

    expect(heldKeywords(actionContext([app]), NOW).size).toBe(0);
  });

  describe('across a store search change', () => {
    const changed = (app: ActionContextApp) =>
      actionContext([app], {
        searchRevisionChanges: new Map([['APP_STORE', [NOW]]]),
      });

    it('holds nothing for an unexplained drop the search change holds', () => {
      expect(heldKeywords(changed(dropApp()), NOW).size).toBe(0);
    });

    it('holds nothing for a volatility the search change holds', () => {
      const app = contextApp({
        trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
        volatilityByKeyword: new Map([['kw_1', 60]]),
      });

      expect(heldKeywords(changed(app), NOW).size).toBe(0);
    });

    it('still holds a keyword of the other store', () => {
      const app = contextApp({
        store: 'GOOGLE_PLAY',
        trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
        volatilityByKeyword: new Map([['kw_1', 60]]),
      });

      expect(heldKeywords(changed(app), NOW).size).toBe(1);
    });
  });

  it('names the volatile hold when both apply', () => {
    const app = dropApp({
      volatilityByKeyword: new Map([['kw_us_1', 60]]),
    });

    expect(
      heldKeywords(actionContext([app]), NOW).get(
        heldKey('app_1', 'us', 'kw_us_1'),
      ),
    ).toBe('serp.hold_volatile');
  });
});
