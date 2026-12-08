import { App, AppSetup, AppSnapshot, Prisma, Store } from '@prisma/client';
import {
  AppDetail,
  AppFolder,
  AppGroupSummary,
  AppListItem,
  AppSetupState,
  AppSnapshotDetail,
  AppSnapshotSummary,
  CompetitorItem,
  type DefaultingListing,
  defaultLocalizationIn,
  isAppStoreLocalization,
  ListingMarket,
  SETUP_STATUSES,
  SETUP_STEPS,
  SetupStatus,
} from '@asobeast/shared';
import { rawListedInIphoneSearch } from '../store-providers/iphone-search';
import {
  currencyOf,
  extractRawFacts,
  ratingHistogram,
} from '../store-providers/raw-facts';
import { NormalizedApp } from '../store-providers/types';
import { listingMarket } from './listing';
import { listingFactsOf, listingTextsOf } from './listing-facts';
import { capturedLocalizations } from './market-localizations';
import { subtitleIsUnread } from './unread-subtitle';

const STORE_ORDER: Record<App['store'], number> = {
  APP_STORE: 0,
  GOOGLE_PLAY: 1,
};

export function toSnapshotSummary(
  snapshot: AppSnapshot,
  app: Pick<App, 'store' | 'country'>,
): AppSnapshotSummary {
  return {
    id: snapshot.id,
    title: snapshot.title,
    subtitle: snapshot.subtitle,
    summary: snapshot.summary,
    ratingAvg: snapshot.ratingAvg,
    ratingCount: snapshot.ratingCount,
    installs: snapshot.installs === null ? null : Number(snapshot.installs),
    price: snapshot.price,
    currency: currencyOf(snapshot.raw),
    version: snapshot.version,
    capturedAt: snapshot.capturedAt.toISOString(),
    country: listingMarket(app.country, snapshot.country),
    ...listingFactsOf(app.store, snapshot),
  };
}

function toSnapshotDetail(
  snapshot: AppSnapshot,
  app: Pick<App, 'store' | 'country'>,
): AppSnapshotDetail {
  return {
    ...toSnapshotSummary(snapshot, app),
    ...listingTextsOf(app.store, snapshot),
  };
}

export interface ListingMarketRow {
  country: string | null;
  localization?: string | null;
  _max: { capturedAt: Date | null };
}

function localizationsByMarket(
  app: DefaultingListing,
  rows: readonly ListingMarketRow[],
  shipped: readonly string[],
): Map<string, string[]> {
  const home = app.country;
  const captured = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.localization) continue;
    const market = row.country ?? home;
    captured.set(
      market,
      (captured.get(market) ?? new Set()).add(row.localization),
    );
  }
  return new Map(
    [...captured].map(([market, tags]) => [
      market,
      capturedLocalizations(market, shipped).filter(
        (tag) => tags.has(tag) && tag !== defaultLocalizationIn(app, market),
      ),
    ]),
  );
}

export function toListingMarkets(
  app: DefaultingListing,
  rows: readonly ListingMarketRow[],
  shipped: readonly string[],
): ListingMarket[] {
  const home = app.country;
  const capturedAt = (row: ListingMarketRow | undefined) =>
    row?._max.capturedAt?.toISOString() ?? null;
  const defaults = rows.filter((row) => !row.localization);
  const localizations = localizationsByMarket(app, rows, shipped);
  const withLocalizations = (market: ListingMarket): ListingMarket => {
    const captured = localizations.get(market.country) ?? [];
    return captured.length > 0
      ? { ...market, localizations: captured }
      : market;
  };
  const others = defaults
    .flatMap((row) =>
      row.country === null ? [] : [{ ...row, country: row.country }],
    )
    .sort((a, b) => a.country.localeCompare(b.country))
    .map((row) => ({
      country: row.country,
      home: false,
      capturedAt: capturedAt(row),
    }));
  const homeRow = defaults.find((row) => row.country === null);
  return [
    { country: home, home: true, capturedAt: capturedAt(homeRow) },
    ...others,
  ].map(withLocalizations);
}

export function withTracking(
  markets: readonly ListingMarket[],
  tracked: ReadonlySet<string>,
): ListingMarket[] {
  return markets.map((market) => ({
    ...market,
    tracked: market.home || tracked.has(market.country),
  }));
}

export function toCompetitorItem(
  app: App,
  snapshot: AppSnapshot | null,
): CompetitorItem {
  return {
    id: app.id,
    store: app.store,
    name: app.name,
    iconUrl: app.iconUrl,
    delistedAt: delistedAt(app),
    latestSnapshot: snapshot ? toSnapshotSummary(snapshot, app) : null,
  };
}

