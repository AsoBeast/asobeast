import { SERP_DEPTH } from '@asobeast/shared';

export const STORE_INDEX_METHOD = 'rbo90-top10-v1';
export const RBO_PERSISTENCE = 0.9;
export const INDEX_DEPTH = SERP_DEPTH;
export const MIN_LIST_LENGTH = 5;
export const BASELINE_DAYS = 28;
export const MIN_BASELINE_DAYS = 14;
export const MOVED_MARGIN = 0.02;
export const MIN_BASELINED_KEYWORDS = 20;
export const MIN_COVERAGE = 0.9;
export const STORE_INDEX_SKIPS = ['source-change', 'partial', 'thin'] as const;
export type StoreIndexSkip = (typeof STORE_INDEX_SKIPS)[number];
