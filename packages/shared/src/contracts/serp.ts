import type { ChartMovement } from './charts';
import type { KeywordBreakdownSegment } from './keyword-breakdown';
import type { KeywordScope } from './keywords';

export const SERP_TITLE_MATCHES = [
  'phrase',
  'words',
  'partial',
  'none',
] as const;
export type SerpTitleMatch = (typeof SERP_TITLE_MATCHES)[number];

export const SERP_KEYWORD_PLACEMENTS = [
  'title',
  'subtitle',
  'both',
  'split',
  'none',
] as const;
export type SerpKeywordPlacement = (typeof SERP_KEYWORD_PLACEMENTS)[number];

export interface SerpEntryItem {
  position: number;
  storeAppId: string;
  title: string;
  developer: string | null;
  ratingAvg: number | null;
  ratingCount: number | null;
  appId: string | null;
  isCompetitor: boolean;
  iconUrl?: string | null;
  titleMatch?: SerpTitleMatch;
  titleSegments?: KeywordBreakdownSegment[];
  subtitle?: string | null;
  subtitleSegments?: KeywordBreakdownSegment[];
  shortDescription?: string;
  shortDescriptionSegments?: KeywordBreakdownSegment[];
  shortDescriptionSeenOn?: string;
  placement?: SerpKeywordPlacement;
  previous?: number | null;
  delta?: number | null;
  movement?: ChartMovement;
}

export interface SerpExitItem {
  previous: number;
  storeAppId: string;
  title: string;
  developer: string | null;
  iconUrl: string | null;
  appId: string | null;
  isCompetitor: boolean;
}

export interface SerpSnapshot {
  keywordId: string;
  text: string;
  date: string | null;
  entries: SerpEntryItem[];
  comparedTo?: string | null;
  exits?: SerpExitItem[];
  dates?: string[];
}

export interface CompetitorDiscoveryItem {
  storeAppId: string;
  title: string;
  developer: string | null;
  iconUrl?: string | null;
  ratingAvg: number | null;
  ratingCount: number | null;
  appearances: number;
  keywordCount: number;
  bestPosition: number;
  avgPosition: number;
  keywords: string[];
}

export interface CompetitorDiscovery {
  windowDays: number;
  items: CompetitorDiscoveryItem[];
}

export interface SerpMoverItem {
  date: string;
  keywordId: string;
  text: string;
  position: number;
  storeAppId: string;
  title: string;
  appId: string | null;
  isCompetitor: boolean;
}

export interface SerpMovers {
  windowDays: number;
  items: SerpMoverItem[];
}

export interface SerpEntrant {
  position: number;
  storeAppId: string;
  title: string;
  appId: string | null;
  isCompetitor: boolean;
}

export interface SerpEntrantPayload {
  event: 'serp.entrant';
  occurredAt: string;
  keyword: KeywordScope;
  date: string;
  entrants: SerpEntrant[];
}
