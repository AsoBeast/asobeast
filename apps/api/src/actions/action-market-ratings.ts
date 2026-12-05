import type { Store } from '@asobeast/shared';
import { OTHER_MARKET_LISTINGS } from '../apps/listing';
import type { MarketCapture } from '../apps/release-attribution';
import { PrismaService } from '../prisma/prisma.service';
import { recentStart } from './rules/reviews-investigate-rating-decline';

export async function loadMarketRatings(
  prisma: PrismaService,
  apps: readonly { id: string; store: Store }[],
  now: Date,
): Promise<Map<string, MarketCapture[]>> {
  const appIds = apps
    .filter((app) => app.store === 'APP_STORE')
    .map((app) => app.id);
  const byApp = new Map<string, MarketCapture[]>();
  if (appIds.length === 0) return byApp;
  const rows = await prisma.appSnapshot.findMany({
    where: {
      appId: { in: appIds },
      ...OTHER_MARKET_LISTINGS,
      capturedAt: { gte: recentStart(now) },
    },
    select: {
      appId: true,
      country: true,
      capturedAt: true,
      ratingAvg: true,
      ratingCount: true,
    },
  });
  for (const { appId, country, ...rating } of rows) {
    if (country === null) continue;
    byApp.set(appId, [...(byApp.get(appId) ?? []), { country, ...rating }]);
  }
  return byApp;
}
