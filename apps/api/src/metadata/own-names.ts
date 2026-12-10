import { Store } from '@prisma/client';
import { ownNamesOf } from '@asobeast/shared';
import { HOME_LISTING, NEWEST_FIRST } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import { storeDeveloperNameOf } from '../store-providers/raw-facts';

export const storeOwnNames = (
  store: Store,
  developer: string | null,
  storeAppId: string,
): string[] =>
  store === Store.GOOGLE_PLAY ? ownNamesOf(developer, storeAppId) : [];

export async function loadOwnNames(
  prisma: PrismaService,
  app: { id: string; store: Store; storeAppId: string },
): Promise<string[]> {
  if (app.store !== Store.GOOGLE_PLAY) return [];
  const snapshot = await prisma.appSnapshot.findFirst({
    where: { appId: app.id, ...HOME_LISTING },
    orderBy: NEWEST_FIRST,
    select: { raw: true },
  });
  return storeOwnNames(
    app.store,
    storeDeveloperNameOf(snapshot?.raw),
    app.storeAppId,
  );
}
