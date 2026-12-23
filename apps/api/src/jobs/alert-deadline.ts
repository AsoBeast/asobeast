import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Store } from '@prisma/client';
import { Job, Queue } from 'bullmq';
import { ALERT_DELIVERY_JOB_OPTIONS } from '../alerts/alert-delivery-flow';
import { AlertFlushService } from '../alerts/alert-flush.service';
import { Env } from '../config/env';
import { ErrorTracking } from '../observability/error-tracking.service';
import { CollectedWorkspaceReports } from './collected-workspace-reports';
import { DailyRunLedger } from './daily-run-ledger';
import { DefaultAlertsRun } from './default-alerts-run';
import { firstDueAt } from './first-due-at';
import { JOB_PRIORITY } from './job-options';
import {
  alertCutoffJobId,
  alertDeadlineJobId,
  AlertDeadlinePayload,
  JOBS,
  QUEUES,
} from './jobs.types';

const HOUR_MS = 3_600_000;

export const ALERT_CUTOFF_HOURS = 12;

@Injectable()
export class AlertDeadline {
  private readonly logger = new Logger(AlertDeadline.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly ledger: DailyRunLedger,
    private readonly defaultAlerts: DefaultAlertsRun,
    private readonly reports: CollectedWorkspaceReports,
    private readonly alertFlush: AlertFlushService,
    private readonly tracking: ErrorTracking,
    @InjectQueue(QUEUES.ALERTS) private readonly alertsQueue: Queue,
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
    @InjectQueue(QUEUES.GPLAY) private readonly gplayQueue: Queue,
  ) {}

  async schedule(date: string, startedAt: Date): Promise<void> {
    if (this.hours === 0) return;
    await this.add({ date }, this.hours, alertDeadlineJobId(date), startedAt);
    if (this.hours < ALERT_CUTOFF_HOURS) {
      await this.add(
        { date, final: true },
        ALERT_CUTOFF_HOURS,
        alertCutoffJobId(date),
        startedAt,
      );
    }
  }

  async enforce(job: Job<AlertDeadlinePayload>): Promise<void> {
    const { date, reported, final } = job.data;
    if (this.hours === 0 || (await this.ledger.isCompleted(date))) return;
    if (!reported) {
      await this.reportLateRun(date, final ? ALERT_CUTOFF_HOURS : this.hours);
      await job.updateData({ ...job.data, reported: true });
    }
    await this.defaultAlerts.run(date);
    if (final) {
      await this.sendAlertsRecordedBy(firstDueAt(job));
      return;
    }
    const { sent, waiting, failure } = await this.reports.send(date);
    this.logger.log(
      `reports sent at the deadline ${JSON.stringify({ sent, waiting })}`,
    );
    if (failure) this.tracking.capture(failure);
  }

  private add(
    payload: AlertDeadlinePayload,
    hours: number,
    jobId: string,
    startedAt: Date,
  ): Promise<unknown> {
    const dueAt = startedAt.getTime() + hours * HOUR_MS;
    return this.alertsQueue.add(JOBS.ALERT_DEADLINE, payload, {
      ...ALERT_DELIVERY_JOB_OPTIONS,
      delay: Math.max(dueAt - Date.now(), 0),
      jobId,
    });
  }

  private async sendAlertsRecordedBy(due: Date): Promise<void> {
    const sent = await this.alertFlush.flushEveryWorkspace(due);
    this.logger.log(`alerts sent at the cutoff ${JSON.stringify(sent)}`);
  }

  private get hours(): number {
    return this.config.get('ALERT_DEADLINE_HOURS', { infer: true });
  }

  private async reportLateRun(date: string, hours: number): Promise<void> {
    const left = await Promise.all([
      this.leftIn(Store.APP_STORE, this.appStoreQueue),
      this.leftIn(Store.GOOGLE_PLAY, this.gplayQueue),
    ]);
    const error = new Error(
      `the daily run of ${date} is not finished after ${hours} hours: ${left.join(', ')}`,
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
