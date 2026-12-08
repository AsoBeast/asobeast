export const PEER_COMPARISON_STATUSES = [
  'ready',
  'thin',
  'noKeywords',
] as const;
export type PeerComparisonStatus = (typeof PEER_COMPARISON_STATUSES)[number];
