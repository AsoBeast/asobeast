import { Injectable, NotFoundException } from '@nestjs/common';
import type { App, AppSnapshot, Prisma } from '@prisma/client';
import {
  AppDetail,
  AppStoreLocalization,
  ListingMarket,
} from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  type CompetitorWithSnapshot,
  toAppDetail,
  toListingMarkets,
  withTracking,
} from './apps.mapper';
import { shippedLocalizations } from './shipped-localizations';
import { EVERY_LISTING, listingIn, storedLocalization } from './listing';
import { NewestRating, withRatings } from './market-ratings';
import { missingListing } from './missing-listing';
import { newestSnapshots } from './newest-home-snapshots';

export type AppWithListings = Prisma.AppGetPayload<{
  include: { competitors: true; group: { include: { apps: true } } };
}>;

@Injectable()
export class ListingReadService {
  constructor(private readonly prisma: PrismaService) {}

  async markets(id: string): Promise<ListingMarket[]> {
    const app = await this.prisma.app.findFirst({
      where: { id },
      select: { country: true, defaultLocalization: true, primaryAppId: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${id} not found`);
    }
    const [rows, keywords, shipped] = await Promise.all([
      this.prisma.appSnapshot.groupBy({
        by: ['country', 'localization'],
        where: { appId: id, ...EVERY_LISTING },
        _max: { capturedAt: true },
      }),
      this.prisma.keyword.findMany({
        where: { tracked: { some: { appId: app.primaryAppId ?? id } } },
        select: { country: true },
        distinct: ['country'],
      }),
      shippedLocalizations(this.prisma, { id, ...app }),
    ]);
    const listed = withTracking(
      toListingMarkets(app, rows, shipped),
      new Set(keywords.map((keyword) => keyword.country)),
    );
    return withRatings(
      listed,
      await this.newestRatings(id, app.country, listed),
      app.country,
    );
  }

  private newestRatings(
    appId: string,
    home: string,
    markets: readonly ListingMarket[],
  ): Promise<NewestRating[]> {
    const captured = markets.flatMap(({ country, capturedAt }) =>
      capturedAt === null
        ? []
        : [{ country, capturedAt: new Date(capturedAt) }],
    );
    return this.prisma.appSnapshot.findMany({
      where: {
        appId,
        OR: captured.map(({ country, capturedAt }) => ({
          ...listingIn(home, country),
          capturedAt,
        })),
      },
      select: { country: true, ratingAvg: true, ratingCount: true },
    });
  }

  async homeDetail(app: AppWithListings): Promise<AppDetail> {
    const newest = await newestSnapshots(this.prisma, [
      app.id,
      ...idsOf(app.competitors),
    ]);
    return toAppDetail(
      app,
      newest.get(app.id) ?? null,
      withNewest(app.competitors, newest),
      app.group,
    );
  }

  async marketDetail(
    app: AppWithListings,
    market: string,
    localization: AppStoreLocalization | null = null,
  ): Promise<AppDetail> {
    const stored = storedLocalization(app, market, localization);
    const [own, rivals] = await Promise.all([
      newestSnapshots(
        this.prisma,
        [app.id],
        listingIn(app.country, market, stored),
      ),
      newestSnapshots(
        this.prisma,
        idsOf(app.competitors),
        listingIn(app.country, market),
      ),
    ]);
    const snapshot = own.get(app.id);
    if (!snapshot) {
      throw missingListing(market, stored);
    }
    return toAppDetail(
      app,
      snapshot,
      withNewest(app.competitors, rivals),
      app.group,
      localization,
    );
  }
}

const idsOf = (apps: readonly App[]): string[] => apps.map(({ id }) => id);

function withNewest(
  apps: readonly App[],
  newest: ReadonlyMap<string, AppSnapshot>,
): CompetitorWithSnapshot[] {
  return apps.map((app) => {
    const snapshot = newest.get(app.id);
    return { ...app, snapshots: snapshot ? [snapshot] : [] };
  });
}
