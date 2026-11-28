import { Injectable, Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoreReportQueue } from '../store-connect/store-report-queue';
import {
  CapturedDefault,
  DefaultLocalizationRecorder,
} from './default-localization-recorder';
import { ComparableListing } from './localization-served';
import {
  ListedApp,
  LocalizedCapture,
} from './localized-listing-capture.service';
import { MarketLocalizationRecorder } from './market-localization-recorder';

export type CapturedListing = ComparableListing & CapturedDefault;

export interface LocalizedSettlement {
  app: ListedApp;
  market: string;
  listing: CapturedListing;
  localized: LocalizedCapture;
  released: boolean;
}

@Injectable()
export class LocalizedCaptureSettlement {
  private readonly logger = new Logger(LocalizedCaptureSettlement.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly keywords: KeywordsService,
    private readonly recorder: MarketLocalizationRecorder,
    private readonly defaults: DefaultLocalizationRecorder,
    private readonly storeReports: StoreReportQueue,
  ) {}

  async settle({
    app,
    market,
    listing,
    localized,
    released,
  }: LocalizedSettlement): Promise<void> {
    await this.recorder.record(app, market, listing, localized);
    const defaultLocalization = await this.defaults.record(
      app,
      market,
      listing,
      localized,
    );
    if (market !== app.country) return;
    await this.keywords.syncFromLaterSnapshot(app.id);
    if (await this.fieldsNeedImport(app, released, defaultLocalization)) {
      try {
        await this.storeReports.enqueue(app.workspaceId, app.store);
      } catch (error: unknown) {
        this.logger.warn(
          `the keyword field import of app ${app.id} waits for the next sync: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private async fieldsNeedImport(
    app: ListedApp,
    released: boolean,
    defaultLocalization: string | null,
  ): Promise<boolean> {
    if (app.store !== Store.APP_STORE || app.isCompetitor) return false;
    const renamed = defaultLocalization !== app.defaultLocalization;
    if (!released && !renamed) return false;
    const synced = await this.prisma.keywordFieldSync.findFirst({
      where: { appId: app.id },
      select: { appId: true },
    });
    return synced !== null;
  }
}
