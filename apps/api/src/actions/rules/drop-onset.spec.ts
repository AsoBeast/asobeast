import {
  dropConfirmed,
  dropOnset,
  keywordsFallConfirmed,
  keywordsOnset,
} from './drop-onset';
import { REGRESSION_RECOVERY_TOLERANCE } from './rank-investigate-drop';
import {
  rankedSeries,
  RankedPositions,
  RankedSeries,
} from './rule-context.fixture';

const FROM = '2026-07-15';
const DAYS = 14;

const dateAt = (index: number): string =>
  new Date(Date.parse(`${FROM}T00:00:00.000Z`) + index * 86_400_000)
    .toISOString()
    .slice(0, 10);

const ALL_DATES = Array.from({ length: DAYS }, (_, index) => dateAt(index));
const BEFORE = ALL_DATES.slice(0, 3);
const LATER = ALL_DATES.slice(3);

const row = (
  low: readonly number[],
  high = 2,
  fallen = 30,
): (number | undefined)[] =>
  ALL_DATES.map((_, index) => (low.includes(index) ? fallen : high));

const fromIndex = (index: number): number[] =>
  Array.from({ length: DAYS - index }, (_, offset) => index + offset);

const inputOf = (positions: RankedPositions, minDrop: number) => {
  const series = rankedSeries('us', positions, FROM);
  return {
    keywords: series.trackedKeywords,
    rankingDays: series.rankingDaysByKeyword,
    beforeDates: BEFORE,
    laterDates: LATER,
    threshold: 5,
    minKeywords: 3,
    minDrop,
    recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
  };
};

const onsetOf = (positions: RankedPositions, minDrop = 5): string | null =>
  dropOnset(inputOf(positions, minDrop))?.day ?? null;

const four = (
  positions: readonly (number | null | undefined)[],
): RankedPositions => ({
  kw_1: positions,
  kw_2: positions,
  kw_3: positions,
  kw_4: positions,
});

describe('dropOnset', () => {
  it('gives the first day of a fall that lasts', () => {
    expect(onsetOf(four(row(fromIndex(10))))).toBe(dateAt(10));
  });

  it('gives nothing for a dip that recovered', () => {
    expect(onsetOf(four(row([4, 5])))).toBeNull();
  });

  it('gives the later fall after a dip that recovered', () => {
    expect(onsetOf(four(row([4, 5, ...fromIndex(9)])))).toBe(dateAt(9));
  });

  it('keeps the run through a day with no check', () => {
    const positions = row(fromIndex(8));
    positions[10] = undefined;
    expect(onsetOf(four(positions))).toBe(dateAt(8));
  });

  it('keeps the run through a day a fallen keyword was not checked', () => {
    const fallen = row(fromIndex(8));
    fallen[10] = undefined;
    const steady = row([]);
    expect(
      onsetOf({ kw_1: fallen, kw_2: steady, kw_3: steady, kw_4: steady }),
    ).toBe(dateAt(8));
  });

  it('finds the fall in a market with a keyword paused after the days before', () => {
    const series = rankedSeries(
      'us',
      {
        ...four(row(fromIndex(8))),
        kw_paused: ALL_DATES.map((_, index) => (index < 5 ? 2 : undefined)),
      },
      FROM,
      (keywordId) => ({ active: keywordId !== 'kw_paused' }),
    );
    expect(
      dropOnset({
        keywords: series.trackedKeywords,
        rankingDays: series.rankingDaysByKeyword,
        beforeDates: BEFORE,
        laterDates: LATER,
        threshold: 5,
        minKeywords: 3,
        minDrop: 5,
        recoveryTolerance: REGRESSION_RECOVERY_TOLERANCE,
      })?.day,
    ).toBe(dateAt(8));
  });

  it('gives the latest date for a fall on the latest date only', () => {
    expect(onsetOf(four(row([DAYS - 1])))).toBe(dateAt(DAYS - 1));
  });

  it('gives nothing for a fall smaller than the minimum drop', () => {
    expect(onsetOf(four(row(fromIndex(8), 2, 3)), 15)).toBeNull();
  });

  it('keeps the first day of a drop through a day just under the minimum', () => {
    const fallen = row(fromIndex(8), 2, 3);
    const shallow = ALL_DATES.map((_, index) =>
      index === 10 ? 2 : fallen[index],
    );
    const steady = row([]);
    expect(
      onsetOf({ kw_1: fallen, kw_2: shallow, kw_3: steady, kw_4: steady }, 6),
    ).toBe(dateAt(8));
  });

  it('gives nothing when the latest date is back within the tolerance', () => {
    const positions = row(fromIndex(8));
    positions[DAYS - 1] = 2;
    expect(onsetOf(four(positions))).toBeNull();
  });
});

