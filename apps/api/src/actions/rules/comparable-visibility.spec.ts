import { TrackedKeywordItem, visibility } from '@asobeast/shared';
import {
  COMPARABLE_MIN_KEYWORDS,
  comparableVisibility,
  excludedTrafficShare,
  panelVisibilityPoints,
  STEADY_EDGE_DAYS,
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
        ...keywordRows('kw_other', 3, [
          1,
          1,
          1,
          undefined,
          undefined,
          undefined,
        ]),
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

  const withLow = visibility([
    ...repeat({ traffic: null, position: 1 }, 3),
    { traffic: null, position: 10 },
  ]);

  it('reads three dates at each edge', () => {
    expect(STEADY_EDGE_DAYS).toBe(3);
  });

  it('keeps a keyword missing only the last date', () => {
    expect(
      steady({
        ...keywordRows('kw', 3, repeat(1, 6)),
        kw_low: [10, 10, 10, 10, 10, undefined],
      }),
    ).toBe(withLow);
  });

  it('keeps a keyword missing only the first date', () => {
    expect(
      steady({
        ...keywordRows('kw', 3, repeat(1, 6)),
        kw_low: [undefined, 10, 10, 10, 10, 10],
      }),
    ).toBe(withLow);
  });

  it('leaves a keyword missing the whole last edge out', () => {
    expect(
      steady({
        ...keywordRows('kw', 3, repeat(1, 6)),
        kw_low: [10, 10, 10, undefined, undefined, undefined],
      }),
    ).toBe(100);
  });

  it('uses every date when there are fewer than three', () => {
    const series = rankedSeries('us', keywordRows('kw', 3, [1, 1]), FROM);

    expect(
      steadyVisibility(
        series.keywordsByCountry.get('us') ?? [],
        series.rankingDaysByKeyword,
        DATES.slice(0, 2),
      ),
    ).toEqual({ visibility: 100, days: 2 });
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

describe('excludedTrafficShare', () => {
  const share = (
    positions: RankedPositions,
    keyword?: (keywordId: string) => Partial<TrackedKeywordItem>,
    dates: readonly string[] = DATES,
  ) => {
    const series = rankedSeries('us', positions, FROM, keyword);
    return excludedTrafficShare(
      series.keywordsByCountry.get('us') ?? [],
      series.rankingDaysByKeyword,
      dates,
    );
  };
  const steadyThree = keywordRows('kw', 3, repeat(1, 6));
  const gone = [1, 1, 1, undefined, undefined, undefined];

  it('is zero when every keyword is on both edges', () => {
    expect(share(keywordRows('kw', 4, repeat(1, 6)))).toBe(0);
  });

  it('counts a keyword that was checked early and not late', () => {
    expect(
      share({ ...steadyThree, kw_gone: gone }, (keywordId) => ({
        traffic: keywordId === 'kw_gone' ? 3 : 1,
      })),
    ).toBe(0.5);
  });

  it('keeps a keyword whose last check fell on the second edge', () => {
    expect(
      share({ ...steadyThree, kw_part: [1, 1, 1, 1, undefined, undefined] }),
    ).toBe(0);
  });

  it('does not count a keyword tracked inside the window', () => {
    expect(
      share({ ...steadyThree, ...keywordRows('kw_new', 3, trackedFrom(6, 4)) }),
    ).toBe(0);
  });

  it('does not count a paused keyword', () => {
    expect(
      share({ ...steadyThree, kw_off: gone }, (keywordId) =>
        keywordId === 'kw_off' ? { active: false } : {},
      ),
    ).toBe(0);
  });

  it('answers zero without dates', () => {
    expect(share({ ...steadyThree, kw_gone: gone }, undefined, [])).toBe(0);
  });
});

describe('panelVisibilityPoints', () => {
  const points = (
    positions: RankedPositions,
    dates = DATES,
    keyword?: (keywordId: string) => Partial<TrackedKeywordItem>,
  ) => {
    const series = rankedSeries('us', positions, FROM, keyword);
    return panelVisibilityPoints(
      series.keywordsByCountry.get('us') ?? [],
      series.rankingDaysByKeyword,
      dates,
    );
  };

  it('averages each date over the panel keywords checked that date', () => {
    const answered = points({
      ...keywordRows('kw', 3, repeat(1, 6)),
      kw_late: [10, 10, 10, 1, 10, 10],
    });

    expect(answered[3]).toEqual({ date: DATES[3], visibility: 100 });
    expect(answered[4]).toEqual({
      date: DATES[4],
      visibility: visibility([
        ...repeat({ traffic: null, position: 1 }, 3),
        { traffic: null, position: 10 },
      ]),
    });
  });

  it('reads the last check for a panel keyword that missed a date', () => {
    const answered = points({
      ...keywordRows('kw', 3, repeat(1, 6)),
      kw_miss: [10, 10, 10, 10, undefined, 10],
    });

    expect(answered[4]).toEqual({
      date: DATES[4],
      visibility: visibility([
        ...repeat({ traffic: null, position: 1 }, 3),
        { traffic: null, position: 10 },
      ]),
    });
  });

  it('reads every panel keyword on every date after its first check', () => {
    const mixed = visibility([
      { traffic: 100, position: 1 },
      { traffic: 100, position: 50 },
    ]);
    const answered = points(
      {
        kw_top: [1, 1, undefined, undefined, 1, 1],
        kw_low: repeat(50, 6),
      },
      DATES,
      () => ({ traffic: 100 }),
    );

    expect(answered.map((point) => point.visibility)).toEqual(repeat(mixed, 6));
  });

  it('leaves a date out until every panel keyword was checked', () => {
    const answered = points(
      {
        kw_top: repeat(1, 6),
        kw_late: [undefined, undefined, 50, 50, 50, 50],
      },
      DATES,
      () => ({ traffic: 100 }),
    );

    expect(answered).toEqual(
      DATES.slice(2).map((date) => ({
        date,
        visibility: visibility([
          { traffic: 100, position: 1 },
          { traffic: 100, position: 50 },
        ]),
      })),
    );
  });

  it('leaves a date out before any panel keyword was checked', () => {
    const answered = points(keywordRows('kw', 3, [undefined, 1, 1, 1, 1, 1]));

    expect(answered.map((point) => point.date)).toEqual(DATES.slice(1));
  });

  it('uses the edge tolerance', () => {
    expect(
      points({ kw_edge: [10, 10, 10, 10, 10, undefined] }).map(
        (point) => point.visibility,
      ),
    ).toEqual(repeat(visibility([{ traffic: null, position: 10 }]), 6));
    expect(
      points({
        kw_steady: repeat(1, 6),
        kw_gone: [10, 10, 10, undefined, undefined, undefined],
      }).map((point) => point.visibility),
    ).toEqual(repeat(100, 6));
  });

  it('answers nothing without dates', () => {
    expect(points(keywordRows('kw', 3, repeat(1, 6)), [])).toEqual([]);
  });

  it('answers a panel of one keyword', () => {
    expect(points({ kw_one: repeat(1, 6) })).toEqual(
      DATES.map((date) => ({ date, visibility: 100 })),
    );
  });
});
