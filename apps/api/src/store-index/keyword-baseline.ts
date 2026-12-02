import { MIN_BASELINE_DAYS, MOVED_MARGIN } from './store-index-method';

export interface KeywordBaseline {
  p80: number;
  p90: number;
}

const nearestRank = (sorted: readonly number[], percentile: number): number =>
  sorted[Math.ceil((percentile * sorted.length) / 100) - 1];

export function keywordBaseline(
  distances: readonly number[],
): KeywordBaseline | null {
  if (distances.length < MIN_BASELINE_DAYS) return null;
  const sorted = [...distances].sort((a, b) => a - b);
  return { p80: nearestRank(sorted, 80), p90: nearestRank(sorted, 90) };
}

export const isMoved = (distance: number, threshold: number): boolean =>
  distance > threshold + MOVED_MARGIN;
