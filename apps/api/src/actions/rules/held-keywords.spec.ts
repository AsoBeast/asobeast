import { TrackedKeywordItem } from '@asobeast/shared';
import type {
  ActionChangeEvent,
  ActionContextApp,
  ActionRankingDay,
  ActionVisibilityPoint,
} from '../action-context';
import { heldKey, heldKeywords } from './held-keywords';
import {
  actionContext,
  contextApp,
  trackedKeyword,
} from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const day = (offset: number): string =>
  new Date(NOW.getTime() - offset * 86_400_000).toISOString().slice(0, 10);

const keywords = (country: string): TrackedKeywordItem[] =>
  Array.from({ length: 5 }, (_, index) =>
    trackedKeyword({
      keywordId: `kw_${country}_${index + 1}`,
      text: `phrase ${index + 1}`,
      country,
    }),
  );

const visibility: ActionVisibilityPoint[] = Array.from(
  { length: 21 },
  (_, index) => {
    const offset = 20 - index;
    return { date: day(offset), visibility: offset >= 3 ? 40 : 37 };
  },
);

const ranking = (to: number): ActionRankingDay[] => [
  { date: day(9), position: 10 },
  { date: day(7), position: 10 },
  { date: day(0), position: to },
];

const fallen = new Set(['kw_us_1', 'kw_us_2', 'kw_us_3']);

const dropApp = (
  overrides: Partial<ActionContextApp> = {},
): ActionContextApp => {
  const tracked = [...keywords('us'), ...keywords('de')];
  return contextApp({
    trackedKeywords: tracked,
    keywordsByCountry: new Map([
      ['us', keywords('us')],
      ['de', keywords('de')],
    ]),
    visibilityByCountry: new Map([
      ['us', visibility],
      ['de', visibility.map((point) => ({ ...point, visibility: 40 }))],
    ]),
    rankingDaysByKeyword: new Map(
      tracked.map((keyword) => [
        keyword.keywordId,
        ranking(fallen.has(keyword.keywordId) ? 20 : 11),
      ]),
    ),
    ...overrides,
  });
};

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
