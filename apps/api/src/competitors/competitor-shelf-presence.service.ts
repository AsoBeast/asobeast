import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import { ShelfPresence, ShelfPresencePage, utcDayOf } from '@asobeast/shared';
import { LATEST_HOME_LISTING } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';

interface ShelfHost {
  id: string;
  storeAppId: string;
  name: string | null;
  iconUrl: string | null;
  snapshots: { capturedAt: Date }[];
}

interface ShelfRow {
  hostStoreAppId: string;
  date: Date;
  position: number;
}

interface ShelfReadRow {
  hostStoreAppId: string;
  date: Date;
  size: number;
  capturedAt: Date;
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

    const [competitors, rows, reads] = await this.loadReport(app);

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

    const pages = competitors
      .map((competitor) =>
        this.pageOf(
          competitor,
          rows.get(competitor.storeAppId) ?? [],
          reads.get(competitor.storeAppId) ?? [],
        ),
      )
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

  private loadReport(app: {
    id: string;
    country: string;
    storeAppId: string;
  }): Promise<
    [ShelfHost[], Map<string, ShelfRow[]>, Map<string, ShelfReadRow[]>]
  > {
    return this.prisma.withTransaction(
      async (
        tx,
      ): Promise<
        [ShelfHost[], Map<string, ShelfRow[]>, Map<string, ShelfReadRow[]>]
      > => {
        const competitors = await tx.app.findMany({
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
            snapshots: { ...LATEST_HOME_LISTING, select: { capturedAt: true } },
          },
        });
        if (competitors.length === 0) {
          return [competitors, new Map(), new Map()];
        }
        const hostIds = competitors.map((competitor) => competitor.storeAppId);
        const [rows, reads] = await Promise.all([
          tx.shelfEntry.findMany({
            where: {
              store: Store.APP_STORE,
              country: app.country,
              listedStoreAppId: app.storeAppId,
              hostStoreAppId: { in: hostIds },
            },
            select: { hostStoreAppId: true, date: true, position: true },
            orderBy: [{ date: 'asc' }],
          }),
          tx.shelfRead.findMany({
            where: {
              store: Store.APP_STORE,
              country: app.country,
              hostStoreAppId: { in: hostIds },
            },
            select: {
              hostStoreAppId: true,
              date: true,
              size: true,
              capturedAt: true,
            },
          }),
        ]);
        return [competitors, groupByHost(rows), groupByHost(reads)];
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private listedOn(rows: ShelfRow[], day: string | null): number | null {
    if (day === null) {
      return null;
    }
    let listed: ShelfRow | null = null;
    for (const row of rows) {
      if (utcDayOf(row.date) === day) {
        listed = row;
      }
    }
    return listed?.position ?? null;
  }

  private pageOf(
    competitor: ShelfHost,
    rows: ShelfRow[],
    reads: ShelfReadRow[],
  ): ShelfPresencePage {
    const newestRead =
      reads.length > 0
        ? reads.reduce((a, b) => (a.date > b.date ? a : b))
        : null;
    const capture = competitor.snapshots[0] ?? null;
    const latest =
      newestRead !== null &&
      (capture === null ||
        newestRead.capturedAt.getTime() >= capture.capturedAt.getTime())
        ? newestRead
        : null;
    const capturedOn = latest === null ? null : utcDayOf(latest.date);
    const seen = rows.map((row) => utcDayOf(row.date));

    return {
      appId: competitor.id,
      storeAppId: competitor.storeAppId,
      name: competitor.name,
      iconUrl: competitor.iconUrl,
      capturedOn,
      shelfSize: latest?.size ?? null,
      position: this.listedOn(rows, capturedOn),
      firstSeenOn:
        seen.length > 0 ? seen.reduce((a, b) => (a < b ? a : b)) : null,
      lastSeenOn:
        seen.length > 0 ? seen.reduce((a, b) => (a > b ? a : b)) : null,
    };
  }
}

function groupByHost<T extends { hostStoreAppId: string }>(
  rows: T[],
): Map<string, T[]> {
  const byHost = new Map<string, T[]>();
  for (const row of rows) {
    const group = byHost.get(row.hostStoreAppId);
    if (group) {
      group.push(row);
    } else {
      byHost.set(row.hostStoreAppId, [row]);
    }
  }
  return byHost;
}
