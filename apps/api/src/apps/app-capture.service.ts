import { ConflictException, Injectable } from '@nestjs/common';
import { App, AppSnapshot, Prisma, Store } from '@prisma/client';
import { QuotaAdmission } from '../auth/quota.service';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { ScreenshotQueue } from '../screenshots/screenshot-queue';
import { ScreenshotRecorder } from '../screenshots/screenshot-recorder';
import {
  ANY_FREE_ENDPOINT,
  ProxyEgress,
} from '../store-providers/egress/proxy-egress.service';
import { UnsearchableAppError } from '../store-providers/errors';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { toSnapshotData } from './apps.mapper';
import { SubtitleBackfill } from './subtitle-backfill.service';
import { ShelfRecorder } from './shelf-recorder';
import { newestSnapshots } from './newest-home-snapshots';

type Tx = Prisma.TransactionClient | PrismaService;

const IDENTITY_LOCK = 6_120_477;

export interface CaptureOptions {
  primaryAppId?: string;
  admit?: QuotaAdmission;
  spend?: () => Promise<void>;
}

@Injectable()
export class AppCaptureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: StoreProviderRegistry,
    private readonly workspace: WorkspaceContext,
    private readonly egress: ProxyEgress,
    private readonly subtitles: SubtitleBackfill,
    private readonly screenshots: ScreenshotRecorder,
    private readonly screenshotQueue: ScreenshotQueue,
    private readonly shelfEntries: ShelfRecorder,
  ) {}

  async capture(
    store: Store,
    storeAppId: string,
    country: string,
    options: CaptureOptions = {},
  ): Promise<{ app: App; snapshot: AppSnapshot }> {
    const { primaryAppId, admit, spend } = options;
    const workspaceId = this.workspace.require('an app import');
    const identity = { workspaceId, store, storeAppId, country };
    await this.assertFreeToClaim(identity, primaryAppId);
    await spend?.();

    const normalized = await this.egress.through(
      store,
      country,
      () => this.registry.get(store).getApp(storeAppId, country),
      ANY_FREE_ENDPOINT,
    );
    if (!normalized.searchable) {
      throw new UnsearchableAppError(normalized.title);
    }

    let pending = 0;
    const captured = await this.prisma.withTransaction(async (tx) => {
      const persist = async () => {
        await this.serializeIdentity(tx, identity);
        await this.assertFreeToClaim(identity, primaryAppId, tx);
        const tracked = await this.alreadyTracked(tx, identity);
        if (tracked) return tracked;

        const app = await tx.app.upsert({
          where: {
            workspaceId_store_storeAppId_country: {
              workspaceId,
              store,
              storeAppId,
              country,
            },
          },
          create: {
            workspaceId,
            store,
            storeAppId,
            country,
            name: normalized.title,
            iconUrl: normalized.iconUrl,
            isCompetitor: primaryAppId !== undefined,
            primaryAppId,
            importPending: primaryAppId === undefined,
          },
          update: {
            name: normalized.title,
            iconUrl: normalized.iconUrl,
            delistedAt: null,
            importPending: primaryAppId === undefined,
          },
        });

        const snapshot = await tx.appSnapshot.create({
          data: toSnapshotData(app.id, normalized),
        });
        await this.shelfEntries.record(
          tx,
          { store, storeAppId, country },
          snapshot.capturedAt,
          normalized.similarShelf,
        );
        pending = await this.screenshots.record(tx, app, snapshot);

        return { app, snapshot };
      };

      return admit ? admit(tx, persist) : persist();
    });

    if (pending > 0) {
      await this.screenshotQueue.request(captured.app.id, captured.snapshot.id);
    }

    if (normalized.subtitleUnavailable && captured.snapshot.subtitle === null) {
      await this.subtitles.request(captured.app, captured.snapshot);
    }
    return captured;
  }

  private async alreadyTracked(
    tx: Prisma.TransactionClient,
    identity: AppIdentity,
  ): Promise<{ app: App; snapshot: AppSnapshot } | null> {
    const app = await tx.app.findUnique({
      where: { workspaceId_store_storeAppId_country: identity },
    });
    if (!app) return null;
    const snapshot = (await newestSnapshots(tx, [app.id])).get(app.id);
    return snapshot ? { app, snapshot } : null;
  }

  private serializeIdentity(
    tx: Prisma.TransactionClient,
    identity: AppIdentity,
  ): Promise<number> {
    const key = `${identity.workspaceId}~${identity.store}~${identity.storeAppId}~${identity.country}`;
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(${IDENTITY_LOCK}, hashtext(${key}))`;
  }

  private async assertFreeToClaim(
    identity: AppIdentity,
    primaryAppId: string | undefined,
    tx: Tx = this.prisma,
  ): Promise<void> {
    const existing = await tx.app.findUnique({
      where: { workspaceId_store_storeAppId_country: identity },
      select: { isCompetitor: true, primaryAppId: true },
    });
    if (!existing) return;

    const claim = collides(existing, primaryAppId);
    if (claim) {
      throw new ConflictException(
        `${identity.storeAppId} is ${claim} in ${identity.country}. Remove it there before claiming it here.`,
      );
    }
  }
}

interface AppIdentity {
  workspaceId: string;
  store: Store;
  storeAppId: string;
  country: string;
}

function collides(
  existing: { isCompetitor: boolean; primaryAppId: string | null },
  primaryAppId: string | undefined,
): string | null {
  if (primaryAppId === undefined) {
    return existing.isCompetitor ? 'already tracked as a competitor' : null;
  }
  if (!existing.isCompetitor) return 'already tracked as an app';
  if (existing.primaryAppId !== primaryAppId) {
    return 'already a competitor of another app';
  }
  return null;
}
