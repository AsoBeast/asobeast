import { Injectable, Logger } from '@nestjs/common';
import { App, AppSnapshot, Store } from '@prisma/client';
import {
  AppStoreLocalization,
  keywordFieldLocalizations,
  readLocalizations,
  SnapshotChange,
} from '@asobeast/shared';
import { ChangesService } from '../changes/changes.service';
import { recordAppLocalizations } from '../keywords/app-localization-records';
import { PrismaService } from '../prisma/prisma.service';
import { ScreenshotQueue } from '../screenshots/screenshot-queue';
import { ScreenshotRecorder } from '../screenshots/screenshot-recorder';
import { ProxyEgress } from '../store-providers/egress/proxy-egress.service';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { STORE_CALL_MS } from '../store-providers/egress/proxy-pool.service';
import { StoreRequestError } from '../store-providers/errors';
import { extractRawFacts } from '../store-providers/raw-facts';
import { storeDeadlineEndsAt } from '../store-providers/store-deadline';
import { NormalizedApp } from '../store-providers/types';
import { snapshotIcon, toSnapshotData } from './apps.mapper';
import { toChangeSnapshot } from './change-snapshot';
import { withKnownSubtitle } from './known-subtitle';
import { listingIn, NEWEST_FIRST, storedMarket } from './listing';
import { lockListing } from './listing-lock';
import { LocalizationBackfillQueue } from './localization-backfill.queue';
import {
  ComparableListing,
  echoesDefaultPage,
  servesLocalization,
} from './localization-served';
import {
  capturedLocalizations,
  homeDefaultProbes,
  readOrder,
} from './market-localizations';
import { LocalizationProbe } from './home-default';
import { shippedLocalizations } from './shipped-localizations';
import { diffSnapshots, withRecordedChanges } from './snapshot-diff';

export type ListedApp = Pick<
  App,
  | 'id'
  | 'workspaceId'
  | 'store'
  | 'storeAppId'
  | 'country'
  | 'defaultLocalization'
  | 'isCompetitor'
>;

export interface FailedRead {
  localization: AppStoreLocalization;
  error: unknown;
}

export interface LocalizedCapture {
  changes: SnapshotChange[];
  listings: ComparableListing[];
  probes: LocalizationProbe[];
  failed: FailedRead[];
  complete: boolean;
}

interface LocalizationRead {
  changes: SnapshotChange[];
  listing: ComparableListing;
  echoed: boolean;
}

interface LocalizedListing {
  market: string;
  localization: AppStoreLocalization;
}

const reason = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const onRequestPath = (): boolean => storeDeadlineEndsAt() !== null;

const fitsBeforeDeadline = (now: number): boolean => {
  const endsAt = storeDeadlineEndsAt();
  return endsAt === null || endsAt - now > STORE_CALL_MS;
};

@Injectable()
export class LocalizedListingCapture {
  private readonly logger = new Logger(LocalizedListingCapture.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: StoreProviderRegistry,
    private readonly egress: ProxyEgress,
    private readonly changes: ChangesService,
    private readonly screenshots: ScreenshotRecorder,
    private readonly screenshotQueue: ScreenshotQueue,
    private readonly backfill: LocalizationBackfillQueue,
  ) {}

  async plannedReads(
    app: ListedApp,
    market: string,
    fallback: ComparableListing,
  ): Promise<AppStoreLocalization[]> {
    if (app.store !== Store.APP_STORE) return [];
    const shipped =
      app.isCompetitor || readLocalizations(market).length < 2
        ? []
        : await shippedLocalizations(this.prisma, app);
    const [suspect = null] = homeDefaultProbes(app, market, fallback);
    return readOrder(
      capturedLocalizations(market, suspect ? [...shipped, suspect] : shipped),
      suspect,
      extractRawFacts(app.store, fallback.raw).languages,
    );
  }

