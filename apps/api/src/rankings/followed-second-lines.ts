import { Store } from '@prisma/client';
import { addUtcDays } from '@asobeast/shared';
import { listingIn } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import { utcDay } from './rankings.support';

interface ListingLines {
  subtitle: string | null;
  summary: string | null;
}

const SECOND_LINE: Record<Store, (listing: ListingLines) => string | null> = {
  APP_STORE: (listing) => listing.subtitle,
  GOOGLE_PLAY: (listing) => listing.summary,
};

export async function followedSecondLines(
  prisma: PrismaService,
  store: Store,
  apps: readonly { id: string; storeAppId: string; country: string }[],
  market: string,
  shownDay: string,
): Promise<Map<string, string | null>> {
  if (apps.length === 0) return new Map();
  const before = utcDay(addUtcDays(shownDay, 1));
  const snapshots = await prisma.appSnapshot.findMany({
    where: {
      OR: apps.map((app) => ({
        appId: app.id,
        ...listingIn(app.country, market),
        capturedAt: { lt: before },
      })),
    },
    orderBy: { capturedAt: 'desc' },
    distinct: ['appId'],
    select: {
      appId: true,
      subtitle: true,
      subtitleUnread: true,
      summary: true,
    },
  });
  const storeAppIdOf = new Map(apps.map((app) => [app.id, app.storeAppId]));
  const secondLineOf = SECOND_LINE[store];
  const settled = new Set<string>();
  const lines = new Map<string, string | null>();
  for (const snapshot of snapshots) {
    const storeAppId = storeAppIdOf.get(snapshot.appId);
    if (storeAppId === undefined || settled.has(storeAppId)) continue;
    settled.add(storeAppId);
    if (!snapshot.subtitleUnread) {
      lines.set(storeAppId, secondLineOf(snapshot) || null);
    }
  }
  return lines;
}
