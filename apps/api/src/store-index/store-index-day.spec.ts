import { IndexDayInput, KeywordPair, indexDay } from './store-index-day';

const BOTTOM_SWAP = 0.004783;
const NEW_AT_TEN = 0.038742;

const calm: readonly number[] = [
  ...Array<number>(14).fill(0),
  ...Array<number>(2).fill(BOTTOM_SWAP),
  ...Array<number>(4).fill(NEW_AT_TEN),
];

const idOf = (keyword: number): string =>
  `k${String(keyword).padStart(2, '0')}`;

const listOf = (keyword: number): string[] =>
  'abcdefghij'.split('').map((letter) => `${idOf(keyword)}-${letter}`);

const swapBottom = (list: readonly string[]): string[] => [
  ...list.slice(0, -2),
  list[list.length - 1],
  list[list.length - 2],
];

const pair = (
  yesterday: readonly string[],
  today: readonly string[],
  overrides: Partial<KeywordPair> = {},
): KeywordPair => ({
  yesterday,
  today,
  baseline: calm,
  inherited: false,
  gapHours: 24,
  ...overrides,
});

const calmPair = (keyword: number): KeywordPair =>
  pair(listOf(keyword), swapBottom(listOf(keyword)));

const keywords = (count: number, from = 0): number[] =>
  Array.from({ length: count }, (_, index) => from + index);

const day = (
  pairs: readonly KeywordPair[],
  overrides: Partial<IndexDayInput> = {},
): IndexDayInput => ({
  expected: pairs.length,
  checked: pairs.length,
  sourceChanged: false,
  pairs,
  ...overrides,
});

const withOwnAtThree = (keyword: number): string[] => {
  const list = listOf(keyword);
  return [...list.slice(0, 2), 'own', ...list.slice(3)];
};

const ownLeaves = (keyword: number): KeywordPair => {
  const yesterday = withOwnAtThree(keyword);
  return pair(yesterday, [
    ...yesterday.filter((app) => app !== 'own'),
    `${idOf(keyword)}-n`,
  ]);
};

const ownStays = (keyword: number): KeywordPair => {
  const yesterday = withOwnAtThree(keyword);
  return pair(yesterday, swapBottom(yesterday));
};

