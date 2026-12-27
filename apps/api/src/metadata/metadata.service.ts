import { Injectable, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import {
  AppStoreLocalization,
  assertStorefront,
  isStorefront,
  MetadataAuditResult,
  ScreenshotItem,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { competitorNames } from './competitor-names';
import { loadOwnListing, loadProvenName } from './own-names';
import { LoadedCoverage, loadCoverageSources } from './coverage-sources';
import {
  draftedListing,
  draftTargetIn,
  editedFields,
  ListingDraftTexts,
  withDraft,
} from './draft-coverage';
import { CoverageSources, JudgedApp } from './keyword-coverage-judge';
import { KeywordPlacements, marketPlacements } from './keyword-placements';
import {
  actionCoverageOf,
  ActionCoverageRow,
  buildListingAudit,
  BuiltListingAudit,
  ListingAuditInputs,
} from './listing-audit-builder';
import { ListingTexts } from '../apps/listing-texts';
import { missingListing } from '../apps/missing-listing';
import { ScreenshotsService } from '../screenshots/screenshots.service';
import {
  screenshotTextCoverage,
  screenshotTextState,
} from './screenshot-coverage';

export type ActionsMetadataAudit = Omit<MetadataAuditResult, 'coverage'> & {
  coverage: ActionCoverageRow[];
  placements: KeywordPlacements;
  subtitleUnread: boolean;
};

export interface ListingDraft {
  texts: ListingDraftTexts;
  localization: AppStoreLocalization | null;
}

export interface AppListings {
  active: TrackedKeywordItem[];
  sources: CoverageSources;
  provenName: string | null;
}

interface AuditView {
  country?: string;
  localization?: AppStoreLocalization | null;
  draft?: ListingDraft | null;
  listings?: AppListings;
}

interface AssembledAudit {
  inputs: ListingAuditInputs;
  built: BuiltListingAudit;
  result: MetadataAuditResult;
}

function refuseMissingView(
  view: ListingTexts | undefined,
  home: string,
  market: string,
  localization: AppStoreLocalization | null,
): void {
  if (localization !== null && !view) {
    throw missingListing(market, localization);
  }
  if (market !== home && !view) {
    throw missingListing(market);
  }
}

interface DraftedListing {
  market: string;
  localization: AppStoreLocalization | null;
}

function draftedSources(
  app: JudgedApp,
  { market, localization }: DraftedListing,
  loaded: LoadedCoverage,
  draft: ListingDraft,
): LoadedCoverage {
  const sources = withDraft(
    loaded.sources,
    app,
    draftTargetIn(app, market, draft.localization ?? localization),
    draft.texts,
  );
  const view = draftTargetIn(app, market, localization);
  return {
    sources,
    view: draftedListing(app, sources, view, market) ?? loaded.view,
  };
}

@Injectable()
export class MetadataService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly keywords: KeywordsService,
    private readonly screenshots: ScreenshotsService,
  ) {}

  async audit(
    appId: string,
    country?: string,
    localization: AppStoreLocalization | null = null,
    draft: ListingDraftTexts | null = null,
  ): Promise<MetadataAuditResult> {
    const { result } = await this.assembled(appId, {
      country,
      localization,
      draft: draft && { texts: draft, localization: null },
    });
    return result;
  }

  async listingsOf(
    appId: string,
    tracked: readonly TrackedKeywordItem[],
    markets: readonly string[] = [],
  ): Promise<AppListings> {
    const app = await this.ensureApp(appId);
    const active = tracked.filter(
      (item) =>
        item.active &&
        (item.country === app.country || isStorefront(app.store, item.country)),
    );
    const [{ sources }, provenName] = await Promise.all([
      loadCoverageSources(
        this.prisma,
        app,
        [...markets, ...active.map((item) => item.country)],
        { market: app.country, localization: null },
      ),
      loadProvenName(this.prisma, app),
    ]);
    return { active, sources, provenName };
  }

  async auditForActions(
    appId: string,
    country: string,
    listings: AppListings,
    draft: ListingDraft | null = null,
  ): Promise<ActionsMetadataAudit> {
    const { result, inputs, built } = await this.assembled(appId, {
      country,
      draft,
      listings,
    });
    return {
      ...result,
      coverage: actionCoverageOf(built),
      placements: marketPlacements(
        inputs,
        built,
        listings.active,
        listings.provenName,
      ),
      subtitleUnread: inputs.view?.subtitleUnread === true,
    };
  }

  private async assembled(
    appId: string,
    { country, localization = null, draft = null, listings }: AuditView,
  ): Promise<AssembledAudit> {
    const app = await this.ensureApp(appId);
    const market = country ?? app.country;
    if (market !== app.country) {
      assertStorefront(app.store, market);
    }
    const [active, competitors, { ownNames, adFree }] = await Promise.all([
      listings
        ? listings.active.filter((item) => item.country === market)
        : this.activeKeywords(app, country),
      competitorNames(this.prisma, appId),
      loadOwnListing(this.prisma, app),
    ]);
    const loaded = listings
      ? {
          sources: listings.sources,
          view: listings.sources.listings.get(market),
        }
      : await loadCoverageSources(
          this.prisma,
          app,
          active.map((item) => item.country),
          { market, localization },
        );
    refuseMissingView(loaded.view, app.country, market, localization);
    const { sources, view } = draft
      ? draftedSources(app, { market, localization }, loaded, draft)
      : loaded;
    const inputs: ListingAuditInputs = {
      app,
      appName: app.name,
      market,
      localization,
      active,
      competitorNames: competitors,
      ownNames,
      adFree,
      sources,
      view,
      editedFields: draft ? editedFields(loaded.view, view) : new Set(),
    };
    const built = buildListingAudit(inputs);
    const { fields, coverage, keywordFieldSuggestion } = built;
    const shots = await this.screenshotsOf(app.store, sources.listings, [
      market,
      ...coverage.map((row) => row.listingCountry),
    ]);
    const reading = this.screenshots.reading(app.store);
    const textOf = (listing: string) =>
      screenshotTextState(shots(listing), reading);
    const screenshotText = textOf(market);

    return {
      inputs,
      built,
      result: {
        appId,
        store: app.store,
        fields,
        coverage: coverage.map((row) =>
          textOf(row.listingCountry)?.status === 'ready'
            ? {
                ...row,
                screenshotText: screenshotTextCoverage(
                  shots(row.listingCountry),
                  row.text,
                ),
              }
            : row,
        ),
        keywordFieldSuggestion,
        ...(screenshotText ? { screenshotText } : {}),
        country: market,
        ...(localization === null ? {} : { localization }),
      },
    };
  }

  private async activeKeywords(
    app: { id: string; store: Store },
    country: string | undefined,
  ): Promise<TrackedKeywordItem[]> {
    const tracked = await this.keywords.listTracked(
      app.id,
      undefined,
      country,
      { brandFacts: app.store === Store.APP_STORE },
    );
    return tracked.filter((item) => item.active);
  }

  private async screenshotsOf(
    store: Store,
    listings: ReadonlyMap<string, ListingTexts>,
    markets: readonly string[],
  ): Promise<(market: string) => ScreenshotItem[]> {
    const snapshotIds = new Map(
      markets.flatMap((market) => {
        const listing = listings.get(market);
        return listing ? [[market, listing.id] as const] : [];
      }),
    );
    const screenshots = await this.screenshots.ofSnapshots(store, [
      ...new Set(snapshotIds.values()),
    ]);
    return (market) => {
      const snapshotId = snapshotIds.get(market);
      return snapshotId === undefined
        ? []
        : (screenshots.get(snapshotId) ?? []);
    };
  }

  private async ensureApp(appId: string): Promise<{
    id: string;
    store: Store;
    name: string | null;
    country: string;
    defaultLocalization: string | null;
    storeAppId: string;
  }> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        store: true,
        name: true,
        country: true,
        defaultLocalization: true,
        storeAppId: true,
      },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    return app;
  }
}
