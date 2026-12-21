import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Store } from '@prisma/client';
import { Job, Queue } from 'bullmq';
import { ALERT_DELIVERY_JOB_OPTIONS } from '../alerts/alert-delivery-flow';
import { Env } from '../config/env';
import { ErrorTracking } from '../observability/error-tracking.service';
import { CollectedWorkspaceReports } from './collected-workspace-reports';
import { DailyRunLedger } from './daily-run-ledger';
import { DefaultAlertsRun } from './default-alerts-run';
import { JOB_PRIORITY } from './job-options';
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
    private readonly reports: CollectedWorkspaceReports,
    private readonly tracking: ErrorTracking,
    @InjectQueue(QUEUES.ALERTS) private readonly alertsQueue: Queue,
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
    @InjectQueue(QUEUES.GPLAY) private readonly gplayQueue: Queue,
  ) {}

  async schedule(date: string, startedAt: Date): Promise<void> {
    if (this.hours === 0) return;
    const dueAt = startedAt.getTime() + this.hours * HOUR_MS;
    await this.alertsQueue.add(
      JOBS.ALERT_DEADLINE,
      { date } satisfies AlertDeadlinePayload,
      {
        ...ALERT_DELIVERY_JOB_OPTIONS,
        delay: Math.max(dueAt - Date.now(), 0),
        jobId: alertDeadlineJobId(date),
      },
    );
  }

  async enforce(job: Job<AlertDeadlinePayload>): Promise<void> {
    const { date, reported } = job.data;
    if (this.hours === 0 || (await this.ledger.isCompleted(date))) return;
    if (!reported) {
      await this.reportLateRun(date);
      await job.updateData({ date, reported: true });
    }
    await this.defaultAlerts.run(date);
    const { sent, waiting, failure } = await this.reports.send(date);
    this.logger.log(
      `reports sent at the deadline ${JSON.stringify({ sent, waiting })}`,
    );
    if (failure) this.tracking.capture(failure);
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