describe('dropOnset with unchecked days', () => {
  const unchecked = (
    positions: readonly (number | undefined)[],
    gap: readonly number[],
  ) =>
    positions.map((position, index) =>
      gap.includes(index) ? undefined : position,
    );
  const found = (positions: RankedPositions) =>
    dropOnset(inputOf(positions, 5));
  const steady = row([]);

  it('lets no paused keyword show the fall', () => {
    const input = inputOf(
      {
        kw_1: unchecked(row(fromIndex(4)), [4, 5, 6, 7]),
        kw_2: steady,
        kw_3: steady,
        kw_4: steady,
        kw_paused: ALL_DATES.map((_, index) => (index < 5 ? 2 : 60)),
      },
      5,
    );

    expect(
      dropOnset({
        ...input,
        keywords: input.keywords.map((keyword) => ({
          ...keyword,
          active: keyword.keywordId !== 'kw_paused',
        })),
      })?.day,
    ).toBe(dateAt(8));
  });

  it('gives one day for a fall every check shows', () => {
    expect(found(four(row(fromIndex(8))))).toEqual({
      mayStart: dateAt(8),
      day: dateAt(8),
    });
  });

  it('waits for a check to show a fall that may have started before it', () => {
    expect(found(four(unchecked(row(fromIndex(9)), [6, 7, 8])))).toEqual({
      mayStart: dateAt(6),
      day: dateAt(9),
    });
  });

  it('starts no fall while the checked keywords stand where they were', () => {
    expect(
      found({
        kw_1: unchecked(row(fromIndex(4)), [4, 5, 6, 7]),
        kw_2: steady,
        kw_3: steady,
        kw_4: steady,
      }),
    ).toEqual({ mayStart: dateAt(4), day: dateAt(8) });
  });

  it('starts with the keywords that fell though another came back later', () => {
    expect(
      found({
        kw_1: row(fromIndex(5)),
        kw_2: steady,
        kw_3: steady,
        kw_4: unchecked(steady, [4, 5, 6, 7, 8]),
      }),
    ).toEqual({ mayStart: dateAt(5), day: dateAt(5) });
  });

  it('reads a keyword that was never checked again at its last check', () => {
    expect(
      found({
        kw_1: row(fromIndex(5)),
        kw_2: steady,
        kw_3: steady,
        kw_4: unchecked(steady, fromIndex(3)),
      }),
    ).toEqual({ mayStart: dateAt(5), day: dateAt(5) });
  });

  it('gives nothing for a gap that ends in a recovery', () => {
    expect(found(four(unchecked(row([4]), [5, 6, 7])))).toBeNull();
  });

  it('gives nothing without a fall', () => {
    expect(found(four(unchecked(steady, [5, 6])))).toBeNull();
  });
});

const missedOnNewestDay = (checked: number): RankedPositions =>
  Object.fromEntries(
    Array.from({ length: 8 }, (_, index) => {
      const positions = row(fromIndex(DAYS - 2));
      if (index >= checked) positions[DAYS - 1] = undefined;
      return [`kw_${index + 1}`, positions];
    }),
  );

