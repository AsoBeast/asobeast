import { Prisma, Store } from '@prisma/client';
import {
  type DefaultingListing,
  defaultLocalizationIn,
} from '@asobeast/shared';
import { readerRole } from '../keywords/localization-markets';

export const HOME_LISTING = {
  country: null,
  localization: null,
} satisfies Prisma.AppSnapshotWhereInput;

export const HOME_EVENTS = {
  country: null,
  localization: null,
} satisfies Prisma.ChangeEventWhereInput;

export const MARKET_EVENTS = {
  localization: null,
} satisfies Prisma.ChangeEventWhereInput;

export const EVERY_LISTING = {} satisfies Prisma.AppSnapshotWhereInput;

export const OTHER_MARKET_LISTINGS = {
  country: { not: null },
  localization: null,
} satisfies Prisma.AppSnapshotWhereInput;

export const NEWEST_FIRST = {
  capturedAt: 'desc',
} satisfies Prisma.AppSnapshotOrderByWithRelationInput;

export const OLDEST_FIRST = {
  capturedAt: 'asc',
} satisfies Prisma.AppSnapshotOrderByWithRelationInput;

export const LATEST_HOME_LISTING = {
  where: HOME_LISTING,
  orderBy: NEWEST_FIRST,
  take: 1,
} as const;

export function storedMarket(home: string, market: string): string | null {
  return market === home ? null : market;
}

export interface ListingOwner extends DefaultingListing {
  store: Store;
}

export function storedLocalization(
  app: ListingOwner,
  market: string,
  localization: string | null,
): string | null {
  const readsDefault =
    localization === null ||
    (app.store === Store.APP_STORE &&
      (readerRole(app, market, localization) === 'default' ||
        localization === defaultLocalizationIn(app, market)));
  return readsDefault ? null : localization;
}

export function listingMarket(home: string, stored: string | null): string {
  return stored ?? home;
}

export function listingIn(
  home: string,
  market: string,
  localization: string | null = null,
) {
  return {
    country: storedMarket(home, market),
    localization,
  } satisfies Prisma.AppSnapshotWhereInput;
}

export function eventsIn(
  home: string,
  market: string,
  localization: string | null = null,
) {
  return {
    country: storedMarket(home, market),
    localization,
  } satisfies Prisma.ChangeEventWhereInput;
}

export function eventsOfMarket(home: string, market: string) {
  return {
    country: storedMarket(home, market),
  } satisfies Prisma.ChangeEventWhereInput;
}

export function latestListingIn(
  home: string,
  market: string,
  localization: string | null = null,
) {
  return {
    where: listingIn(home, market, localization),
    orderBy: NEWEST_FIRST,
    take: 1,
  } as const;
}
