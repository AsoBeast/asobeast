import { Injectable } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import { AppsService } from '../apps/apps.service';
import { LocalizationBackfill } from '../apps/localization-backfill.service';
import { LocalizationDetection } from '../apps/localization-detection.service';
import { SubtitleBackfill } from '../apps/subtitle-backfill.service';
import { CollectionEligibility } from '../auth/collection-eligibility.service';
import { CategoryRanksService } from '../category-ranks/category-ranks.service';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { DiscoveryCheck } from '../keyword-discovery/discovery-check.service';
import { KeywordInspectionRunner } from '../keyword-inspections/keyword-inspection.runner';
import { SpiderService } from '../keywords/spider.service';
import { RankingsService } from '../rankings/rankings.service';
import { ReviewsService } from '../reviews/reviews.service';
import { ScoringService } from '../scoring/scoring.service';
import { ProxyEgress } from '../store-providers/egress/proxy-egress.service';
import { jobStore, JobTargetCountry } from './job-target-country';
import {
  CaptureLocalizationsPayload,
  CheckCategoryPayload,
  CheckKeywordPayload,
  DetectLocalizationPayload,
  DiscoverKeywordPayload,
  InspectKeywordPayload,
  JOBS,
  RefreshAppPayload,
  ResolveSubtitlePayload,
  ScoreKeywordPayload,
  SpiderProbePayload,
  SyncReviewsPayload,
} from './jobs.types';
import { requireJobScope } from './job-workspace';
import { isFinalAttempt } from './final-attempt';
import { busyPoolRetryAt } from './busy-pool';

const ELIGIBILITY_GATED_JOBS: ReadonlySet<string> = new Set([
  JOBS.SPIDER_PROBE,
  JOBS.DETECT_LOCALIZATION,
  JOBS.DISCOVER_KEYWORD,
  JOBS.INSPECT_KEYWORD,
]);

@Injectable()
export class StoreJobsHandler {
  constructor(
    private readonly apps: AppsService,
    private readonly rankings: RankingsService,
    private readonly scoring: ScoringService,
    private readonly categoryRanks: CategoryRanksService,
    private readonly reviews: ReviewsService,
    private readonly spider: SpiderService,
    private readonly workspace: WorkspaceContext,
    private readonly egress: ProxyEgress,
    private readonly targetCountry: JobTargetCountry,
    private readonly subtitles: SubtitleBackfill,
    private readonly eligibility: CollectionEligibility,
    private readonly localizations: LocalizationDetection,
    private readonly discoveryCheck: DiscoveryCheck,
    private readonly inspections: KeywordInspectionRunner,
    private readonly localizationBackfill: LocalizationBackfill,
  ) {}

  async handle(job: Job): Promise<void> {
    await this.workspace.runScope(requireJobScope(job), async () => {
      if (!(await this.mayCollect(job))) {
        await this.skipped(job);
        return;
      }
      try {
        const country = await this.targetCountry.of(job);
        await this.egress.through(jobStore(job), country, () =>
          this.dispatch(job),
        );
      } catch (error) {
        await this.abandoned(job, error);
        throw error;
      }
    });
  }

  private async skipped(job: Job): Promise<void> {
    if (job.name === JOBS.INSPECT_KEYWORD) {
      await this.inspections.refuse(
        (job.data as InspectKeywordPayload).inspectionId,
      );
    }
  }

  private async abandoned(job: Job, error: unknown): Promise<void> {
    if (
      job.name === JOBS.INSPECT_KEYWORD &&
      isFinalAttempt(job) &&
      busyPoolRetryAt(job, error) === null
    ) {
      await this.inspections.fail(
        (job.data as InspectKeywordPayload).inspectionId,
        error,
      );
    }
  }

  private mayCollect(job: Job): Promise<boolean> {
    if (job.name === JOBS.SCORE_KEYWORD) {
      return this.eligibility.scoresKeyword(
        (job.data as ScoreKeywordPayload).keywordId,
      );
    }
    if (ELIGIBILITY_GATED_JOBS.has(job.name)) {
      return this.eligibility.forWorkspace();
    }
    return Promise.resolve(true);
  }

  private async dispatch(job: Job): Promise<void> {
    switch (job.name) {
      case JOBS.REFRESH_APP: {
        const { appId, country } = job.data as RefreshAppPayload;
        await this.apps.refreshListing(appId, country);
        return;
      }
      case JOBS.RESOLVE_SUBTITLE:
        await this.subtitles.resolve(resolveSubtitlePayloadOf(job));
        return;
      case JOBS.CAPTURE_LOCALIZATIONS:
        await this.localizationBackfill.resolve(
          captureLocalizationsPayloadOf(job),
        );
        return;
      case JOBS.CHECK_KEYWORD:
        await this.rankings.checkKeyword(
          (job.data as CheckKeywordPayload).keywordId,
          isFinalAttempt(job),
        );
        return;
      case JOBS.CHECK_CATEGORY:
        await this.categoryRanks.checkCategory(
          job.data as CheckCategoryPayload,
          isFinalAttempt(job),
        );
        return;
      case JOBS.SCORE_KEYWORD:
        await this.scoring.scoreKeyword(
          (job.data as ScoreKeywordPayload).keywordId,
        );
        return;
      case JOBS.INSPECT_KEYWORD:
        await this.inspections.run(
          (job.data as InspectKeywordPayload).inspectionId,
        );
        return;
      case JOBS.SYNC_REVIEWS:
        await this.reviews.syncReviews(
          job.data as SyncReviewsPayload,
          isFinalAttempt(job),
        );
        return;
      case JOBS.SPIDER_PROBE:
        await this.spider.runSpiderProbe(job.data as SpiderProbePayload);
        return;
      case JOBS.DETECT_LOCALIZATION:
        await this.localizations.probe(job.data as DetectLocalizationPayload);
        return;
      case JOBS.DISCOVER_KEYWORD:
        await this.discoveryCheck.run(
          job.data as DiscoverKeywordPayload,
          isFinalAttempt(job),
        );
        return;
      default:
        throw new Error(`Unknown job ${job.name}`);
    }
  }
}

function resolveSubtitlePayloadOf(job: Job): ResolveSubtitlePayload {
  const data: unknown = job.data;
  if (
    typeof data !== 'object' ||
    data === null ||
    !('appId' in data) ||
    !('snapshotId' in data) ||
    !isId(data.appId) ||
    !isId(data.snapshotId)
  ) {
    throw new UnrecoverableError(
      `Job ${job.name} #${job.id ?? 'unknown'} carries no appId or snapshotId`,
    );
  }
  return {
    ...requireJobScope(job),
    appId: data.appId,
    snapshotId: data.snapshotId,
  };
}

function captureLocalizationsPayloadOf(job: Job): CaptureLocalizationsPayload {
  const data: unknown = job.data;
  if (
    typeof data !== 'object' ||
    data === null ||
    !('appId' in data) ||
    !('country' in data) ||
    !isId(data.appId) ||
    !isId(data.country)
  ) {
    throw new UnrecoverableError(
      `Job ${job.name} #${job.id ?? 'unknown'} carries no appId or country`,
    );
  }
  return {
    ...requireJobScope(job),
    appId: data.appId,
    country: data.country,
  };
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}
