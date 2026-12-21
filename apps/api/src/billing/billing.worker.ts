import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue } from 'bullmq';
import { Env } from '../config/env';
import { ensureCronScheduler } from '../jobs/cron-scheduler';
import { JOBS, QUEUES, type BillingEventPayload } from '../jobs/jobs.types';
import { reportQueueError } from '../jobs/queue-error-reporter';
import { registerInBackground } from '../jobs/schedule-registration';
import { RedisOutageLog } from '../redis/redis-outage-log';
import { BillingReconciler } from './billing-reconciler.service';
import { BillingWebhookService } from './billing-webhook.service';
import { DowngradeWarner } from './downgrade-warner.service';
import { PaymentReminders } from './payment-reminders.service';
import { PriceCatalog } from './price-catalog';
import { TrialNotifier } from './trial-notifier.service';

@Processor(QUEUES.BILLING, { concurrency: 1 })
export class BillingWorker
  extends WorkerHost
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(BillingWorker.name);
  private readonly recheck = new AbortController();

  constructor(
    @InjectQueue(QUEUES.BILLING) private readonly queue: Queue,
    private readonly webhook: BillingWebhookService,
    private readonly reconciler: BillingReconciler,
    private readonly trials: TrialNotifier,
    private readonly reminders: PaymentReminders,
    private readonly downgrades: DowngradeWarner,
    private readonly prices: PriceCatalog,
    private readonly config: ConfigService<Env, true>,
    private readonly outage: RedisOutageLog,
  ) {
    super();
  }

  onModuleInit(): void {
    void registerInBackground(
      this.queue,
      () => this.registerSchedules(),
      (error) => reportQueueError(error, this.outage, this.logger),
      { run: () => this.registerSchedules(), signal: this.recheck.signal },
    );
  }

  onModuleDestroy(): void {
    this.recheck.abort();
  }

  async registerSchedules(): Promise<void> {
    await ensureCronScheduler(
      this.queue,
      'billing-reconcile',
      this.config.get('CRON_BILLING_RECONCILE', { infer: true }),
      JOBS.BILLING_RECONCILE,
    );
    await ensureCronScheduler(
      this.queue,
      'trial-notices',
      this.config.get('CRON_TRIAL_NOTICES', { infer: true }),
      JOBS.TRIAL_NOTICES,
    );
  }

  async process(job: Job<BillingEventPayload>): Promise<void> {
    if (job.name === JOBS.BILLING_RECONCILE) {
      await this.prices.refresh();
      await this.reconciler.reconcile();
      return;
    }
    await this.prices.refreshIfStale();
    if (job.name === JOBS.TRIAL_NOTICES) {
      await this.trials.sweep();
      await this.reminders.sweep();
      await this.downgrades.sweep();
      return;
    }
    await this.webhook.process(job.data.eventId);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<BillingEventPayload> | undefined, error: Error): void {
    this.logger.error(`billing job ${job?.name ?? 'unknown'} failed`, error);
  }
}
