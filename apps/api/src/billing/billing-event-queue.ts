import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { enqueueReplacingFinished } from '../jobs/enqueue-replacing-failed';
import { BILLING_EVENT_JOB_OPTIONS } from '../jobs/job-options';
import { JOBS, QUEUES } from '../jobs/jobs.types';

@Injectable()
export class BillingEventQueue {
  constructor(@InjectQueue(QUEUES.BILLING) private readonly queue: Queue) {}

  async enqueue(eventId: string, attempt?: string): Promise<void> {
    const jobId = attempt
      ? `billing~${eventId}~${attempt}`
      : `billing~${eventId}`;
    await enqueueReplacingFinished(
      this.queue,
      JOBS.BILLING_EVENT,
      { eventId },
      { ...BILLING_EVENT_JOB_OPTIONS, jobId },
    );
  }
}
