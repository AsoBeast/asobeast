import type { Metric, Ranking, TrackedRow } from './analytics.support';
import { DAY_MS } from './days';
import { compareRankings, ComparisonInput } from './rankings-comparison';

const FROM = new Date('2026-10-01T00:00:00.000Z');
const TO = new Date('2026-10-31T00:00:00.000Z');
const LONG_AGO = new Date('2026-01-01T00:00:00.000Z');
const shift = (date: Date, days: number) =>
  new Date(date.getTime() + days * DAY_MS);

const check = (date: Date, position: number | null, depth = 200): Ranking => ({
  position,
  depth,
  date,
  resultCount: null,
});

const row = (
  keywordId: string,
  rankings: Ranking[],
  options: { country?: string; metrics?: Metric[] } = {},
): TrackedRow => ({
  keywordId,
  source: 'MANUAL',
  relevance: null,
  keyword: {
    text: keywordId,
    country: options.country ?? 'us',
    metrics: options.metrics ?? [],
    rankings,
  },
});

const pairRow = (
  keywordId: string,
  from: number | null,
  to: number | null,
  options: { country?: string; metrics?: Metric[] } = {},
) => row(keywordId, [check(TO, to), check(FROM, from)], options);

const compare = (
  rows: TrackedRow[],
  overrides: Partial<ComparisonInput> = {},
) =>
  compareRankings({
    fromRows: rows,
    toRows: rows,
    trackedSince: new Map(rows.map((each) => [each.keywordId, LONG_AGO])),
    fromDay: FROM,
    toDay: TO,
    requested: { from: '2026-10-01', to: '2026-10-31' },
    ...overrides,
  });

const ids = (keywords: Array<{ keywordId: string }>) =>
  keywords.map((keyword) => keyword.keywordId);

