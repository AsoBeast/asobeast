import {
  AppStoreLocalization,
  CategoryCollection,
  MarketAvailabilityResult,
} from '@asobeast/shared';
import { Prisma, Store } from '@prisma/client';

export interface ShelfItem {
  storeAppId: string;
  title: string;
  developer?: string;
  iconUrl?: string;
}

export interface NormalizedShelf {
  shelf: string;
  items: ShelfItem[];
}

export interface NormalizedApp {
  store: Store;
  storeAppId: string;
  title: string;
  subtitle?: string;
  subtitleUnavailable?: boolean;
  pageUnavailable?: boolean;
  pageExtractUnavailable?: boolean;
  summary?: string;
  description: string;
  iconUrl?: string;
  ratingAvg?: number;
  ratingCount?: number;
  installs?: bigint;
  price?: number;
  version?: string;
  releasedAt?: Date;
  storeUpdatedAt?: Date;
  similarShelf?: NormalizedShelf;
  raw: Prisma.InputJsonValue;
  searchable: boolean;
}

export interface SearchItem {
  storeAppId: string;
  title: string;
  developer?: string;
  listingText?: string;
  iconUrl?: string;
  ratingAvg?: number;
  ratingCount?: number;
  genreId?: string;
  releasedAt?: Date;
  updatedAt?: Date;
}

export interface SuggestItem {
  term: string;
  priority?: number;
}

export interface ChartItem {
  storeAppId: string;
  title: string;
  developer?: string;
  iconUrl?: string;
  genreId?: string;
  free?: boolean;
}

export interface ReviewResult {
  reviewId: string;
  userName?: string;
  score: number;
  title?: string;
  text: string;
  version?: string;
  updatedAt?: Date;
  repliedAt?: Date;
  replyText?: string;
}

export interface SearchOptions {
  fromEdgeCache?: boolean;
}

export interface StoreProvider {
  readonly store: Store;
  getApp(
    storeAppId: string,
    country: string,
    localization?: AppStoreLocalization,
  ): Promise<NormalizedApp>;
  search(
    term: string,
    country: string,
    num: number,
    options?: SearchOptions,
  ): Promise<SearchItem[]>;
  suggest(term: string, country: string): Promise<SuggestItem[]>;
  similar(storeAppId: string, country: string): Promise<SearchItem[]>;
  topCharts(
    collection: CategoryCollection,
    genre: string,
    num: number,
    country: string,
  ): Promise<ChartItem[]>;
  reviews(
    storeAppId: string,
    country: string,
    pages: number,
    languages?: readonly string[],
  ): Promise<ReviewResult[]>;
  availability(
    storeAppId: string,
    countries: string[],
  ): Promise<MarketAvailabilityResult[]>;
  developerApps(devId: string, country: string): Promise<SearchItem[]>;
}
