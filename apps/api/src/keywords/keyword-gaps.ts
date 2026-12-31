import { KeywordComparisonRow } from '@asobeast/shared';
import type { LatestChecks } from './latest-checks';

const GAP_COMPETITOR_TOP = 10;
const GAP_PRIMARY_WORSE_THAN = 30;

export function isGap(
  you: number | null,
  positions: Record<string, number | null>,
): boolean {
  const primaryWeak = you === null || you > GAP_PRIMARY_WORSE_THAN;
  if (!primaryWeak) {
    return false;
  }
  return Object.values(positions).some(
    (position) => position !== null && position <= GAP_COMPETITOR_TOP,
  );
}

export function sortComparison(
  rows: KeywordComparisonRow[],
): KeywordComparisonRow[] {
  return [...rows].sort((a, b) => {
    if (a.gap !== b.gap) {
      return a.gap ? -1 : 1;
    }
    return (b.traffic ?? 0) - (a.traffic ?? 0);
  });
}

export function uncheckedApps(
  latest: LatestChecks,
  appIds: readonly string[],
  keywordId: string,
): string[] {
  return appIds.filter((appId) => !latest.get(appId)?.has(keywordId));
}