describe('indexDay', () => {
  it('scores a calm day as zero', () => {
    expect(indexDay(day(keywords(30).map(calmPair)))).toEqual({
      value: 0,
      shareAbove80: 0,
      leadingAppShare: null,
      valueWithoutLeadingApp: 0,
      sourceShift: null,
      meanDistance: 0.48,
      medianGapHours: 24,
      expected: 30,
      checked: 30,
      scored: 30,
      shortLists: 0,
      baselined: 30,
      inherited: 0,
      skipped: null,
    });
  });

  it('counts a broad wave across many apps', () => {
    const waved = keywords(15).map((keyword) =>
      pair(listOf(keyword), [
        `${idOf(keyword)}-z`,
        ...listOf(keyword).slice(0, 9),
      ]),
    );
    const figures = indexDay(
      day([...waved, ...keywords(15, 15).map(calmPair)]),
    );
    expect(figures).toMatchObject({
      value: 50,
      leadingAppShare: 6.67,
      valueWithoutLeadingApp: 50,
    });
  });

  it('reads one app falling as concentrated', () => {
    const figures = indexDay(
      day([...keywords(15).map(ownLeaves), ...keywords(15, 15).map(ownStays)]),
    );
    expect(figures).toMatchObject({
      value: 50,
      leadingAppShare: 100,
      valueWithoutLeadingApp: 0,
    });
  });

  it('keeps judging a five app list once the leading app is removed', () => {
    const fiveOf = (keyword: number): string[] => {
      const list = listOf(keyword);
      return [list[0], list[1], 'own', list[3], list[4]];
    };
    const fell = keywords(15).map((keyword) =>
      pair(fiveOf(keyword), [
        ...fiveOf(keyword).filter((app) => app !== 'own'),
        `${idOf(keyword)}-n`,
      ]),
    );
    const stayed = keywords(15, 15).map((keyword) =>
      pair(fiveOf(keyword), fiveOf(keyword)),
    );
    expect(indexDay(day([...fell, ...stayed]))).toMatchObject({
      value: 50,
      leadingAppShare: 100,
      valueWithoutLeadingApp: 0,
    });
  });

  it('counts a move past the eightieth percentile on its own', () => {
    const restless = pair(
      listOf(20),
      [listOf(20)[1], listOf(20)[0], ...listOf(20).slice(2)],
      {
        baseline: [
          ...Array<number>(15).fill(0),
          0.05,
          ...Array<number>(4).fill(0.2),
        ],
      },
    );
    expect(
      indexDay(day([...keywords(20).map(calmPair), restless])),
    ).toMatchObject({ shareAbove80: 4.76, value: 0 });
  });

  it('counts the keywords whose baseline was inherited', () => {
    const pairs = keywords(30).map((keyword) => ({
      ...calmPair(keyword),
      inherited: keyword < 12,
    }));
    expect(indexDay(day(pairs))).toMatchObject({ inherited: 12, value: 0 });
  });

  it('reports how far a calm source change moved the results', () => {
    expect(
      indexDay(day(keywords(30).map(calmPair), { sourceChanged: true })),
    ).toMatchObject({
      skipped: 'source-change',
      sourceShift: 0,
      value: null,
      shareAbove80: null,
      leadingAppShare: null,
      valueWithoutLeadingApp: null,
      meanDistance: 0.48,
    });
  });

  it('reports how far a reordering source change moved the results', () => {
    const reversed = keywords(30).map((keyword) =>
      pair(listOf(keyword), [...listOf(keyword)].reverse()),
    );
    expect(indexDay(day(reversed, { sourceChanged: true }))).toMatchObject({
      skipped: 'source-change',
      sourceShift: 100,
      value: null,
    });
  });

  it('leaves the source shift empty when nothing has a baseline', () => {
    const fresh = keywords(30).map((keyword) => ({
      ...calmPair(keyword),
      baseline: [],
    }));
    expect(indexDay(day(fresh, { sourceChanged: true }))).toMatchObject({
      skipped: 'source-change',
      sourceShift: null,
    });
  });

  it('skips a partial day and keeps its counts', () => {
    expect(
      indexDay(day(keywords(30).map(calmPair), { expected: 100, checked: 89 })),
    ).toMatchObject({
      skipped: 'partial',
      value: null,
      shareAbove80: null,
      leadingAppShare: null,
      valueWithoutLeadingApp: null,
      sourceShift: null,
      expected: 100,
      checked: 89,
      scored: 30,
      baselined: 30,
      meanDistance: 0.48,
    });
  });

  it('scores a day checked at exactly ninety percent', () => {
    expect(
      indexDay(day(keywords(30).map(calmPair), { expected: 100, checked: 90 })),
    ).toMatchObject({ skipped: null, value: 0 });
  });

  it('skips a day nothing was expected on', () => {
    expect(indexDay(day([], { expected: 0, checked: 0 }))).toMatchObject({
      skipped: 'partial',
      scored: 0,
      meanDistance: null,
      medianGapHours: null,
    });
  });

  it('skips a thin day', () => {
    expect(indexDay(day(keywords(19).map(calmPair)))).toMatchObject({
      skipped: 'thin',
      baselined: 19,
      value: null,
    });
  });

  it('scores a keyword with a short history without baselining it', () => {
    const young = { ...calmPair(30), baseline: calm.slice(0, 13) };
    expect(indexDay(day([...keywords(30).map(calmPair), young]))).toMatchObject(
      { scored: 31, baselined: 30 },
    );
  });

  it('leaves a short list out of the scored keywords', () => {
    const short = pair(listOf(30), listOf(30).slice(0, 4));
    expect(indexDay(day([...keywords(30).map(calmPair), short]))).toMatchObject(
      { shortLists: 1, scored: 30 },
    );
  });

  it('takes the median gap between the two captures', () => {
    const pairs = [20, 24, 30].map((gapHours, keyword) => ({
      ...calmPair(keyword),
      gapHours,
    }));
    expect(indexDay(day(pairs)).medianGapHours).toBe(24);
  });

  it('lets the smaller app id lead a tie', () => {
    const entered = (keyword: number, app: string): KeywordPair =>
      pair(listOf(keyword), [app, ...listOf(keyword).slice(0, 9)]);
    const pushed = (keyword: number, app: string): KeywordPair => {
      const list = listOf(keyword);
      return pair(list, [app, list[9], ...list.slice(0, 8)]);
    };
    const figures = indexDay(
      day([
        entered(0, 'x1'),
        entered(1, 'x1'),
        pushed(2, 'x2'),
        pushed(3, 'x2'),
        ...keywords(26, 4).map(calmPair),
      ]),
    );
    expect(figures).toMatchObject({
      value: 13.33,
      leadingAppShare: 50,
      valueWithoutLeadingApp: 6.67,
    });
  });

  it('names no leading app when the moved keywords only reordered', () => {
    const swapped = keywords(15).map((keyword) =>
      pair(listOf(keyword), [
        listOf(keyword)[1],
        listOf(keyword)[0],
        ...listOf(keyword).slice(2),
      ]),
    );
    expect(
      indexDay(day([...swapped, ...keywords(15, 15).map(calmPair)])),
    ).toMatchObject({
      value: 50,
      leadingAppShare: 0,
      valueWithoutLeadingApp: 50,
    });
  });
});
