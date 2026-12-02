import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Store } from '@prisma/client';
import { ShelfPresence, ShelfPresencePage, utcDayOf } from '@asobeast/shared';
import { LATEST_HOME_LISTING } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';

interface ShelfHost {
  id: string;
  storeAppId: string;
  name: string | null;
  iconUrl: string | null;
  snapshots: {
    shelfItemCount: number | null;
    capturedAt: Date;
  }[];
}

interface ShelfRow {
  hostStoreAppId: string;
  date: Date;
  position: number;
}

const shelfRank = (page: ShelfPresencePage): number =>
  page.position === null ? 1 : 0;

@Injectable()
export class CompetitorShelfPresenceService {
  constructor(private readonly prisma: PrismaService) {}

  async shelfPresence(appId: string): Promise<ShelfPresence> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { id: true, store: true, storeAppId: true, country: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    if (app.store !== Store.APP_STORE) {
      throw new BadRequestException(
        'Shelf presence is only available for App Store apps',
      );
    }

    const competitors = await this.prisma.app.findMany({
      where: {
        primaryAppId: app.id,
        store: Store.APP_STORE,
        delistedAt: null,
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        storeAppId: true,
        name: true,
        iconUrl: true,
        snapshots: {
          ...LATEST_HOME_LISTING,
          select: { shelfItemCount: true, capturedAt: true },
        },
      },
    });
    if (competitors.length === 0) {
      return {
        appId: app.id,
        country: app.country,
        asOf: null,
        pagesRead: 0,
        onPages: 0,
        pages: [],
      };
    }

    const rows = await this.prisma.shelfEntry.findMany({
      where: {
        store: Store.APP_STORE,
        country: app.country,
        listedStoreAppId: app.storeAppId,
        hostStoreAppId: {
          in: competitors.map((competitor) => competitor.storeAppId),
        },
      },
      select: { hostStoreAppId: true, date: true, position: true },
    });

    const pages = competitors
      .map((competitor) => this.pageOf(competitor, rows))
      .sort(
        (left, right) =>
          shelfRank(left) - shelfRank(right) ||
          (left.position ?? 0) - (right.position ?? 0) ||
          (left.name ?? '').localeCompare(right.name ?? '') ||
          left.appId.localeCompare(right.appId),
      );

    return {
      appId: app.id,
      country: app.country,
      asOf: pages.reduce<string | null>(
        (latest, page) =>
          page.capturedOn !== null &&
          (latest === null || page.capturedOn > latest)
            ? page.capturedOn
            : latest,
        null,
      ),
      pagesRead: pages.filter((page) => page.capturedOn !== null).length,
      onPages: pages.filter((page) => page.position !== null).length,
      pages,
    };
  }

  private pageOf(competitor: ShelfHost, rows: ShelfRow[]): ShelfPresencePage {
    const snapshot = competitor.snapshots[0] ?? null;
    const read = snapshot !== null && snapshot.shelfItemCount !== null;
    const capturedOn = read ? utcDayOf(snapshot.capturedAt) : null;
    const seen = rows
      .filter((row) => row.hostStoreAppId === competitor.storeAppId)
      .map((row) => utcDayOf(row.date));

    return {
      appId: competitor.id,
      storeAppId: competitor.storeAppId,
      name: competitor.name,
      iconUrl: competitor.iconUrl,
      capturedOn,
      shelfSize: read ? snapshot.shelfItemCount : null,
      position:
        capturedOn === null
          ? null
          : (rows.find(
              (row) =>
                row.hostStoreAppId === competitor.storeAppId &&
                utcDayOf(row.date) === capturedOn,
            )?.position ?? null),
      firstSeenOn:
        seen.length > 0 ? seen.reduce((a, b) => (a < b ? a : b)) : null,
      lastSeenOn:
        seen.length > 0 ? seen.reduce((a, b) => (a > b ? a : b)) : null,
    };
  }
}
