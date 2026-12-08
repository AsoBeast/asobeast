import { Injectable, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import {
  AppStoreLocalization,
  assertStorefront,
  MetadataAuditResult,
  ScreenshotItem,
} from '@asobeast/shared';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { competitorNames } from './competitor-names';
import { LoadedCoverage, loadCoverageSources } from './coverage-sources';
import {
  draftedListing,
  draftTargetIn,
  ListingDraftTexts,
  withDraft,
} from './draft-coverage';
import { JudgedApp } from './keyword-coverage-judge';
import { KeywordPlacements, marketPlacements } from './keyword-placements';
import {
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

export type ActionsMetadataAudit = MetadataAuditResult & {
  placements: KeywordPlacements;
};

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
  draft: ListingDraftTexts,
): LoadedCoverage {
  const target = draftTargetIn(app, market, localization);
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
    const { result } = await this.assembled(
      appId,
      country,
      localization,
      draft,
    );
    return result;
  }

  async auditForActions(
    appId: string,
    country: string,
    draft: ListingDraftTexts | null = null,
  ): Promise<ActionsMetadataAudit> {
    const { result, inputs, built } = await this.assembled(
      appId,
      country,
      null,
      draft,
    );
    return { ...result, placements: marketPlacements(inputs, built) };
  }

  private async assembled(
    appId: string,
    country: string | undefined,
    localization: AppStoreLocalization | null,
    draft: ListingDraftTexts | null,
  ): Promise<AssembledAudit> {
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
      ? draftedSources(app, { market, localization }, loaded, draft)
      : loaded;
    const inputs: ListingAuditInputs = {
      app,
      appName: app.name,
      market,
      localization,
      active,
      competitorNames: competitors,
      sources,
      view,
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
