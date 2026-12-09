export const PEER_COMPARISON_STATUSES = [
  'ready',
  'thin',
  'noKeywords',
] as const;
export type PeerComparisonStatus = (typeof PEER_COMPARISON_STATUSES)[number];

export interface PeerComparisonLine {
  share: number | null;
  change: number | null;
}

export interface PeerComparisonPool extends PeerComparisonLine {
  peers: number;
}

export interface PeerComparisonApp {
  storeAppId: string;
  title: string | null;
  iconUrl: string | null;
  competitorId: string | null;
  sameDeveloper: boolean;
  pooled: boolean;
  keywords: number;
  share: number | null;
  change: number | null;
}

export interface PeerComparisonDay {
  date: string;
  live: number;
  own: number;
  peers: number | null;
  gained: number;
  lost: number;
}

export interface PeerComparison {
  country: string;
  from: string;
  to: string;
  status: PeerComparisonStatus;
  keywords: number;
  live: number;
  own: PeerComparisonLine;
  pool: PeerComparisonPool | null;
  fellLikeYou: number | null;
  peers: PeerComparisonApp[];
  days: PeerComparisonDay[];
  searchChanges: string[];
}
