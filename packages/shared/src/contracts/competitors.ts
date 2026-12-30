export interface CompetitorMetadataRow {
  appId: string;
  name: string | null;
  isYou: boolean;
  title: string | null;
  titleChars: number;
  subtitle: string | null;
  subtitleChars: number;
  subtitleUnread?: boolean;
}

export const GAP_TOP = 30;
export const GAP_YOU_BELOW = 100;
export const WINNABLE_COMPETITOR_FROM = 11;
export const THREAT_WITHIN = 3;
export const THREAT_WINDOW_DAYS = 7;

export const COMPETITOR_THREAT_KINDS = ['closing', 'overtook'] as const;
export type CompetitorThreatKind = (typeof COMPETITOR_THREAT_KINDS)[number];

export interface CompetitorGapKeyword {
  keywordId: string;
  text: string;
  volume: number | null;
  difficulty: number | null;
  opportunity: number | null;
  yourPosition: number | null;
  bestCompetitorPosition: number | null;
  bestCompetitorId: string | null;
  gap: number | null;
  country?: string;
  lastCheckedOn?: string | null;
  threat?: CompetitorThreatKind;
  competitorDelta?: number | null;
  overtookOn?: string | null;
}

export interface CompetitorGapMarket {
  country: string;
  keywords: number;
  compared: number;
}

export interface CompetitorGapCoverage {
  competitors: number;
  delisted: number;
  markets: CompetitorGapMarket[];
}

export interface CompetitorGaps {
  theyRankYouDont: CompetitorGapKeyword[];
  youRankTheyDont: CompetitorGapKeyword[];
  outranked: CompetitorGapKeyword[];
  keywordGaps?: CompetitorGapKeyword[];
  winnable?: CompetitorGapKeyword[];
  threats?: CompetitorGapKeyword[];
  lead?: CompetitorGapKeyword[];
  coverage?: CompetitorGapCoverage;
}

export interface PositionMapPoint {
  appId: string;
  name: string | null;
  visibility: number;
  ratingAvg: number | null;
  isYou: boolean;
  checked?: boolean;
}

export interface CompetitorAnalysis {
  metadataComparison: CompetitorMetadataRow[];
  gaps: CompetitorGaps;
  positionMap: PositionMapPoint[];
}

export interface CompetitorAddRequest {
  url: string;
}

export interface ShelfPresencePage {
  appId: string;
  storeAppId: string;
  name: string | null;
  iconUrl: string | null;
  capturedOn: string | null;
  shelfSize: number | null;
  position: number | null;
  firstSeenOn: string | null;
  lastSeenOn: string | null;
}

export interface ShelfPresence {
  appId: string;
  country: string;
  asOf: string | null;
  pagesRead: number;
  onPages: number;
  pages: ShelfPresencePage[];
}

export const COMPETITOR_MOVE_KINDS = [
  'delisted',
  'version',
  'ratingSpike',
  'overtook',
  'enteredTopTen',
  'leftTopTen',
] as const;
export type CompetitorMoveKind = (typeof COMPETITOR_MOVE_KINDS)[number];

export interface CompetitorMoveApp {
  id: string;
  name: string | null;
  iconUrl: string | null;
}

export interface CompetitorMoveKeyword {
  id: string;
  text: string;
  country: string;
}

export interface CompetitorMoveCheck {
  date: string;
  position: number | null;
  depth: number;
  resultCount: number | null;
}

export interface CompetitorMoveBase {
  date: string;
  competitor: CompetitorMoveApp;
}

export interface CompetitorDelistedMove extends CompetitorMoveBase {
  kind: 'delisted';
}

export interface CompetitorVersionMove extends CompetitorMoveBase {
  kind: 'version';
  from: string | null;
  to: string;
}

export interface CompetitorRatingSpikeMove extends CompetitorMoveBase {
  kind: 'ratingSpike';
  added: number;
  usual: number;
}

export interface CompetitorOvertakeMove extends CompetitorMoveBase {
  kind: 'overtook';
  keyword: CompetitorMoveKeyword;
  you: CompetitorMoveCheck;
  them: CompetitorMoveCheck;
}

export interface CompetitorTopTenMove extends CompetitorMoveBase {
  kind: 'enteredTopTen' | 'leftTopTen';
  keyword: CompetitorMoveKeyword;
  from: CompetitorMoveCheck;
  to: CompetitorMoveCheck;
}

export type CompetitorMove =
  | CompetitorDelistedMove
  | CompetitorVersionMove
  | CompetitorRatingSpikeMove
  | CompetitorOvertakeMove
  | CompetitorTopTenMove;

export interface CompetitorsSinceYesterday {
  appId: string;
  since: string;
  moves: CompetitorMove[];
}
