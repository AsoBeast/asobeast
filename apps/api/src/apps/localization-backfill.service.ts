import { Injectable } from '@nestjs/common';
import { AppSnapshot, Store } from '@prisma/client';
import { AppStoreLocalization } from '@asobeast/shared';
import { CaptureLocalizationsPayload } from '../jobs/jobs.types';
import { PrismaService } from '../prisma/prisma.service';
import { listingIn, NEWEST_FIRST } from './listing';
import { LocalizedCaptureSettlement } from './localized-capture-settlement';
import { echoesDefaultPage } from './localization-served';
import {
  ListedApp,
  LocalizedListingCapture,
} from './localized-listing-capture.service';

const LISTED_APP = {
  id: true,
  workspaceId: true,
  store: true,
  storeAppId: true,
  country: true,
  defaultLocalization: true,
  isCompetitor: true,
} as const;

interface StoredRead {
  localization: AppStoreLocalization;
  snapshot: AppSnapshot;
}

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
    const fallback = await this.prisma.appSnapshot.findFirst({
      where: { appId, ...listingIn(app.country, country) },
      orderBy: NEWEST_FIRST,
    });
    if (!fallback) return;

    const planned = await this.capture.plannedReads(app, country, fallback);
    const stored = await this.storedSince(app, country, fallback, planned);
    const localized = await this.capture.capture(
      app,
      country,
      fallback,
      planned.filter((tag) => !stored.some((row) => row.localization === tag)),
    );
    if (localized.failed.length > 0) throw localized.failed[0].error;

    await this.settlement.settle({
      app,
      market: country,
      listing: fallback,
      localized: {
        ...localized,
        listings: [...stored.map((row) => row.snapshot), ...localized.listings],
        probes: [
          ...stored.map(({ localization, snapshot }) => ({
            localization,
            echoed: echoesDefaultPage(app.store, fallback, snapshot),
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
    fallback: AppSnapshot,
    planned: readonly AppStoreLocalization[],
  ): Promise<StoredRead[]> {
    const rows = await this.prisma.appSnapshot.findMany({
      where: {
        appId: app.id,
        ...listingIn(app.country, market),
        localization: { in: [...planned] },
        capturedAt: { gte: fallback.capturedAt },
      },
      orderBy: NEWEST_FIRST,
      distinct: ['localization'],
    });
    return rows.flatMap((snapshot) => {
      const localization = planned.find((tag) => tag === snapshot.localization);
      return localization ? [{ localization, snapshot }] : [];
    });
  }
}
