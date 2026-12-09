import { RATING_STARS, RatingCounts, RatingsPoint } from '@asobeast/shared';
import { ratingCountsOf } from '../store-providers/raw-facts';
import { newestPerDay } from './days';

export interface RatingSnapshotRow {
  ratingAvg: number | null;
  ratingCount: number | null;
  ratingHistogram: unknown;
  capturedAt: Date;
}

const STAR_TOTAL_TOLERANCE_PERCENT = 2;
const PERCENT = 100;

export function consistentStarCounts(
  counts: RatingCounts | null,
  ratingCount: number | null,
): RatingCounts | null {
  if (!counts || !ratingCount) {
    return null;
  }
  const total = RATING_STARS.reduce((sum, star) => sum + counts[star], 0);
  return total > 0 &&
    Math.abs(total - ratingCount) * PERCENT <=
      ratingCount * STAR_TOTAL_TOLERANCE_PERCENT
    ? counts
    : null;
}

export function collapseRatings(rows: RatingSnapshotRow[]): RatingsPoint[] {
  return newestPerDay(rows).map(([date, row]) => {
    const starCounts = consistentStarCounts(
      ratingCountsOf(row.ratingHistogram),
      row.ratingCount,
    );
    return {
      date,
      ratingAvg: row.ratingAvg,
      ratingCount: row.ratingCount,
      ...(starCounts ? { starCounts } : {}),
    };
  });
}
