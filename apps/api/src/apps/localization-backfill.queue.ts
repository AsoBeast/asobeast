import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { enqueueReplacingFailed } from '../jobs/enqueue-replacing-failed';
import { PAGE_RETRY_OPTIONS } from '../jobs/job-options';
import {
  CaptureLocalizationsPayload,
  captureLocalizationsJobId,
  JOBS,
  QUEUES,
} from '../jobs/jobs.types';

@Injectable()
export class LocalizationBackfillQueue {
  private readonly logger = new Logger(LocalizationBackfillQueue.name);

  constructor(
    private readonly workspace: WorkspaceContext,
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
  ) {}

  async request(appId: string, market: string): Promise<void> {
    const payload: CaptureLocalizationsPayload = {
      ...this.workspace.scopeFor('a localization backfill'),
      appId,
      country: market,
    };
    try {
      await enqueueReplacingFailed(
        this.appStoreQueue,
        JOBS.CAPTURE_LOCALIZATIONS,
        payload,
        {
          ...PAGE_RETRY_OPTIONS,
          removeOnComplete: true,
          jobId: captureLocalizationsJobId(appId, market),
        },
      );
    } catch (error: unknown) {
      this.logger.error(
        `could not queue the localization backfill of ${appId} in ${market}, so it waits for the next refresh: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