describe('compareRankings', () => {
  it('compares the check of each day and counts each side', () => {
    const result = compare([
      pairRow('a', 4, 12),
      pairRow('b', 15, 3),
      pairRow('c', null, 8),
    ]);

    expect(result.from).toMatchObject({
      requested: '2026-10-01',
      day: '2026-10-01',
      distribution: {
        top1: 0,
        top3: 0,
        top10: 1,
        top50: 2,
        beyond: 0,
        unranked: 1,
      },
      ranked: 2,
      averagePosition: 9.5,
      keywords: 3,
      unchecked: 0,
    });
    expect(result.to).toMatchObject({
      requested: '2026-10-31',
      day: '2026-10-31',
      distribution: {
        top1: 0,
        top3: 1,
        top10: 2,
        top50: 3,
        beyond: 0,
        unranked: 0,
      },
      ranked: 3,
      averagePosition: 7.7,
      keywords: 3,
      unchecked: 0,
    });
    expect(result.newKeywords).toBe(0);
    expect(ids(result.enteredTopTen)).toEqual(['b', 'c']);
    expect(ids(result.leftTopTen)).toEqual(['a']);
    expect(ids(result.newlyRanked)).toEqual(['c']);
    expect(result.noLongerRanked).toEqual([]);
    expect(result.leftTopTen[0]).toEqual({
      keywordId: 'a',
      text: 'a',
      country: 'us',
      from: 4,
      fromDepth: 200,
      fromResultCount: null,
      to: 12,
      toDepth: 200,
      toResultCount: null,
      isNew: false,
    });
  });

  it('lists a keyword that stopped ranking', () => {
    const result = compare([pairRow('a', 30, null), pairRow('b', 5, null)]);

    expect(ids(result.noLongerRanked)).toEqual(['b', 'a']);
    expect(ids(result.leftTopTen)).toEqual(['b']);
    expect(result.to.averagePosition).toBeNull();
  });

  it('reads the day after, then the day before, on the from side', () => {
    const rows = [
      row('after', [
        check(TO, 2),
        check(shift(FROM, 1), 7),
        check(shift(FROM, -1), 9),
      ]),
      row('before', [check(TO, 2), check(shift(FROM, -1), 9)]),
    ];

    const result = compare(rows);

    expect(result.from.unchecked).toBe(0);
    expect(result.enteredTopTen).toEqual([]);
    expect(result.from.averagePosition).toBe(8);
  });

  it('reads the day before on the to side, never the day after', () => {
    const rows = [
      row('before', [check(shift(TO, -1), 3), check(FROM, 20)]),
      row('after', [check(shift(TO, 1), 3), check(FROM, 20)]),
    ];

    const result = compare(rows);

    expect(result.to.unchecked).toBe(1);
    expect(ids(result.enteredTopTen)).toEqual(['before']);
  });

  it('counts the keywords each side read from a nearby day', () => {
    const rows = [
      pairRow('exact', 4, 4),
      row('after', [check(TO, 2), check(shift(FROM, 1), 7)]),
      row('before', [check(shift(TO, -1), 2), check(shift(FROM, -1), 9)]),
      row('missing', [check(shift(TO, 1), 3), check(FROM, 20)]),
    ];

    const result = compare(rows);

    expect(result.from.nearbyChecks).toBe(2);
    expect(result.to.nearbyChecks).toBe(1);
    expect(result.to.unchecked).toBe(1);
  });

  it('labels a keyword tracked after the from day as new and counts it on the to side only', () => {
    const rows = [pairRow('old', 4, 4), row('fresh', [check(TO, 6)])];

    const result = compare(rows, {
      trackedSince: new Map([
        ['old', LONG_AGO],
        ['fresh', shift(FROM, 1)],
      ]),
    });

    expect(result.newKeywords).toBe(1);
    expect(result.from.keywords).toBe(1);
    expect(result.from.unchecked).toBe(0);
    expect(result.to.keywords).toBe(2);
    expect(result.enteredTopTen).toEqual([
      {
        keywordId: 'fresh',
        text: 'fresh',
        country: 'us',
        from: null,
        fromDepth: null,
        fromResultCount: null,
        to: 6,
        toDepth: 200,
        toResultCount: null,
        isNew: true,
      },
    ]);
    expect(ids(result.newlyRanked)).toEqual(['fresh']);
  });

  it('labels a keyword tracked and first checked the day after from as new', () => {
    const rows = [
      pairRow('old', 4, 4),
      row('fresh', [check(TO, 7), check(shift(FROM, 1), 7)]),
    ];

    const result = compare(rows, {
      trackedSince: new Map([
        ['old', LONG_AGO],
        ['fresh', shift(FROM, 1.25)],
      ]),
    });

    expect(result.newKeywords).toBe(1);
    expect(result.from).toMatchObject({ keywords: 1, unchecked: 0 });
    expect(result.to.keywords).toBe(2);
    expect(result.enteredTopTen).toEqual([
      expect.objectContaining({
        keywordId: 'fresh',
        from: null,
        fromDepth: null,
        to: 7,
        isNew: true,
      }),
    ]);
    expect(ids(result.newlyRanked)).toEqual(['fresh']);
  });

  it('leaves a new keyword out of the from side visibility', () => {
    const metrics: Metric[] = [{ traffic: 30, difficulty: 10, date: FROM }];
    const rows = [
      pairRow('old', 1, 1, { metrics }),
      row('fresh', [check(TO, 1)], {
        metrics: [{ traffic: 90, difficulty: 10, date: FROM }],
      }),
    ];

    const result = compare(rows, {
      trackedSince: new Map([
        ['old', LONG_AGO],
        ['fresh', shift(FROM, 3)],
      ]),
    });

    expect(result.from.visibility).toBe(100);
    expect(result.to.visibility).toBe(100);
  });

  it('keeps a keyword tracked during the from day out of the new ones', () => {
    const result = compare([row('same-day', [check(TO, 6)])], {
      trackedSince: new Map([['same-day', shift(FROM, 0.5)]]),
    });

    expect(result.newKeywords).toBe(0);
    expect(result.from.unchecked).toBe(1);
  });

  it('compares a keyword tracked again with its old checks', () => {
    const result = compare([pairRow('again', 40, 6)], {
      trackedSince: new Map([['again', shift(FROM, 10)]]),
    });

    expect(result.newKeywords).toBe(0);
    expect(result.enteredTopTen.map((keyword) => keyword.isNew)).toEqual([
      false,
    ]);
    expect(result.enteredTopTen[0].from).toBe(40);
  });

  it('compares a keyword tracked again the day after from with its check of the day before', () => {
    const result = compare(
      [
        row(
          'again',
          [check(TO, 6), check(shift(FROM, 1), 50), check(shift(FROM, -1), 1)],
          { metrics: [{ traffic: 30, difficulty: 10, date: LONG_AGO }] },
        ),
      ],
      { trackedSince: new Map([['again', shift(FROM, 1.25)]]) },
    );

    expect(result.newKeywords).toBe(0);
    expect(result.from).toMatchObject({
      keywords: 1,
      unchecked: 0,
      averagePosition: 1,
      visibility: 100,
    });
    expect(result.enteredTopTen).toEqual([]);
  });

  it('leaves a keyword tracked after the to day out of both days', () => {
    const rows = [
      pairRow('old', 4, 4),
      row('later', []),
      row('again', [check(TO, 3), check(FROM, 40)]),
    ];

    const result = compare(rows, {
      trackedSince: new Map([
        ['old', LONG_AGO],
        ['later', shift(TO, 1.25)],
        ['again', shift(TO, 1.25)],
      ]),
    });

    expect(result.to).toMatchObject({ keywords: 2, unchecked: 0 });
    expect(result.from).toMatchObject({ keywords: 2, unchecked: 0 });
    expect(result.newKeywords).toBe(0);
    expect(ids(result.enteredTopTen)).toEqual(['again']);
  });

  it('keeps a keyword tracked after the to day on a day it has a check', () => {
    const result = compare(
      [pairRow('old', 4, 4), row('again', [check(FROM, 9)])],
      {
        trackedSince: new Map([
          ['old', LONG_AGO],
          ['again', shift(TO, 1.25)],
        ]),
      },
    );

    expect(result.from).toMatchObject({ keywords: 2, unchecked: 0 });
    expect(result.to).toMatchObject({ keywords: 1, unchecked: 0 });
    expect(result.newKeywords).toBe(0);
  });

  it('counts a keyword without a check near a day as unchecked and lists it nowhere', () => {
    const rows = [
      row('gap-from', [check(TO, 3), check(shift(FROM, -5), 40)]),
      row('gap-to', [check(shift(TO, -5), 3), check(FROM, 40)]),
    ];

    const result = compare(rows);

    expect(result.from.unchecked).toBe(1);
    expect(result.to.unchecked).toBe(1);
    expect(result.from.distribution.unranked).toBe(0);
    expect(result.to.distribution.unranked).toBe(0);
    expect(result.from.ranked).toBe(1);
    expect(result.to.ranked).toBe(1);
    expect(result.enteredTopTen).toEqual([]);
    expect(result.leftTopTen).toEqual([]);
    expect(result.newlyRanked).toEqual([]);
    expect(result.noLongerRanked).toEqual([]);
  });

  it("leaves a keyword without a check near a day out of that day's visibility", () => {
    const metrics: Metric[] = [{ traffic: 30, difficulty: 10, date: FROM }];
    const rows = [
      pairRow('checked', 1, 1, { metrics }),
      row('gap-from', [check(TO, 1), check(shift(FROM, -5), 1)], { metrics }),
      row('gap-to', [check(shift(TO, -5), 1), check(FROM, 1)], { metrics }),
    ];

    const result = compare(rows);

    expect(result.from).toMatchObject({ unchecked: 1, visibility: 100 });
    expect(result.to).toMatchObject({ unchecked: 1, visibility: 100 });
  });

  it('reads one day for both sides when they resolve to the same day', () => {
    const rows = [
      row('a', [check(TO, 4), check(shift(TO, 1), 1)]),
      row('b', [check(shift(TO, -1), 30)]),
    ];

    const result = compare(rows, {
      fromDay: TO,
      requested: { from: '2026-10-31', to: '2026-10-31' },
    });

    expect({ ...result.from, requested: '' }).toEqual({
      ...result.to,
      requested: '',
    });
    expect(result.from.ranked).toBe(2);
    expect(result.enteredTopTen).toEqual([]);
    expect(result.leftTopTen).toEqual([]);
    expect(result.newlyRanked).toEqual([]);
    expect(result.noLongerRanked).toEqual([]);
  });

  it('answers nothing ranked from a missing from day', () => {
    const rows = [row('old', [check(TO, 4)]), row('fresh', [check(TO, 8)])];

    const result = compare(rows, {
      fromDay: null,
      trackedSince: new Map([
        ['old', LONG_AGO],
        ['fresh', shift(FROM, 2)],
      ]),
    });

    expect(result.from).toEqual({
      requested: '2026-10-01',
      day: null,
      distribution: {
        top1: 0,
        top3: 0,
        top10: 0,
        top50: 0,
        beyond: 0,
        unranked: 0,
      },
      ranked: 0,
      visibility: 0,
      averagePosition: null,
      keywords: 1,
      unchecked: 1,
      nearbyChecks: 0,
    });
    expect(result.newKeywords).toBe(1);
    expect(ids(result.enteredTopTen)).toEqual(['fresh']);
  });

  it('answers nothing checked on a missing to day', () => {
    const result = compare([pairRow('a', 4, 4)], { toDay: null });

    expect(result.to).toMatchObject({ day: null, unchecked: 1, ranked: 0 });
    expect(result.to.visibility).toBe(0);
    expect(result.leftTopTen).toEqual([]);
  });

  it('orders each list by position, then text, then country', () => {
    const rows = [
      pairRow('beta', null, 5, { country: 'us' }),
      pairRow('alpha', null, 5, { country: 'us' }),
      pairRow('alpha', null, 5, { country: 'de' }),
      pairRow('zeta', null, 2, { country: 'us' }),
    ].map((each, index) => ({ ...each, keywordId: `kw_${index}` }));

    const result = compare(rows);

    expect(
      result.newlyRanked.map((keyword) => `${keyword.text}/${keyword.country}`),
    ).toEqual(['zeta/us', 'alpha/de', 'alpha/us', 'beta/us']);
  });

  it('reads a non positive stored position as not ranked', () => {
    const result = compare([pairRow('zero', 0, 3)]);

    expect(ids(result.newlyRanked)).toEqual(['zero']);
    expect(result.newlyRanked[0].from).toBeNull();
    expect(result.from.ranked).toBe(0);
  });

  it("weighs visibility with the popularity of each side's day", () => {
    const metrics: Metric[] = [
      { traffic: 60, difficulty: 10, date: TO },
      { traffic: 10, difficulty: 10, date: FROM },
    ];
    const rows = [
      pairRow('moving', 1, 1, { metrics }),
      pairRow('steady', null, null, {
        metrics: [{ traffic: 30, difficulty: 10, date: FROM }],
      }),
    ];

    const result = compare(rows);

    expect(result.from.visibility).toBe(25);
    expect(result.to.visibility).toBe(66.7);
  });
});
