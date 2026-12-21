import { addUtcDays } from '@asobeast/shared';
import { newestPerDay } from '../analytics/days';
import { medianOf } from '../common/statistics';

export const COMPETITOR_RATING_SPIKE_MIN = 20;
export const COMPETITOR_RATING_SPIKE_FACTOR = 3;
export const COMPETITOR_RATING_SPIKE_BASELINE_DAYS = 28;
export const COMPETITOR_RATING_SPIKE_MIN_HISTORY_DAYS = 14;

export type DailyCounts = ReadonlyMap<string, number>;

export interface RatingCountRow {
  ratingCount: number | null;
  capturedAt: Date;
}

export interface RatingSpike {
  date: string;
  added: number;
  usual: number;
}

export function dailyRatingCounts(
  rows: readonly RatingCountRow[],
): DailyCounts {
  return new Map(
    newestPerDay(rows).flatMap(([day, row]) =>
      row.ratingCount === null ? [] : [[day, row.ratingCount] as const],
    ),
  );
}

export const ratingSpikeHistoryFrom = (day: string): string =>
  addUtcDays(day, -(COMPETITOR_RATING_SPIKE_BASELINE_DAYS + 1));

const baselineDays = (day: string): string[] =>
  Array.from({ length: COMPETITOR_RATING_SPIKE_BASELINE_DAYS }, (_, back) =>
    addUtcDays(day, -(back + 1)),
  );

function gainsBefore(counts: DailyCounts, day: string): number[] {
  return baselineDays(day).flatMap((baselineDay) => {
    const count = counts.get(baselineDay);
    const before = counts.get(addUtcDays(baselineDay, -1));
    return count === undefined || before === undefined
      ? []
      : [Math.max(0, count - before)];
  });
}

function highestBefore(counts: DailyCounts, day: string): number {
  return Math.max(
    ...baselineDays(day).flatMap((baselineDay) => {
      const count = counts.get(baselineDay);
      return count === undefined ? [] : [count];
    }),
  );
}

export function judgeRatingSpike(
  counts: DailyCounts,
  day: string,
): RatingSpike | null {
  const count = counts.get(day);
  if (count === undefined || !counts.has(addUtcDays(day, -1))) return null;
  const gains = gainsBefore(counts, day);
  if (gains.length < COMPETITOR_RATING_SPIKE_MIN_HISTORY_DAYS) return null;
  const added = count - highestBefore(counts, day);
  const usual = medianOf(gains);
  const spikes =
    added >= COMPETITOR_RATING_SPIKE_MIN &&
    added >= COMPETITOR_RATING_SPIKE_FACTOR * usual &&
    added > Math.max(...gains);
  return spikes ? { date: day, added, usual } : null;
}

export function newestRatingSpike(
  counts: DailyCounts,
  since: string,
  today: string,
): RatingSpike | null {
  return judgeRatingSpike(counts, today) ?? judgeRatingSpike(counts, since);
}
