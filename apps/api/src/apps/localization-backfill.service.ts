import { Injectable } from '@nestjs/common';
import { Store } from '@prisma/client';
import { AppStoreLocalization } from '@asobeast/shared';
import { CaptureLocalizationsPayload } from '../jobs/jobs.types';
import { PrismaService } from '../prisma/prisma.service';
import { listingIn, NEWEST_FIRST } from './listing';
import { LocalizedCaptureSettlement } from './localized-capture-settlement';
import { echoesDefaultPage } from './localization-served';
import {
  ListedApp,
  LocalizedListingCapture,
  StoredPage,
} from './localized-listing-capture.service';
import { subtitleWasUnread } from './unread-subtitle';

const LISTED_APP = {
  id: true,
  workspaceId: true,
  store: true,
  storeAppId: true,
  country: true,
  defaultLocalization: true,
  isCompetitor: true,
} as const satisfies Record<keyof ListedApp, true>;

@Injectable()
export class LocalizationBackfill {
  constructor(
    private readonly prisma: PrismaService,
    private readonly capture: LocalizedListingCapture,
    private readonly settlement: LocalizedCaptureSettlement,
  ) {}

  async resolve({
    appId,
    country,
  }: CaptureLocalizationsPayload): Promise<void> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: LISTED_APP,
    });
    if (!app || app.store !== Store.APP_STORE) return;
    const defaultListing = await this.prisma.appSnapshot.findFirst({
      where: { appId, ...listingIn(app.country, country) },
      orderBy: NEWEST_FIRST,
    });
    if (!defaultListing) return;
    const fallback = {
      ...defaultListing,
      subtitleUnavailable: subtitleWasUnread(defaultListing.raw),
    };

    const planned = await this.capture.plannedReads(app, country, fallback);
    const stored = await this.storedSince(
      app,
      country,
      fallback.capturedAt,
      planned,
    );
    const localized = await this.capture.capture(app, country, fallback, {
      reads: planned.filter(
        (tag) => !stored.some((page) => page.localization === tag),
      ),
      stored,
    });
    if (localized.failed.length > 0) throw localized.failed[0].error;

    await this.settlement.settle({
      app,
      market: country,
      listing: fallback,
      localized: {
        ...localized,
        listings: [
          ...stored.map((page) => page.listing),
          ...localized.listings,
        ],
        probes: [
          ...stored.map(({ localization, listing }) => ({
            localization,
            echoed: echoesDefaultPage(app.store, fallback, listing),
          })),
          ...localized.probes,
        ],
      },
      released: false,
    });
  }

  private async storedSince(
    app: ListedApp,
    market: string,
    since: Date,
    planned: readonly AppStoreLocalization[],
  ): Promise<StoredPage[]> {
    const rows = await this.prisma.appSnapshot.findMany({
      where: {
        appId: app.id,
        ...listingIn(app.country, market),
        localization: { in: [...planned] },
        capturedAt: { gte: since },
      },
      orderBy: NEWEST_FIRST,
      distinct: ['localization'],
    });
    return rows.flatMap((listing) => {
      const localization = planned.find((tag) => tag === listing.localization);
      return localization ? [{ localization, listing }] : [];
    });
  }
}
