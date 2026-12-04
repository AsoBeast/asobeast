import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { captureLocalizationsJobId, QUEUES } from '../jobs/jobs.types';
import { queuedJobPending } from '../jobs/queued-job-pending';
import { KeywordApp } from './keywords.support';

@Injectable()
export class LocalizationCapturePending {
  constructor(
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
  ) {}

  inHomeMarket(app: Pick<KeywordApp, 'id' | 'country'>): Promise<boolean> {
    return queuedJobPending(
      this.appStoreQueue,
      captureLocalizationsJobId(app.id, app.country),
    );
  }
}
