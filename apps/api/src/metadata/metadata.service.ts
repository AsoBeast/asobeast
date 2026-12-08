import { Injectable, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import {
  AppStoreLocalization,
  assertStorefront,
  defaultLocalizationIn,
  MetadataAuditResult,
  ScreenshotItem,
} from '@asobeast/shared';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { competitorNames } from './competitor-names';
import { LoadedCoverage, loadCoverageSources } from './coverage-sources';
import {
  DraftTarget,
  draftedListing,
  ListingDraftTexts,
  withDraft,
} from './draft-coverage';
import { JudgedApp } from './keyword-coverage-judge';
import { buildListingAudit } from './listing-audit-builder';
import { ListingTexts } from '../apps/listing-texts';
import { missingListing } from '../apps/missing-listing';
import { ScreenshotsService } from '../screenshots/screenshots.service';
import {
  screenshotTextCoverage,
  screenshotTextState,
} from './screenshot-coverage';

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

function draftedSources(
  app: JudgedApp,
  market: string,
  localization: AppStoreLocalization | null,
  loaded: LoadedCoverage,
  draft: ListingDraftTexts,
): LoadedCoverage {
  const target: DraftTarget =
    app.store === Store.APP_STORE
      ? {
          store: Store.APP_STORE,
          localization: localization ?? defaultLocalizationIn(app, market),
        }
      : { store: Store.GOOGLE_PLAY, country: market };
  const sources = withDraft(loaded.sources, app, target, draft);
  return {
    sources,
    view: draftedListing(app, sources, target, market) ?? loaded.view,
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
    const app = await this.ensureApp(appId);
    const market = country ?? app.country;
    if (market !== app.country) {
      assertStorefront(app.store, market);
    }
    const [tracked, competitors] = await Promise.all([
      this.keywords.listTracked(appId, undefined, country, {
        brandFacts: app.store === Store.APP_STORE,
      }),
      competitorNames(this.prisma, appId),
    ]);
    const active = tracked.filter((item) => item.active);
    const loaded = await loadCoverageSources(
      this.prisma,
      app,
      active.map((item) => item.country),
      { market, localization },
    );
    refuseMissingView(loaded.view, app.country, market, localization);
    const { sources, view } = draft
      ? draftedSources(app, market, localization, loaded, draft)
      : loaded;
    const { fields, coverage, keywordFieldSuggestion } = buildListingAudit({
      app,
      appName: app.name,
      market,
      localization,
      active,
      competitorNames: competitors,
      sources,
      view,
    });
    const shots = await this.screenshotsOf(app.store, sources.listings, [
      market,
      ...coverage.map((row) => row.listingCountry),
    ]);
    const reading = this.screenshots.reading(app.store);
    const textOf = (listing: string) =>
      screenshotTextState(shots(listing), reading);
    const screenshotText = textOf(market);

    return {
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
    };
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
  }> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        store: true,
        name: true,
        country: true,
        defaultLocalization: true,
      },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    return app;
  }
}
