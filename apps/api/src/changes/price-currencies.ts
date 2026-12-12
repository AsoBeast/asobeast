import {
  listingIn,
  listingMarket,
  NEWEST_FIRST,
  OLDEST_FIRST,
} from '../apps/listing';
import type { PrismaService } from '../prisma/prisma.service';
import { currencyOf } from '../store-providers/raw-facts';

export interface PricedEvent {
  appId: string;
  country: string | null;
  field: string;
  capturedAt: Date;
  app: { country: string };
}

export const pricedKey = (event: PricedEvent): string =>
  `${event.appId}:${event.country ?? ''}:${event.capturedAt.toISOString()}`;

async function currencyAt(
  prisma: PrismaService,
  event: PricedEvent,
): Promise<string | null> {
  const home = event.app.country;
  const market = listingMarket(home, event.country);
  const snapshot =
    (await prisma.appSnapshot.findFirst({
      where: {
        appId: event.appId,
        ...listingIn(home, market),
        capturedAt: { lte: event.capturedAt },
      },
      orderBy: NEWEST_FIRST,
      select: { raw: true },
    })) ??
    (await prisma.appSnapshot.findFirst({
      where: {
        appId: event.appId,
        ...listingIn(home, market),
        capturedAt: { gt: event.capturedAt },
      },
      orderBy: OLDEST_FIRST,
      select: { raw: true },
    }));
  return snapshot ? currencyOf(snapshot.raw) : null;
}

export async function priceCurrencies(
  prisma: PrismaService,
  events: readonly PricedEvent[],
): Promise<ReadonlyMap<string, string | null>> {
  const priced = new Map(
    events
      .filter((event) => event.field === 'price')
      .map((event) => [pricedKey(event), event] as const),
  );
  const entries = await Promise.all(
    [...priced].map(
      async ([key, event]) => [key, await currencyAt(prisma, event)] as const,
    ),
  );
  return new Map(entries);
}
