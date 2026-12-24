import { OfficialPopularityListing, Store } from '@asobeast/shared';

import { SuggestReach } from './suggest-reach';

export { toDifficulty100, toVolume } from '@asobeast/shared';
export { clamp, linear, logScale } from './curves';

export interface OfficialContext {
  week: string;
  floor: number;
  lastAboveFloor: OfficialPopularityListing | null;
}

export type OfficialPopularity = (
  { value: number } | { absentBelow: number }
) & {
  context?: OfficialContext;
};

export interface SerpApp {
  storeAppId?: string;
  title: string;
  developer?: string;
  website?: string;
  ratingCount?: number;
  ratingAvg?: number;
  daysSinceUpdate?: number;
  daysSinceRelease?: number;
  installs?: number;
}

export interface KeywordStats {
  store: Store;
  keywordText: string;
  resultCount: number;
  top10: SerpApp[];
  competitors?: SerpApp[];
  top30TitleMatchCount: number;
  suggest: SuggestReach;
  continuations?: number;
  official?: OfficialPopularity;
}