describe('dropConfirmed', () => {
  const [LOW, NEAR, HIGH] = [30, 3, 2];
  const confirmed = (...newest: number[]): boolean =>
    dropConfirmed(
      inputOf(
        four([
          ...Array.from({ length: DAYS - newest.length }, () => HIGH),
          ...newest,
        ]),
        20,
      ),
    );

  it('keeps a confirmed fall through a day the fallen keyword was not checked', () => {
    const fallen = row(fromIndex(DAYS - 3));
    fallen[DAYS - 1] = undefined;
    const steady = row([]);

    expect(
      dropConfirmed(
        inputOf({ kw_1: fallen, kw_2: steady, kw_3: steady, kw_4: steady }, 5),
      ),
    ).toBe(true);
  });

  it('needs more than half of the keywords on a day that missed some', () => {
    const confirmedWith = (checked: number): boolean =>
      dropConfirmed(inputOf(missedOnNewestDay(checked), 20));

    expect(confirmedWith(4)).toBe(false);
    expect(confirmedWith(5)).toBe(true);
  });

  it('needs a second low day', () => {
    expect(confirmed(LOW)).toBe(false);
    expect(confirmed(LOW, LOW)).toBe(true);
  });

  it('keeps a fall that hovers at the threshold for one day', () => {
    expect(confirmed(LOW, NEAR, LOW)).toBe(true);
    expect(confirmed(LOW, NEAR, NEAR, LOW)).toBe(false);
  });

  it('passes over days that checked only half of the keywords', () => {
    const thinDays = [DAYS - 3, DAYS - 2];
    const fallen = row(fromIndex(DAYS - 4));
    const missed = fallen.map((position, index) =>
      thinDays.includes(index) ? undefined : position,
    );

    expect(
      dropConfirmed(
        inputOf(
          Object.fromEntries(
            Array.from({ length: 8 }, (_, index) => [
              `kw_${index + 1}`,
              index < 4 ? fallen : missed,
            ]),
          ),
          5,
        ),
      ),
    ).toBe(true);
  });

  it('needs the newest day to be low, with no recovery between', () => {
    expect(confirmed(LOW, LOW, NEAR)).toBe(false);
    expect(confirmed(LOW, HIGH, LOW)).toBe(false);
  });
});

describe('keywordsOnset', () => {
  const onsetFor = (count: number): string | null => {
    const fallen = row(fromIndex(10), 20, 35);
    const steady = ALL_DATES.map(() => 20);
    const positions: RankedPositions = Object.fromEntries(
      Array.from({ length: 6 }, (_, index) => [
        `kw_${index + 1}`,
        index < count ? fallen : steady,
      ]),
    );
    const series = rankedSeries('us', positions, FROM);
    return keywordsOnset({
      keywords: series.trackedKeywords.slice(0, count),
      rankingDays: series.rankingDaysByKeyword,
      beforeDates: BEFORE,
      laterDates: LATER,
      threshold: 5,
      minKeywords: 3,
    });
  };

  it('finds the first day three keywords fell though visibility barely moved', () => {
    expect(onsetFor(3)).toBe(dateAt(10));
  });

  it('gives nothing for two keywords', () => {
    expect(onsetFor(2)).toBeNull();
  });

  const onsetOver = (
    positions: RankedPositions,
    edit?: (series: RankedSeries) => void,
  ) => {
    const series = rankedSeries('us', positions, FROM);
    edit?.(series);
    return keywordsOnset({
      keywords: series.trackedKeywords,
      rankingDays: series.rankingDaysByKeyword,
      beforeDates: BEFORE,
      laterDates: LATER,
      threshold: 5,
      minKeywords: 3,
    });
  };
  const fell = () => row(fromIndex(10), 20, 35);

  it('keeps the run through a day a fallen keyword was not checked', () => {
    const missed = fell();
    missed[12] = undefined;
    expect(
      onsetOver({
        kw_1: fell(),
        kw_2: fell(),
        kw_3: missed,
        kw_4: ALL_DATES.map(() => 20),
      }),
    ).toBe(dateAt(10));
  });

  it('reads the position before past a day the store listed no apps', () => {
    const emptied = fell();
    emptied[BEFORE.length - 1] = null;
    const listedNone = (series: RankedSeries) => {
      const days = series.rankingDaysByKeyword.get('kw_3') ?? [];
      series.rankingDaysByKeyword.set(
        'kw_3',
        days.map((day) =>
          day.position === null ? { ...day, resultCount: 0 } : day,
        ),
      );
    };
    expect(
      onsetOver({ kw_1: fell(), kw_2: fell(), kw_3: emptied }, listedNone),
    ).toBe(dateAt(10));
  });
});

