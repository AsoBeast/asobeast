import { PrismaService } from '../prisma/prisma.service';
import { listingIn, NEWEST_FIRST } from './listing';
import { capturedLocalizations } from './market-localizations';
import { ShippingApp, shippedLocalizations } from './shipped-localizations';

export interface ListingTexts {
  id: string;
  title: string;
  subtitle: string | null;
  subtitleUnread?: boolean;
  summary: string | null;
  description: string;
  price?: number | null;
}

export const LISTING_TEXT_SELECT = {
  id: true,
  title: true,
  subtitle: true,
  subtitleUnread: true,
  summary: true,
  description: true,
  price: true,
} as const;

export async function latestListingTexts(
  prisma: PrismaService,
  appId: string,
  home: string,
  markets: readonly string[],
): Promise<Map<string, ListingTexts>> {
  const found = await Promise.all(
    [...new Set(markets)].map(async (market) => {
      const row = await prisma.appSnapshot.findFirst({
        where: { appId, ...listingIn(home, market) },
        orderBy: NEWEST_FIRST,
        select: LISTING_TEXT_SELECT,
      });
      return row ? ([market, row] as const) : null;
    }),
  );
  return new Map(found.flatMap((entry) => (entry ? [entry] : [])));
}

export interface LocalizedTexts {
  localization: string;
  texts: ListingTexts;
}

export async function latestLocalizedTexts(
  prisma: PrismaService,
  app: ShippingApp,
  markets: readonly string[],
): Promise<Map<string, LocalizedTexts[]>> {
  const shipped = await shippedLocalizations(prisma, app);
  const entries = await Promise.all(
    [...new Set(markets)].map(
      async (market): Promise<[string, LocalizedTexts[]]> => {
        const tags = capturedLocalizations(market, shipped);
        if (tags.length === 0) return [market, []];
        const rows = await prisma.appSnapshot.findMany({
          where: {
            appId: app.id,
            ...listingIn(app.country, market),
            localization: { in: [...tags] },
          },
          orderBy: NEWEST_FIRST,
          distinct: ['localization'],
          select: { ...LISTING_TEXT_SELECT, localization: true },
        });
        return [
          market,
          tags.flatMap((localization) =>
            rows
              .filter((row) => row.localization === localization)
              .map((texts) => ({ localization, texts })),
          ),
        ];
      },
    ),
  );
  return new Map(entries);
}

export function relevanceText(listing: ListingTexts): string {
  return [listing.title, listing.subtitle, listing.summary]
    .filter((part): part is string => Boolean(part))
    .join(' ');
}
