import { TrackedKeywordItem } from '@asobeast/shared';
import { OPPORTUNITY_MIN_RELEVANCE } from '../../scoring/opportunity';

export const OVERTAKE_MIN_VOLUME = 20;
export const OVERTAKE_MIN_RELEVANCE = OPPORTUNITY_MIN_RELEVANCE;
export const OVERTAKE_YOUR_POSITION_MAX = 20;

export interface OwnCheck {
  keywordId: string;
  position: number | null;
}

export const overtakeQualifies = (
  keyword: TrackedKeywordItem,
  home: string,
): boolean =>
  keyword.active &&
  keyword.country === home &&
  (keyword.volume ?? 0) >= OVERTAKE_MIN_VOLUME &&
  keyword.relevance !== null &&
  keyword.relevance >= OVERTAKE_MIN_RELEVANCE;

export const overtakable = (position: number | null): boolean =>
  position !== null && position <= OVERTAKE_YOUR_POSITION_MAX;

export function overtakeKeywordIds(
  home: string,
  tracked: readonly TrackedKeywordItem[],
  checks: readonly OwnCheck[],
): string[] {
  const ranked = new Set(
    checks
      .filter((check) => overtakable(check.position))
      .map((check) => check.keywordId),
  );
  return tracked
    .filter(
      (keyword) =>
        overtakeQualifies(keyword, home) && ranked.has(keyword.keywordId),
    )
    .map((keyword) => keyword.keywordId);
}