export function toAppListItem(
  app: App,
  snapshot: AppSnapshot | null,
  trackedKeywordCount: number,
  competitorCount: number,
): AppListItem {
  return {
    id: app.id,
    store: app.store,
    country: app.country,
    name: app.name,
    iconUrl: app.iconUrl,
    ratingAvg: snapshot?.ratingAvg ?? null,
    ratingCount: snapshot?.ratingCount ?? null,
    capturedAt: snapshot ? snapshot.capturedAt.toISOString() : null,
    trackedKeywordCount,
    competitorCount,
    groupId: app.groupId,
    folderId: app.folderId,
    delistedAt: delistedAt(app),
  };
}

export function toAppFolder(folder: {
  id: string;
  name: string;
  createdAt: Date;
  _count?: { apps: number };
}): AppFolder {
  return {
    id: folder.id,
    name: folder.name,
    appCount: folder._count?.apps ?? 0,
    createdAt: folder.createdAt.toISOString(),
  };
}

export type GroupWithApps = { id: string; name: string; apps: App[] };

export function toAppGroupSummary(group: GroupWithApps): AppGroupSummary {
  return {
    id: group.id,
    name: group.name,
    members: [...group.apps]
      .sort((a, b) => STORE_ORDER[a.store] - STORE_ORDER[b.store])
      .map((member) => ({
        id: member.id,
        store: member.store,
        country: member.country,
        name: member.name,
        iconUrl: member.iconUrl,
      })),
  };
}

export type CompetitorWithSnapshot = App & { snapshots: AppSnapshot[] };

export function toAppDetail(
  app: App,
  snapshot: AppSnapshot | null,
  competitors: CompetitorWithSnapshot[],
  group: GroupWithApps | null,
  localization: string | null = null,
): AppDetail {
  return {
    id: app.id,
    store: app.store,
    storeAppId: app.storeAppId,
    country: app.country,
    name: app.name,
    iconUrl: app.iconUrl,
    createdAt: app.createdAt.toISOString(),
    delistedAt: delistedAt(app),
    searchable: snapshot
      ? rawListedInIphoneSearch(app.store, snapshot.raw)
      : true,
    latestSnapshot: snapshot ? toSnapshotDetail(snapshot, app) : null,
    competitors: competitors.map((competitor) =>
      toCompetitorItem(competitor, competitor.snapshots[0] ?? null),
    ),
    group: group ? toAppGroupSummary(group) : null,
    folderId: app.folderId,
    ...(localization ? { localization } : {}),
    ...(app.defaultLocalization &&
    isAppStoreLocalization(app.defaultLocalization)
      ? { defaultLocalization: app.defaultLocalization }
      : {}),
    isCompetitor: app.isCompetitor,
  };
}

export function delistedAt(app: Pick<App, 'delistedAt'>): string | null {
  return app.delistedAt?.toISOString() ?? null;
}

export function toSnapshotData(
  appId: string,
  normalized: NormalizedApp,
  market: string | null = null,
  localization: string | null = null,
): Prisma.AppSnapshotCreateInput {
  const starCounts = ratingHistogram(normalized.store, normalized.raw);
  return {
    app: { connect: { id: appId } },
    country: market,
    localization,
    title: normalized.title,
    subtitle: normalized.subtitle,
    subtitleUnread: subtitleIsUnread(normalized),
    summary: normalized.summary,
    description: normalized.description,
    ratingAvg: normalized.ratingAvg,
    ratingCount: normalized.ratingCount,
    installs: normalized.installs,
    price: normalized.price,
    version: normalized.version,
    releasedAt: normalized.releasedAt,
    storeUpdatedAt: normalized.storeUpdatedAt,
    raw: normalized.raw,
    ...(starCounts ? { ratingHistogram: starCounts } : {}),
  };
}

export function snapshotIcon(
  store: Store,
  snapshot: Pick<AppSnapshot, 'raw'>,
): string | null {
  return extractRawFacts(store, snapshot.raw).iconUrl;
}

const isSetupStatus = (value: string): value is SetupStatus =>
  (SETUP_STATUSES as readonly string[]).includes(value);

export function defaultSetup(app: Pick<App, 'id' | 'country'>): AppSetupState {
  return {
    appId: app.id,
    status: 'not_started',
    skipped: [],
    countriesReviewed: false,
    selectedMarkets: [app.country],
    completedAt: null,
    updatedAt: null,
  };
}

export function toSetupState(row: AppSetup): AppSetupState {
  return {
    appId: row.appId,
    status: isSetupStatus(row.status) ? row.status : 'not_started',
    skipped: SETUP_STEPS.filter((step) => row.skipped.includes(step)),
    countriesReviewed: row.countriesReviewed,
    selectedMarkets: row.selectedMarkets,
    completedAt: row.completedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function setupStateOf(
  app: Pick<App, 'id' | 'country'> & { appSetup: AppSetup | null },
): AppSetupState {
  return app.appSetup ? toSetupState(app.appSetup) : defaultSetup(app);
}
