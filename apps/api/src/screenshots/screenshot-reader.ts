import { Inject, Injectable, Logger } from '@nestjs/common';
import type { SnapshotScreenshot } from '@prisma/client';
import { EVERY_LISTING, listingMarket } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import { ScreenshotFetchError } from '../store-providers/errors';
import { ScreenshotImageSource } from '../store-providers/screenshot-image.source';
import { CaptionChangeRecorder } from './caption-change-recorder';
import { type PreparedImage, prepareForOcr } from './image-preprocess';
import { OCR_ENGINE, type OcrEngine } from './ocr-engine';
import { type OcrLanguage, ocrRecipe } from './ocr-languages';
import { readCaption } from './read-caption';
import { ScreenshotPolicy } from './screenshot-policy';
import { type CachedText, ScreenshotTextCache } from './screenshot-text-cache';

export const MAX_UNDELIVERED = 3;

export interface ReadAttempt {
  made: number;
  final: boolean;
}

const isUndelivered = (error: unknown): error is ScreenshotFetchError =>
  error instanceof ScreenshotFetchError && error.retryable;

const inTurn = (
  rows: SnapshotScreenshot[],
  attemptsMade: number,
): SnapshotScreenshot[] => {
  const lastPosition = rows.at(-1)?.position ?? 1;
  const asked = (attemptsMade * MAX_UNDELIVERED) % lastPosition;
  return [
    ...rows.filter((row) => row.position > asked),
    ...rows.filter((row) => row.position <= asked),
  ];
};

@Injectable()
export class ScreenshotReader {
  private readonly logger = new Logger(ScreenshotReader.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ScreenshotPolicy,
    private readonly cache: ScreenshotTextCache,
    private readonly source: ScreenshotImageSource,
    @Inject(OCR_ENGINE) private readonly engine: OcrEngine,
    private readonly captionChanges: CaptionChangeRecorder,
  ) {}

  async read(snapshotId: string, attempt: ReadAttempt): Promise<void> {
    const snapshot = await this.prisma.appSnapshot.findFirst({
      where: { id: snapshotId, ...EVERY_LISTING },
      select: {
        id: true,
        appId: true,
        capturedAt: true,
        country: true,
        localization: true,
        app: { select: { store: true, country: true } },
      },
    });
    if (!snapshot) return;

    const listing = {
      home: snapshot.app.country,
      market: listingMarket(snapshot.app.country, snapshot.country),
      localization: snapshot.localization,
    };
    const languages = this.policy.languagesFor({
      store: snapshot.app.store,
      country: listing.market,
      localization: listing.localization,
    });
    if (languages.length === 0) {
      await this.prisma.snapshotScreenshot.updateMany({
        where: { snapshotId, status: 'pending' },
        data: { status: 'skipped' },
      });
      return;
    }
    const recipe = ocrRecipe(languages);
    const pending = await this.prisma.snapshotScreenshot.findMany({
      where: { snapshotId, status: 'pending' },
      orderBy: { position: 'asc' },
    });
    const undelivered = await this.readRows(
      inTurn(pending, attempt.made),
      languages,
      recipe,
    );
    if (undelivered !== null) {
      if (!attempt.final) throw undelivered;
      await this.abandon(snapshotId);
    }
    await this.captionChanges.record({
      id: snapshot.id,
      appId: snapshot.appId,
      capturedAt: snapshot.capturedAt,
      listing,
    });
    if (undelivered !== null) throw undelivered;
  }

  async abandon(snapshotId: string): Promise<void> {
    await this.prisma.snapshotScreenshot.updateMany({
      where: { snapshotId, status: 'pending' },
      data: { status: 'failed' },
    });
  }

  private async readRows(
    rows: SnapshotScreenshot[],
    languages: OcrLanguage[],
    recipe: string,
  ): Promise<ScreenshotFetchError | null> {
    const undelivered: ScreenshotFetchError[] = [];
    for (const row of rows) {
      if (undelivered.length === MAX_UNDELIVERED) break;
      try {
        await this.readRow(row, languages, recipe);
      } catch (error) {
        if (!isUndelivered(error)) throw error;
        this.logger.warn(
          `screenshot ${row.position} of snapshot ${row.snapshotId} was not delivered`,
          error,
        );
        undelivered.push(error);
      }
    }
    return undelivered.at(-1) ?? null;
  }

  private async readRow(
    row: SnapshotScreenshot,
    languages: OcrLanguage[],
    recipe: string,
  ): Promise<void> {
    const text =
      (await this.cache.find(row.assetKey, recipe)) ??
      (await this.recognize(row, languages, recipe));
    await this.prisma.snapshotScreenshot.update({
      where: {
        snapshotId_position: {
          snapshotId: row.snapshotId,
          position: row.position,
        },
      },
      data:
        text === null
          ? { status: 'failed', readAt: new Date() }
          : {
              status: text.status,
              caption: text.caption,
              recipe,
              readAt: new Date(),
            },
    });
  }

  private async recognize(
    row: SnapshotScreenshot,
    languages: OcrLanguage[],
    recipe: string,
  ): Promise<CachedText | null> {
    const prepared = await this.download(row);
    if (prepared === null) return null;
    const { caption, timedOut } = await readCaption(
      this.engine,
      prepared,
      languages,
    );
    if (timedOut.length > 0) {
      this.logger.warn(
        `screenshot ${row.position} of snapshot ${row.snapshotId} (${row.assetKey}) took too long to read in its ${timedOut.join(' and ')} pass`,
      );
    }
    if (timedOut.length === prepared.passes.length) return null;
    return this.cache.store({
      assetKey: row.assetKey,
      recipe,
      status: caption === null ? 'blank' : 'read',
      caption,
      engine: this.engine.name,
    });
  }

  private async download(
    row: SnapshotScreenshot,
  ): Promise<PreparedImage | null> {
    try {
      return await prepareForOcr(await this.source.read(row.url));
    } catch (error) {
      if (isUndelivered(error)) throw error;
      this.logger.warn(
        `screenshot ${row.position} of snapshot ${row.snapshotId} cannot be read`,
        error,
      );
      return null;
    }
  }
}
