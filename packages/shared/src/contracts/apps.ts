import { Store } from '../index';
import type { ChangeDetail } from './changes';
import type { AppStoreLocalization } from '../storefronts/app-store-localizations';

export interface AppSnapshotSummary {
  id: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  ratingAvg: number | null;
  ratingCount: number | null;
  installs: number | null;
  price: number | null;
  currency?: string | null;
  version: string | null;
  capturedAt: string;
  country?: string;
  genre?: string | null;
  genreName?: string | null;
  developer?: string | null;
  developerId?: string | null;
  contentRating?: string | null;
  releasedAt?: string | null;
  storeUpdatedAt?: string | null;
}

export interface AppSnapshotDetail extends AppSnapshotSummary {
  description?: string;
  releaseNotes?: string | null;
}

export interface ListingMarket {
  country: string;
  home: boolean;
  capturedAt: string | null;
  tracked?: boolean;
  localizations?: string[];
  ratingAvg?: number | null;
  ratingCount?: number | null;
}

export interface CompetitorItem {
  id: string;
  store: Store;
  name: string | null;
  iconUrl: string | null;
  latestSnapshot: AppSnapshotSummary | null;
  delistedAt?: string | null;
}

export interface AppGroupMember {
  id: string;
  store: Store;
  country: string;
  name: string | null;
  iconUrl: string | null;
}

export interface AppGroupSummary {
  id: string;
  name: string;
  members: AppGroupMember[];
}

export interface AppDetail {
  id: string;
  store: Store;
  storeAppId: string;
  country: string;
  name: string | null;
  iconUrl: string | null;
  createdAt: string;
  searchable: boolean;
  latestSnapshot: AppSnapshotDetail | null;
  competitors: CompetitorItem[];
  group: AppGroupSummary | null;
  folderId?: string | null;
  localization?: string;
  defaultLocalization?: AppStoreLocalization;
  isCompetitor?: boolean;
  delistedAt?: string | null;
}

export interface AppListItem {
  id: string;
  store: Store;
  country: string;
  name: string | null;
  iconUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number | null;
  capturedAt: string | null;
  trackedKeywordCount: number;
  competitorCount: number;
  groupId: string | null;
  folderId?: string | null;
  delistedAt?: string | null;
}

export const MARKET_AVAILABILITY = [
  'available',
  'unavailable',
  'unknown',
] as const;
export type MarketAvailability = (typeof MARKET_AVAILABILITY)[number];

export interface MarketAvailabilityResult {
  country: string;
  status: MarketAvailability;
}

export interface SnapshotChange {
  field: string;
  before: string | number | null;
  after: string | number | null;
  localization?: string;
  detail?: ChangeDetail | null;
}

export interface SnapshotDiffResult {
  snapshotId: string;
  changes: SnapshotChange[];
  country?: string;
  currency?: string | null;
}

export interface AppImportRequest {
  url: string;
  country?: string;
}

export interface AppLinkRequest {
  appId: string;
}

export interface AppFolder {
  id: string;
  name: string;
  appCount: number;
  createdAt: string;
}

export interface CreateAppFolderRequest {
  name: string;
}

export interface UpdateAppFolderRequest {
  name: string;
}

export interface AssignAppFolderRequest {
  folderId: string | null;
}
