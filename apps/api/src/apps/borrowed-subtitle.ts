import {
  APP_STORE_STOREFRONTS,
  type AppStoreLocalization,
  type DefaultingListing,
  defaultLocalizationIn,
} from '@asobeast/shared';
import { addDays, startOfUtcDay } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { NormalizedApp } from '../store-providers/types';
import { listingIn, NEWEST_FIRST } from './listing';

export const BORROWED_SUBTITLE_MAX_AGE_DAYS = 1;

export interface BorrowingApp extends DefaultingListing {
  id: string;
}

export interface LocalizedRead {
  app: BorrowingApp;
  market: string;
  localization: AppStoreLocalization;
}

export interface BorrowedRead {
  listing: NormalizedApp;
  evidence: NormalizedApp;
}

export const subtitleSources = (
  app: DefaultingListing,
  market: string,
  localization: AppStoreLocalization,
): string[] =>
  APP_STORE_STOREFRONTS.filter(
    (country) =>
      country !== market &&
      defaultLocalizationIn(app, country) === localization,
  );

async function storedSubtitle(
  prisma: PrismaService,
  app: BorrowingApp,
  sources: readonly string[],
  now: Date,
): Promise<{ subtitle: string | null } | null> {
  if (sources.length === 0) return null;
  const source = await prisma.appSnapshot.findFirst({
    where: {
      appId: app.id,
      capturedAt: {
        gte: addDays(startOfUtcDay(now), -BORROWED_SUBTITLE_MAX_AGE_DAYS),
      },
      OR: sources.map((country) => listingIn(app.country, country)),
    },
    orderBy: NEWEST_FIRST,
    select: { subtitle: true, subtitleUnread: true },
  });
  return source === null || source.subtitleUnread
    ? null
    : { subtitle: source.subtitle };
}

async function ships(
  prisma: PrismaService,
  app: BorrowingApp,
  localization: AppStoreLocalization,
): Promise<boolean> {
  const row = await prisma.appLocalization.findFirst({
    where: { appId: app.id, localization },
    select: { localization: true },
  });
  return row !== null;
}

export async function borrowSubtitle(
  prisma: PrismaService,
  { app, market, localization }: LocalizedRead,
  read: NormalizedApp,
  now = new Date(),
): Promise<BorrowedRead> {
  if (read.subtitleForeign !== true) return { listing: read, evidence: read };
  const stored = await storedSubtitle(
    prisma,
    app,
    subtitleSources(app, market, localization),
    now,
  );
  if (stored === null) return { listing: read, evidence: read };
  const listing: NormalizedApp = {
    ...read,
    subtitle: stored.subtitle ?? undefined,
    subtitleForeign: false,
  };
  return {
    listing,
    evidence: (await ships(prisma, app, localization)) ? listing : read,
  };
}
