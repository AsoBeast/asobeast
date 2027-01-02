/**
 * @asobeast/shared
 *
 * Design rule: this package is runtime agnostic and dependency light. It holds
 * contract types shared between the API and the web app, the `Store` union, the
 * store URL parser (Phase 2), normalization helpers and constants. It must never
 * import Nest, Next or Prisma — nothing runtime specific may leak in here.
 */

export const STORES = ['APP_STORE', 'GOOGLE_PLAY'] as const;
export type Store = (typeof STORES)[number];

/** Stores actively scraped in this version. */
export const SUPPORTED_STORES: readonly Store[] = ['APP_STORE', 'GOOGLE_PLAY'];

export const KEYWORD_SUGGESTION_STRATEGIES = [
  'metadata',
  'search',
  'similar',
  'developer',
  'competitors',
  'seasonal',
  'reviews',
  'competitorSearch',
] as const;
export type KeywordSuggestionStrategy =
  (typeof KEYWORD_SUGGESTION_STRATEGIES)[number];

export const STORE_SUGGESTION_STRATEGIES = [
  'search',
  'similar',
  'developer',
  'competitorSearch',
] as const satisfies readonly KeywordSuggestionStrategy[];
export type StoreSuggestionStrategy =
  (typeof STORE_SUGGESTION_STRATEGIES)[number];

export function isStoreSuggestionStrategy(
  value: string,
): value is StoreSuggestionStrategy {
  return (STORE_SUGGESTION_STRATEGIES as readonly string[]).includes(value);
}

export const KEYWORD_BUCKETS = [
  'primary',
  'secondary',
  'longtail',
  'aspirational',
] as const;
export type KeywordBucket = (typeof KEYWORD_BUCKETS)[number];

export const KEYWORD_BUCKET_TARGETS: Record<
  KeywordBucket,
  { min: number; max: number }
> = {
  primary: { min: 3, max: 5 },
  secondary: { min: 5, max: 10 },
  longtail: { min: 10, max: 20 },
  aspirational: { min: 3, max: 5 },
};

export const KEYWORD_SORTS = [
  'opportunity',
  'traffic',
  'difficulty',
  'position',
  'volatility',
  'added',
  'competitors',
] as const;
export type KeywordSort = (typeof KEYWORD_SORTS)[number];

export const KEYWORD_SOURCES = [
  'TITLE',
  'SUBTITLE',
  'DESCRIPTION',
  'KEYWORD_FIELD',
  'SUGGESTED',
  'MANUAL',
  'COMPETITOR',
] as const;
export type KeywordSource = (typeof KEYWORD_SOURCES)[number];

export const SCORING_SOURCES = [
  'APPLE_SUGGEST_SEARCH',
  'GOOGLE_PLAY_PREFIX_SEARCH',
  'APPLE_SUGGEST_REACH',
  'GOOGLE_PLAY_SUGGEST_REACH',
  'APPLE_ADS_POPULARITY',
  'APPLE_SEARCH_SIGNALS',
] as const;
export type ScoringSource = (typeof SCORING_SOURCES)[number];

export const SCORING_CONFIDENCES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type ScoringConfidence = (typeof SCORING_CONFIDENCES)[number];

export const OFFICIAL_POPULARITY_STATES = [
  'listed',
  'floor',
  'absent',
] as const;
export type OfficialPopularityState =
  (typeof OFFICIAL_POPULARITY_STATES)[number];

export const SERP_FLAGS = [
  'brand',
  'weak_leader',
  'small_serp',
  'padded',
] as const;
export type SerpFlag = (typeof SERP_FLAGS)[number];

export const SUGGEST_REACH_STATUSES = [
  'hit',
  'listed',
  'absent',
  'unavailable',
] as const;
export type SuggestReachStatus = (typeof SUGGEST_REACH_STATUSES)[number];

export const isScoringSource = (value: unknown): value is ScoringSource =>
  typeof value === 'string' &&
  SCORING_SOURCES.some((source) => source === value);

export const isScoringConfidence = (
  value: unknown,
): value is ScoringConfidence =>
  typeof value === 'string' &&
  SCORING_CONFIDENCES.some((confidence) => confidence === value);

export const isOfficialPopularityState = (
  value: unknown,
): value is OfficialPopularityState =>
  typeof value === 'string' &&
  OFFICIAL_POPULARITY_STATES.some((state) => state === value);

export const isFloorAnswer = (
  state: OfficialPopularityState | null | undefined,
): boolean => state === 'floor' || state === 'absent';

export const DEFAULT_COUNTRY = 'us';

export const SERP_DEPTH = 10;
export const SERP_CAPTURE_DEPTH = 50;

export * from './query-bounds';
export * from './storefronts';
export * from './url-parser';
export * from './contracts';
export * from './text';
export * from './text-scripts';
export * from './listing-segments';
export * from './input-length';
export * from './release-notes';
export * from './aso';
export * from './rank';
export * from './utc-days';
export * from './utc-format';
export * from './time-zone';
export * from './time-zones';
export * from './iso-date';
export * from './review-scores';
export * from './rating-drop';
export * from './audit-baseline';
export * from './webhook-channel';
export * from './auth';
export * from './brand';
export * from './trusted-proxy';
export * from './locale';
export * from './loopback';
export * from './request-body';
export * from './keyword-turns';
export * from './url-credentials';
export { readsInAnotherScript } from './scripts';
