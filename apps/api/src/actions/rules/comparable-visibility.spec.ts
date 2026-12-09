import { TrackedKeywordItem, visibility } from '@asobeast/shared';
import {
  COMPARABLE_MIN_KEYWORDS,
  comparableVisibility,
  steadyVisibility,
} from './comparable-visibility';
import {
  keywordRows,
  rankedSeries,
  trackedFrom,
  type RankedPositions,
} from './rule-context.fixture';

const FROM = '2026-07-01';
const DATES = [1, 2, 3, 4, 5, 6].map(
  (day) => `2026-07-${String(day).padStart(2, '0')}`,
);
const BEFORE = DATES.slice(0, 3);
const AFTER = DATES.slice(3);

const repeat = <T>(value: T, count: number): T[] =>
  Array.from({ length: count }, () => value);

const STEADY = keywordRows('kw_old', 10, repeat(1, 6));
const NEW_UNRANKED = keywordRows('kw_new', 10, trackedFrom(6, 3));

const compare = (
  positions: RankedPositions,
  keyword?: (keywordId: string) => Partial<TrackedKeywordItem>,
) => {
  const series = rankedSeries('us', positions, FROM, keyword);
  return comparableVisibility(
    series.keywordsByCountry.get('us') ?? [],
    series.rankingDaysByKeyword,
    BEFORE,
    AFTER,
  );
};

describe('comparableVisibility', () => {
  it('leaves keywords tracked after the first side out of the comparison', () => {
    expect(compare({ ...STEADY, ...NEW_UNRANKED })).toEqual({
      before: 100,
      after: 100,
      keywords: 10,
    });
  });

  it('reports a real fall of the keywords checked on both sides', () => {
    expect(
      compare(keywordRows('kw', 10, [...repeat(1, 3), ...repeat(10, 3)])),
    ).toEqual({
      before: 100,
      after: visibility(repeat({ traffic: null, position: 10 }, 10)),
      keywords: 10,
    });
  });

  it('keeps a keyword that stopped ranking in the panel', () => {
    const comparison = compare({
      ...keywordRows('kw', 3, repeat(1, 6)),
      kw_gone: [...repeat(1, 3), ...repeat(null, 3)],
    });

    expect(comparison).toEqual({ before: 100, after: 75, keywords: 4 });
  });

  it('leaves a keyword with no row after the change out of the panel', () => {
    const comparison = compare({
      ...keywordRows('kw', 3, repeat(1, 6)),
      kw_paused: [2, 2, 2],
    });

    expect(comparison).toEqual({ before: 100, after: 100, keywords: 3 });
  });

  it('reads a heavy keyword missing recent checks as unchanged', () => {
    const comparison = compare(
      {
        kw_heavy: [1, 1, 1, 1, undefined, undefined],
        ...keywordRows('kw_light', 4, repeat(null, 6)),
      },
      (keywordId) => ({ traffic: keywordId === 'kw_heavy' ? 60 : 10 }),
    );

    expect(comparison).toEqual({ before: 60, after: 60, keywords: 5 });
  });

  it('reads keywords tracked inside the first side as no fall', () => {
    const comparison = compare({
      ...STEADY,
      ...keywordRows('kw_new', 10, trackedFrom(6, 2)),
    });

    expect(comparison).toEqual({ before: 50, after: 50, keywords: 20 });
  });

  it('reads a keyword paused inside a side as no gain', () => {
    const comparison = compare({
      ...keywordRows('kw', 3, repeat(1, 6)),
      kw_paused: [10, 10, 10, 10, undefined, undefined],
    });

    expect(comparison?.after).toBe(comparison?.before);
  });

  it('still reports a real fall on a keyword with a missing check', () => {
    const comparison = compare({
      ...keywordRows('kw', 3, repeat(1, 6)),
      kw_fall: [1, 1, 1, 10, undefined, 10],
    });

    expect(comparison?.before).toBe(100);
    expect(comparison?.after).toBe(
      visibility([
        ...repeat({ traffic: null, position: 1 }, 3),
        { traffic: null, position: 10 },
      ]),
    );
  });

  it('weighs an unscored keyword as unscored traffic and answers 0 without traffic', () => {
    expect(
      compare(
        {
          ...keywordRows('kw', 2, repeat(1, 6)),
          kw_unscored: repeat(null, 6),
        },
        (keywordId) => ({ traffic: keywordId === 'kw_unscored' ? null : 1 }),
      ),
    ).toEqual({ before: 66.7, after: 66.7, keywords: 3 });
    expect(
      compare(keywordRows('kw', 3, repeat(1, 6)), () => ({ traffic: 0 })),
    ).toEqual({ before: 0, after: 0, keywords: 3 });
  });

  it(`compares exactly ${COMPARABLE_MIN_KEYWORDS} keywords`, () => {
    expect(
      compare(keywordRows('kw', COMPARABLE_MIN_KEYWORDS, repeat(1, 6))),
    ).toEqual({ before: 100, after: 100, keywords: COMPARABLE_MIN_KEYWORDS });
  });

  it(`compares nothing under ${COMPARABLE_MIN_KEYWORDS} keywords`, () => {
    expect(
      compare(keywordRows('kw', COMPARABLE_MIN_KEYWORDS - 1, repeat(1, 6))),
    ).toBeNull();
  });

  it('compares nothing when a side has no checked day', () => {
    const series = rankedSeries('us', keywordRows('kw', 5, repeat(1, 3)), FROM);

    expect(
      comparableVisibility(
        series.keywordsByCountry.get('us') ?? [],
        series.rankingDaysByKeyword,
        BEFORE,
        AFTER,
      ),
    ).toBeNull();
  });
});

