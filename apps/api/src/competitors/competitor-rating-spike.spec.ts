import { addUtcDays } from '@asobeast/shared';
import {
  COMPETITOR_RATING_SPIKE_BASELINE_DAYS,
  COMPETITOR_RATING_SPIKE_FACTOR,
  COMPETITOR_RATING_SPIKE_MIN,
  COMPETITOR_RATING_SPIKE_MIN_HISTORY_DAYS,
  dailyRatingCounts,
  judgeRatingSpike,
  newestRatingSpike,
  ratingSpikeHistoryFrom,
} from './competitor-rating-spike';

const START = '2026-11-01';

function history(start: string, counts: readonly (number | null)[]) {
  return new Map(
    counts.flatMap((count, index) =>
      count === null ? [] : [[addUtcDays(start, index), count] as const],
    ),
  );
}

function growth(from: number, gain: number, days: number): number[] {
  return Array.from({ length: days }, (_, index) => from + gain * index);
}

const lastOf = (counts: readonly (number | null)[]): string =>
  addUtcDays(START, counts.length - 1);

function judgeLast(counts: readonly (number | null)[]) {
  return judgeRatingSpike(history(START, counts), lastOf(counts));
}

function steadyThen(gain: number, added: number): number[] {
  const baseline = growth(1000, gain, 29);
  return [...baseline, baseline[baseline.length - 1] + added];
}

function weeklyStep(days: number): number[] {
  return Array.from(
    { length: days },
    (_, index) => 1000 + 40 * Math.floor(index / 7),
  );
}

describe('competitor rating spike thresholds', () => {
  it('pins the thresholds the guide quotes', () => {
    expect({
      min: COMPETITOR_RATING_SPIKE_MIN,
      factor: COMPETITOR_RATING_SPIKE_FACTOR,
      baselineDays: COMPETITOR_RATING_SPIKE_BASELINE_DAYS,
      minHistoryDays: COMPETITOR_RATING_SPIKE_MIN_HISTORY_DAYS,
    }).toEqual({ min: 20, factor: 3, baselineDays: 28, minHistoryDays: 14 });
  });
});

describe('ratingSpikeHistoryFrom', () => {
  it('reaches the day before the oldest baseline day', () => {
    expect(ratingSpikeHistoryFrom('2026-11-03')).toBe('2026-10-05');
  });
});

describe('judgeRatingSpike', () => {
  it('finds a spike at the floor', () => {
    const counts = steadyThen(5, 20);

    expect(judgeLast(counts)).toEqual({
      date: lastOf(counts),
      added: 20,
      usual: 5,
    });
  });

  it('ignores a day one rating under the floor', () => {
    expect(judgeLast(steadyThen(5, 19))).toBeNull();
  });

  it('needs three times the usual gain', () => {
    expect(judgeLast(steadyThen(10, 29))).toBeNull();
    expect(judgeLast(steadyThen(10, 30))).toMatchObject({
      added: 30,
      usual: 10,
    });
  });

  it('needs more than every gain of its baseline', () => {
    const baseline = weeklyStep(29);
    const last = baseline[baseline.length - 1];

    expect(judgeLast([...baseline, last + 40])).toBeNull();
    expect(judgeLast([...baseline, last + 41])).toMatchObject({
      added: 41,
      usual: 0,
    });
  });

  it('subtracts the highest earlier count, not the day before', () => {
    expect(judgeLast([...growth(1000, 1, 28), 990, 1030])).toBeNull();
  });

  it('clamps a falling count to no gain', () => {
    const counts = [1000];
    for (let day = 0; day < 28; day += 1) {
      counts.push(counts[counts.length - 1] + (day % 2 === 0 ? 4 : -2));
    }
    counts.push(counts[counts.length - 1] + 30);

    expect(judgeLast(counts)).toEqual({
      date: lastOf(counts),
      added: 28,
      usual: 2,
    });
  });

  it('leaves out a day whose day before has no count', () => {
    const baseline = growth(1000, 5, 29);

    expect(
      judgeLast([...baseline, null, baseline[baseline.length - 1] + 40]),
    ).toBeNull();
  });

  it('needs fourteen gains in its baseline', () => {
    const withGains = (gains: number) => {
      const run = growth(1000, 5, gains + 1);
      return [
        ...Array<null>(29 - run.length).fill(null),
        ...run,
        run[run.length - 1] + 30,
      ];
    };

    expect(judgeLast(withGains(13))).toBeNull();
    expect(judgeLast(withGains(14))).toMatchObject({ added: 30, usual: 5 });
  });

  it('answers null without a count on the day', () => {
    const counts = growth(1000, 5, 29);

    expect(
      judgeRatingSpike(history(START, counts), addUtcDays(START, 29)),
    ).toBeNull();
  });
});

describe('dailyRatingCounts', () => {
  it('keeps the newest capture of a day', () => {
    const counts = dailyRatingCounts([
      { ratingCount: 120, capturedAt: new Date('2026-12-08T20:00:00Z') },
      { ratingCount: 100, capturedAt: new Date('2026-12-08T10:00:00Z') },
    ]);

    expect(counts.get('2026-12-08')).toBe(120);
  });

  it('drops a day whose newest capture has no count', () => {
    const counts = dailyRatingCounts([
      { ratingCount: 100, capturedAt: new Date('2026-12-08T10:00:00Z') },
      { ratingCount: null, capturedAt: new Date('2026-12-08T20:00:00Z') },
    ]);

    expect(counts.has('2026-12-08')).toBe(false);
  });
});

describe('newestRatingSpike', () => {
  function sinceAndToday(counts: readonly number[]) {
    const today = lastOf(counts);
    return newestRatingSpike(
      history(START, counts),
      addUtcDays(today, -1),
      today,
    );
  }

  const baseline = growth(1000, 5, 29);
  const last = baseline[baseline.length - 1];

  it('answers the newest spike since yesterday', () => {
    expect(sinceAndToday([...baseline, last + 40, last + 140])).toMatchObject({
      date: addUtcDays(START, 30),
      added: 100,
    });
    expect(sinceAndToday([...baseline, last + 40, last + 45])).toMatchObject({
      date: addUtcDays(START, 29),
      added: 40,
    });
    expect(
      sinceAndToday([...baseline, last + 40, last + 45, last + 50]),
    ).toBeNull();
  });
});