  async capture(
    app: ListedApp,
    market: string,
    fallback: ComparableListing,
    localizations?: readonly AppStoreLocalization[],
  ): Promise<LocalizedCapture> {
    const captured: Omit<LocalizedCapture, 'complete'> = {
      changes: [],
      listings: [],
      probes: [],
      failed: [],
    };
    const planned =
      localizations ?? (await this.plannedReads(app, market, fallback));
    for (const [index, localization] of planned.entries()) {
      if (!fitsBeforeDeadline(Date.now())) {
        this.leaveForLater(app, market, planned.slice(index), captured.failed);
        break;
      }
      try {
        const read = await this.captureOne(app, market, localization, fallback);
        captured.changes.push(...read.changes);
        captured.listings.push(read.listing);
        captured.probes.push({ localization, echoed: read.echoed });
      } catch (error: unknown) {
        captured.failed.push({ localization, error });
        this.logger.warn(
          `could not capture the ${localization} listing of ${app.id} in ${market}, so ${
            onRequestPath()
              ? 'it is read again in the background'
              : 'it waits for the next refresh'
          }: ${reason(error)}`,
        );
      }
    }
    if (captured.failed.length > 0 && onRequestPath()) {
      await this.backfill.request(app.id, market);
    }
    return { ...captured, complete: captured.failed.length === 0 };
  }

  private leaveForLater(
    app: ListedApp,
    market: string,
    unread: readonly AppStoreLocalization[],
    failed: FailedRead[],
  ): void {
    const error = new StoreRequestError(
      app.store,
      'page',
      'not read before the store deadline',
    );
    failed.push(...unread.map((localization) => ({ localization, error })));
    this.logger.warn(
      `left the ${unread.join(', ')} listings of ${app.id} in ${market} unread before the store deadline, so they are read again in the background`,
    );
  }

  private async captureOne(
    app: ListedApp,
    market: string,
    localization: AppStoreLocalization,
    fallback: ComparableListing,
  ): Promise<LocalizationRead> {
    const normalized = await this.egress.through(app.store, market, () =>
      this.registry.get(app.store).getApp(app.storeAppId, market, localization),
    );
    const previous = await this.prisma.appSnapshot.findFirst({
      where: { appId: app.id, ...listingIn(app.country, market, localization) },
      orderBy: NEWEST_FIRST,
    });
    if (!previous && normalized.subtitleUnavailable) {
      throw new Error('its product page did not answer');
    }
    const echoed = echoesDefaultPage(app.store, fallback, normalized);
    if (!previous && !servesLocalization(app.store, fallback, normalized)) {
      return { changes: [], listing: normalized, echoed };
    }
    const snapshot = await this.store(
      app,
      { market, localization },
      normalized,
      previous,
    );
    const recorded = await this.changes.recordMarketRefresh(
      app.id,
      { home: app.country, market, localization },
      previous
        ? toChangeSnapshot(
            previous,
            snapshotIcon(app.store, previous),
            app.store,
          )
        : null,
      toChangeSnapshot(snapshot, snapshotIcon(app.store, snapshot), app.store),
    );
    return {
      changes: withRecordedChanges(
        diffSnapshots(previous, snapshot),
        recorded,
      ).map((change) => ({ ...change, localization })),
      listing: normalized,
      echoed,
    };
  }

  private async store(
    app: ListedApp,
    { market, localization }: LocalizedListing,
    normalized: NormalizedApp,
    previous: AppSnapshot | null,
  ): Promise<AppSnapshot> {
    let pending = 0;
    const snapshot = await this.prisma.withTransaction(async (tx) => {
      await lockListing(tx, app.id, market);
      const stored =
        previous ??
        (await tx.appSnapshot.findFirst({
          where: {
            appId: app.id,
            ...listingIn(app.country, market, localization),
          },
          orderBy: NEWEST_FIRST,
        }));
      const created = await tx.appSnapshot.create({
        data: toSnapshotData(
          app.id,
          withKnownSubtitle(normalized, stored?.subtitle ?? null),
          storedMarket(app.country, market),
          localization,
        ),
      });
      pending = await this.screenshots.record(
        tx,
        { store: app.store, country: market, localization },
        created,
      );
      if (
        !stored &&
        !app.isCompetitor &&
        localization !== keywordFieldLocalizations(app.country)[0]
      ) {
        await recordAppLocalizations(tx, [
          {
            appId: app.id,
            workspaceId: app.workspaceId,
            localization,
            origin: 'detected',
          },
        ]);
      }
      return created;
    });
    if (pending > 0) await this.screenshotQueue.request(app.id, snapshot.id);
    return snapshot;
  }
}