describe('steadyVisibility', () => {
  const steady = (positions: RankedPositions) => {
    const series = rankedSeries('us', positions, FROM);
    return (
      steadyVisibility(
        series.keywordsByCountry.get('us') ?? [],
        series.rankingDaysByKeyword,
        DATES,
      )?.visibility ?? null
    );
  };

  it('counts only the days the panel was checked', () => {
    const series = rankedSeries(
      'us',
      {
        ...keywordRows('kw', 3, [1, undefined, undefined, undefined, 1, 1]),
        ...keywordRows('kw_other', 3, [1, 1, 1, 1, 1, undefined]),
      },
      FROM,
    );

    expect(
      steadyVisibility(
        series.keywordsByCountry.get('us') ?? [],
        series.rankingDaysByKeyword,
        DATES,
      ),
    ).toEqual({ visibility: 100, days: 3 });
  });

  it('counts only keywords checked on the first and the last day', () => {
    expect(steady({ ...STEADY, ...NEW_UNRANKED })).toBe(100);
  });

  it('averages each day over the panel', () => {
    expect(steady(keywordRows('kw', 4, [1, 1, 1, null, null, null]))).toBe(50);
  });

  it('reads a keyword missing days inside the window as its own average', () => {
    expect(
      steady({
        ...keywordRows('kw', 3, repeat(1, 6)),
        kw_low: [10, undefined, undefined, undefined, undefined, 10],
      }),
    ).toBe(
      visibility([
        ...repeat({ traffic: null, position: 1 }, 3),
        { traffic: null, position: 10 },
      ]),
    );
  });

  it('leaves a keyword missing the last day out', () => {
    expect(
      steady({
        ...keywordRows('kw', 3, repeat(1, 6)),
        kw_low: [10, 10, 10, 10, 10, undefined],
      }),
    ).toBe(100);
  });

  it(`answers nothing under ${COMPARABLE_MIN_KEYWORDS} keywords`, () => {
    expect(
      steady(keywordRows('kw', COMPARABLE_MIN_KEYWORDS - 1, repeat(1, 6))),
    ).toBeNull();
  });

  it('answers nothing without dates', () => {
    const series = rankedSeries('us', STEADY, FROM);

    expect(
      steadyVisibility(
        series.keywordsByCountry.get('us') ?? [],
        series.rankingDaysByKeyword,
        [],
      ),
    ).toBeNull();
  });
});