describe('keywordsFallConfirmed', () => {
  it('never takes a search that listed no apps for the second day', () => {
    const series = rankedSeries(
      'us',
      four([...row([]).slice(0, DAYS - 2), null, 30]),
      FROM,
    );
    const confirmedOver = (resultCount: number | null): boolean =>
      keywordsFallConfirmed({
        keywords: series.trackedKeywords,
        market: series.trackedKeywords,
        rankingDays: new Map(
          [...series.rankingDaysByKeyword].map(([keywordId, days]) => [
            keywordId,
            days.map((day) =>
              day.position === null ? { ...day, resultCount } : day,
            ),
          ]),
        ),
        beforeDates: BEFORE,
        laterDates: LATER,
        threshold: 5,
        minKeywords: 3,
      });

    expect(confirmedOver(null)).toBe(true);
    expect(confirmedOver(0)).toBe(false);
  });

  it('needs more than half of the fallen keywords on a day that missed some', () => {
    const confirmedWith = (checked: number): boolean => {
      const series = rankedSeries('us', missedOnNewestDay(checked), FROM);
      return keywordsFallConfirmed({
        keywords: series.trackedKeywords,
        market: series.trackedKeywords,
        rankingDays: series.rankingDaysByKeyword,
        beforeDates: BEFORE,
        laterDates: LATER,
        threshold: 5,
        minKeywords: 3,
      });
    };

    expect(confirmedWith(3)).toBe(false);
    expect(confirmedWith(4)).toBe(false);
    expect(confirmedWith(5)).toBe(true);
  });

  it('needs half of the keywords down on either day to be down on both', () => {
    const confirmedWhenLastDayShows = (fallen: number): boolean => {
      const series = rankedSeries(
        'us',
        Object.fromEntries(
          Array.from({ length: fallen }, (_, index) => [
            `kw_${index + 1}`,
            row(index < 3 ? [DAYS - 2, DAYS - 1] : [DAYS - 1]),
          ]),
        ),
        FROM,
      );
      return keywordsFallConfirmed({
        keywords: series.trackedKeywords,
        market: series.trackedKeywords,
        rankingDays: series.rankingDaysByKeyword,
        beforeDates: BEFORE,
        laterDates: LATER,
        threshold: 5,
        minKeywords: 3,
      });
    };

    expect(confirmedWhenLastDayShows(6)).toBe(true);
    expect(confirmedWhenLastDayShows(7)).toBe(false);
  });

  it('reads a day between as a recovery only when it checked every fallen keyword', () => {
    const between = DAYS - 2;
    const fallen = row(fromIndex(DAYS - 3));
    const onDayBetween = (position: number | undefined) =>
      fallen.map((low, index) => (index === between ? position : low));
    const confirmedWith = (position: number | undefined): boolean => {
      const series = rankedSeries(
        'us',
        {
          ...four(fallen),
          kw_1: onDayBetween(position),
          kw_2: onDayBetween(2),
        },
        FROM,
      );
      return keywordsFallConfirmed({
        keywords: series.trackedKeywords,
        market: series.trackedKeywords,
        rankingDays: series.rankingDaysByKeyword,
        beforeDates: BEFORE,
        laterDates: LATER,
        threshold: 5,
        minKeywords: 3,
      });
    };

    expect(confirmedWith(undefined)).toBe(true);
    expect(confirmedWith(2)).toBe(false);
  });
});
