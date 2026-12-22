import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { App, AppSnapshot, Store } from '@prisma/client';
import { JobsOptions, Queue } from 'bullmq';
import {
  AppStoreLocalization,
  LocalizationDetectionResult,
} from '@asobeast/shared';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { enqueueReplacingFailed } from '../jobs/enqueue-replacing-failed';
import { DEFERRED_JOB_OPTIONS } from '../jobs/job-options';
import {
  DetectLocalizationPayload,
  detectLocalizationJobId,
  JOBS,
  QUEUES,
  utcDateKey,
} from '../jobs/jobs.types';
import { recordAppLocalizations } from '../keywords/app-localization-records';
import { AppLocalizationsService } from '../keywords/app-localizations.service';
import { ensureKeywordFieldApp } from '../keywords/keywords.support';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAppNotFoundError } from '../store-providers/errors';
import { extractRawFacts } from '../store-providers/raw-facts';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { HOME_LISTING, listingIn, NEWEST_FIRST } from './listing';
import { latestListingTexts } from './listing-texts';
import { detectionCandidates } from './localization-candidates';
import { servesLocalization } from './localization-served';

const DETECTION_DEDUPE_SECONDS = 24 * 60 * 60;

const DETECTION_JOB_OPTIONS = {
  ...DEFERRED_JOB_OPTIONS,
  removeOnComplete: { age: DETECTION_DEDUPE_SECONDS },
} satisfies JobsOptions;

@Injectable()
export class LocalizationDetection {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: StoreProviderRegistry,
    private readonly shipped: AppLocalizationsService,
    private readonly workspace: WorkspaceContext,
    @InjectQueue(QUEUES.APP_STORE) private readonly queue: Queue,
  ) {}

  async request(
    appId: string,
    spend: () => Promise<void>,
    capturedIn?: string,
  ): Promise<LocalizationDetectionResult> {
    const app = await ensureKeywordFieldApp(this.prisma, appId);
    if (!(await this.isProbed(appId))) return { queued: 0, candidates: [] };
    const { home, markets, localizations } = await this.shipped.list(appId);
    const probed = capturedIn ? [...markets, capturedIn] : markets;
    const [listings, latest] = await Promise.all([
      latestListingTexts(this.prisma, appId, home, probed),
      this.prisma.appSnapshot.findFirst({
        where: { appId, ...HOME_LISTING },
        orderBy: NEWEST_FIRST,
        select: { raw: true },
      }),
    ]);
    const languages = extractRawFacts(app.store, latest?.raw).languages;
    const candidates = detectionCandidates({
      home,
      markets: probed,
      listedMarkets: new Set(listings.keys()),
      shipped: new Set(localizations.map((item) => item.localization)),
      languages: languages.length > 0 ? languages : null,
    });
    const date = utcDateKey();
    const idOf = (localization: string) =>
      detectLocalizationJobId(appId, localization, date);
    const open = await Promise.all(
      candidates.map(({ localization }) => this.isOpen(idOf(localization))),
    );
    const fresh = candidates.filter((_, index) => open[index]);
    const answer = (queued: number): LocalizationDetectionResult => ({
      queued,
      candidates: candidates.map(({ localization }) => localization),
    });
    if (fresh.length === 0) return answer(0);

    await spend();
    const scope = this.workspace.scopeFor('a localization detection');
    const added = await Promise.all(
      fresh.map(({ localization, country }) =>
        enqueueReplacingFailed(
          this.queue,
          JOBS.DETECT_LOCALIZATION,
          {
            appId,
            localization,
            country,
            ...scope,
          } satisfies DetectLocalizationPayload,
          { ...DETECTION_JOB_OPTIONS, jobId: idOf(localization) },
        ),
      ),
    );
    return answer(added.filter(Boolean).length);
  }

  async probe({
    appId,
    localization,
    country,
  }: DetectLocalizationPayload): Promise<void> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        workspaceId: true,
        store: true,
        storeAppId: true,
        country: true,
        isCompetitor: true,
      },
    });
    if (!app || app.store !== Store.APP_STORE || app.isCompetitor) return;
    const markets = [...new Set([country, app.country])];
    const stored = await Promise.all(
      markets.map((market) =>
        this.prisma.appSnapshot.findFirst({
          where: { appId, ...listingIn(app.country, market) },
          orderBy: NEWEST_FIRST,
        }),
      ),
    );
    if (!stored.every((listing) => listing !== null)) return;
    const listings = stored.map((listing, index) => ({
      listing,
      market: markets[index],
    }));
    if (!(await this.isServed(app, listings, country, localization))) return;
    await recordAppLocalizations(this.prisma, [
      {
        appId,
        workspaceId: app.workspaceId,
        localization,
        origin: 'detected',
      },
    ]);
  }

  private async isServed(
    { store, storeAppId }: Pick<App, 'store' | 'storeAppId'>,
    listings: { listing: AppSnapshot; market: string }[],
    country: string,
    localization: AppStoreLocalization,
  ): Promise<boolean> {
    const provider = this.registry.get(store);
    try {
      const served = await provider.getApp(storeAppId, country, localization);
      for (const { listing, market } of listings) {
        const fallback =
          (listing.version ?? null) === (served.version ?? null)
            ? listing
            : await provider.getApp(storeAppId, market);
        if (!servesLocalization(store, fallback, served)) return false;
      }
      return true;
    } catch (error: unknown) {
      if (error instanceof StoreAppNotFoundError) return false;
      throw error;
    }
  }

  private async isProbed(appId: string): Promise<boolean> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { isCompetitor: true, delistedAt: true },
    });
    return app !== null && !app.isCompetitor && app.delistedAt === null;
  }

  private async isOpen(jobId: string): Promise<boolean> {
    const job = await this.queue.getJob(jobId);
    return job === undefined || (await job.isFailed());
  }
}
