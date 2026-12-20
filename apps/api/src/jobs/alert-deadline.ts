import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Store } from '@prisma/client';
import { Queue } from 'bullmq';
import { AlertFlushService } from '../alerts/alert-flush.service';
import { Env } from '../config/env';
import { ErrorTracking } from '../observability/error-tracking.service';
import { DailyRunLedger } from './daily-run-ledger';
import { DefaultAlertsRun } from './default-alerts-run';
import { JOB_OPTIONS, JOB_PRIORITY } from './job-options';
import {
  alertDeadlineJobId,
  AlertDeadlinePayload,
  JOBS,
  QUEUES,
} from './jobs.types';

const HOUR_MS = 3_600_000;

@Injectable()
export class AlertDeadline {
  private readonly logger = new Logger(AlertDeadline.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly ledger: DailyRunLedger,
    private readonly defaultAlerts: DefaultAlertsRun,
    private readonly alertFlush: AlertFlushService,
    private readonly tracking: ErrorTracking,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
    @InjectQueue(QUEUES.GPLAY) private readonly gplayQueue: Queue,
  ) {}

  async schedule(date: string): Promise<void> {
    if (this.hours === 0) return;
    await this.pipelineQueue.add(
      JOBS.ALERT_DEADLINE,
      { date } satisfies AlertDeadlinePayload,
      {
        ...JOB_OPTIONS,
        delay: this.hours * HOUR_MS,
        jobId: alertDeadlineJobId(date),
      },
    );
  }

  async enforce(date: string): Promise<void> {
    if (await this.ledger.isCompleted(date)) return;
    await this.reportLateRun(date);
    await this.defaultAlerts.run(date);
    const sent = await this.alertFlush.flushEveryWorkspace();
    this.logger.log(`alerts sent at the deadline ${JSON.stringify(sent)}`);
  }

  private get hours(): number {
    return this.config.get('ALERT_DEADLINE_HOURS', { infer: true });
  }

  private async reportLateRun(date: string): Promise<void> {
    const left = await Promise.all([
      this.leftIn(Store.APP_STORE, this.appStoreQueue),
      this.leftIn(Store.GOOGLE_PLAY, this.gplayQueue),
    ]);
    const error = new Error(
      `the daily run of ${date} is not finished after ${this.hours} hours: ${left.join(', ')}`,
    );
    this.logger.error(error.message);
    this.tracking.capture(error);
  }

  private async leftIn(store: Store, queue: Queue): Promise<string> {
    const [counts, running, delayed] = await Promise.all([
      queue.getCountsPerPriority([JOB_PRIORITY.scheduled]),
      queue.getActiveCount(),
      queue.getDelayedCount(),
    ]);
    const waiting = counts[JOB_PRIORITY.scheduled];
    return `${store} ${waiting} waiting, ${running} running and ${delayed} delayed`;
  }
}
