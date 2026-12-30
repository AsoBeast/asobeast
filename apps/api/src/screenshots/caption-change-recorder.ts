import { Injectable } from '@nestjs/common';
import { ChangesService } from '../changes/changes.service';
import { listingIn } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import {
  compareCaptions,
  isSettled,
  type SettledScreenshot,
} from './caption-comparison';

interface SnapshotRef {
  id: string;
  appId: string;
  capturedAt: Date;
  listing: { home: string; market: string; localization: string | null };
}

@Injectable()
export class CaptionChangeRecorder {
  constructor(
    private readonly prisma: PrismaService,
    private readonly changes: ChangesService,
  ) {}

  async record(snapshot: SnapshotRef): Promise<void> {
    const current = await this.rows(snapshot.id);
    if (!isSettled(current)) return;
    const previous = await this.prisma.appSnapshot.findFirst({
      where: {
        appId: snapshot.appId,
        ...listingIn(
          snapshot.listing.home,
          snapshot.listing.market,
          snapshot.listing.localization,
        ),
        capturedAt: { lt: snapshot.capturedAt },
      },
      orderBy: { capturedAt: 'desc' },
      select: { id: true },
    });
    if (previous) {
      await this.compare(snapshot, await this.rows(previous.id), current);
    }
    const next = await this.prisma.appSnapshot.findFirst({
      where: {
        appId: snapshot.appId,
        ...listingIn(
          snapshot.listing.home,
          snapshot.listing.market,
          snapshot.listing.localization,
        ),
        capturedAt: { gt: snapshot.capturedAt },
      },
      orderBy: { capturedAt: 'asc' },
      select: { id: true, capturedAt: true },
    });
    if (next) {
      await this.compare(
        { ...next, appId: snapshot.appId, listing: snapshot.listing },
        current,
        await this.rows(next.id),
      );
    }
  }

  private async compare(
    later: SnapshotRef,
    before: SettledScreenshot[],
    after: SettledScreenshot[],
  ): Promise<void> {
    const comparison = compareCaptions(before, after);
    if (comparison === null) return;
    if (comparison.added.length + comparison.removed.length === 0) return;
    await this.changes.recordCaptionChange({
      appId: later.appId,
      listing: later.listing,
      since: later.capturedAt,
      ...comparison,
    });
  }

  private rows(snapshotId: string): Promise<SettledScreenshot[]> {
    return this.prisma.snapshotScreenshot.findMany({
      where: { snapshotId },
      orderBy: { position: 'asc' },
      select: {
        position: true,
        assetKey: true,
        status: true,
        caption: true,
        recipe: true,
      },
    });
  }
}
