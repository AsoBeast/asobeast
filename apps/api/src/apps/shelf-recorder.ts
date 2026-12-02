import { Injectable } from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import { NormalizedShelf } from '../store-providers/types';

const SHELF_LOCK = 8_530_941;

export interface ShelfPage {
  store: Store;
  storeAppId: string;
  country: string;
}

@Injectable()
export class ShelfRecorder {
  async record(
    tx: Prisma.TransactionClient,
    page: ShelfPage,
    capturedAt: Date,
    shelf: NormalizedShelf | undefined,
  ): Promise<number | null> {
    if (page.store !== Store.APP_STORE || shelf === undefined) {
      return null;
    }
    const date = utcDateOf(capturedAt);
    const key = `${page.store}~${page.storeAppId}~${page.country}~${date
      .toISOString()
      .slice(0, 10)}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SHELF_LOCK}, hashtext(${key}))`;
    await tx.shelfEntry.deleteMany({
      where: {
        store: page.store,
        hostStoreAppId: page.storeAppId,
        country: page.country,
        date,
      },
    });
    await tx.shelfRead.upsert({
      where: {
        store_hostStoreAppId_country_date: {
          store: page.store,
          hostStoreAppId: page.storeAppId,
          country: page.country,
          date,
        },
      },
      create: {
        store: page.store,
        hostStoreAppId: page.storeAppId,
        country: page.country,
        date,
        size: shelf.items.length,
        capturedAt,
      },
      update: { size: shelf.items.length, capturedAt },
    });
    if (shelf.items.length === 0) return 0;
    await tx.shelfEntry.createMany({
      data: shelf.items.map((item, index) => ({
        store: page.store,
        hostStoreAppId: page.storeAppId,
        country: page.country,
        date,
        position: index + 1,
        shelf: shelf.shelf,
        listedStoreAppId: item.storeAppId,
        title: item.title,
        ...(item.developer !== undefined ? { developer: item.developer } : {}),
        ...(item.iconUrl !== undefined ? { iconUrl: item.iconUrl } : {}),
        capturedAt,
      })),
    });
    return shelf.items.length;
  }
}

function utcDateOf(capturedAt: Date): Date {
  return new Date(
    Date.UTC(
      capturedAt.getUTCFullYear(),
      capturedAt.getUTCMonth(),
      capturedAt.getUTCDate(),
    ),
  );
}
