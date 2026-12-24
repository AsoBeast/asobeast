import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Job, JobsOptions, Queue } from 'bullmq';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { AlertDeadline } from '../jobs/alert-deadline';
import { firstDueAt } from '../jobs/first-due-at';
import {
  reportFirstAndLastFailure,
  reportJobFailure,
} from '../jobs/job-failure';
import { requireJobScope } from '../jobs/job-workspace';
import {
  AlertDeadlinePayload,
  DeliverAlertPayload,
  DeliverEmailPayload,
  JOBS,
  QUEUES,
} from '../jobs/jobs.types';
import { reportQueueError } from '../jobs/queue-error-reporter';
import { registerInBackground } from '../jobs/schedule-registration';
import { ErrorTracking } from '../observability/error-tracking.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisOutageLog } from '../redis/redis-outage-log';
import { ALERT_RETRY_DELAYS_MS } from './alert-delivery-flow';
import { AlertFlushService } from './alert-flush.service';
import { AlertMail } from './alert-mail';
import { DefaultAlertIntro } from './default-alert-intro';
import { isDeliverable } from './deliverable-email-alerts';
import { ALERT_RELAY_EVERY_MS, InstantAlertRelay } from './instant-alert-relay';
import { MailerService } from './mailer.service';
import { WebhookDelivery, WebhookRateLimitedError } from './webhook-delivery';

export function alertBackoff(
  attemptsMade: number,
  _type?: string,
  error?: Error,
): number {
  const scheduled =
    ALERT_RETRY_DELAYS_MS[
      Math.min(Math.max(attemptsMade, 1), ALERT_RETRY_DELAYS_MS.length) - 1
    ];
  return error instanceof WebhookRateLimitedError
    ? Math.max(error.retryAfterMs, scheduled)
    : scheduled;
}

type AlertJob = Job<DeliverAlertPayload | DeliverEmailPayload>;
type DeadlineJob = Job<AlertDeadlinePayload>;

function isDeadline(job: AlertJob | DeadlineJob): job is DeadlineJob {
  return job.name === JOBS.ALERT_DEADLINE;
}

function isEmailJob(job: Job): job is Job<DeliverEmailPayload> {
  return job.name === JOBS.DELIVER_EMAIL;
}

const UNDELIVERED_EMAIL =
  'an alert email was not delivered and will not be tried again';

const DAILY_JOBS: ReadonlySet<string> = new Set([
  JOBS.ALERT_DEADLINE,
  JOBS.FLUSH_ALERTS,
]);

const DETAIL_MAX = 500;

const RELAY_SCHEDULE_OPTIONS = {
  attempts: 1,
  removeOnComplete: true,
  removeOnFail: 100,
} satisfies JobsOptions;

@Processor(QUEUES.ALERTS, {
  concurrency: 5,
  settings: { backoffStrategy: alertBackoff },
})
export class AlertsWorker
  extends WorkerHost
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AlertsWorker.name);
  private readonly recheck = new AbortController();
  private registration: Promise<void> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: WebhookDelivery,
    private readonly mailer: MailerService,
    private readonly workspace: WorkspaceContext,
    private readonly alertMail: AlertMail,
    private readonly intro: DefaultAlertIntro,
    @InjectQueue(QUEUES.ALERTS) private readonly queue: Queue,
    private readonly relay: InstantAlertRelay,
    private readonly outage: RedisOutageLog,
    private readonly alertDeadline: AlertDeadline,
    private readonly alertFlush: AlertFlushService,
    private readonly tracking: ErrorTracking,
  ) {
    super();
  }

  onModuleInit(): void {
    this.registration = registerInBackground(
      this.queue,
      () => this.registerSchedules(),
      (error) => reportQueueError(error, this.outage, this.logger),
      { run: () => this.registerSchedules(), signal: this.recheck.signal },
    );
  }

  onModuleDestroy(): void {
    this.recheck.abort();
  }

  schedulesRegistered(): Promise<void> {
    return this.registration;
  }

  async registerSchedules(): Promise<void> {
    await this.queue.upsertJobScheduler(
      JOBS.RELAY_ALERTS,
      { every: ALERT_RELAY_EVERY_MS },
      { name: JOBS.RELAY_ALERTS, opts: RELAY_SCHEDULE_OPTIONS },
    );
  }

  async process(job: AlertJob | DeadlineJob): Promise<void> {
    if (job.name === JOBS.RELAY_ALERTS) {
      await this.relay.relayEveryWorkspace();
      return;
    }
    if (isDeadline(job)) {
      await this.alertDeadline.enforce(job);
      return;
    }
    if (job.name === JOBS.FLUSH_ALERTS) {
      const sent = await this.alertFlush.flushEveryWorkspace(firstDueAt(job));
      this.logger.log(
        `alerts sent after the daily run ${JSON.stringify(sent)}`,
      );
      return;
    }
    await this.workspace.runScope(requireJobScope(job), () =>
      this.deliver(job),
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    if (!job) return;
    if (DAILY_JOBS.has(job.name)) {
      reportFirstAndLastFailure(this.tracking, job, error);
      return;
    }
    if (isEmailJob(job)) {
      const { workspaceId, emailAlertId } = job.data;
      reportJobFailure(this.tracking, job, new Error(UNDELIVERED_EMAIL), {
        workspace: workspaceId,
        emailAlert: emailAlertId,
      });
    }
  }

  private async deliver(job: AlertJob): Promise<void> {
    if (isEmailJob(job)) {
      await this.deliverEmail(job);
      return;
    }
    await this.deliverWebhook(job as Job<DeliverAlertPayload>);
  }

  private async deliverWebhook(job: Job<DeliverAlertPayload>): Promise<void> {
    const { webhookId, payload } = job.data;
    const webhook = await this.prisma.webhook.findUnique({
      where: { id: webhookId },
      select: { url: true, secret: true, active: true },
    });
    if (!webhook?.active) {
      this.logger.debug(
        `skipped ${payload.event} for missing or paused webhook ${webhookId}`,
      );
      return;
    }
    try {
      await this.delivery.send(webhook.url, webhook.secret, payload);
      await this.record('webhook', { webhookId }, payload.event, job, null);
      this.logger.debug(`delivered ${payload.event} to webhook ${webhookId}`);
    } catch (error) {
      await this.record('webhook', { webhookId }, payload.event, job, error);
      throw error;
    }
  }

  private async deliverEmail(job: Job<DeliverEmailPayload>): Promise<void> {
    const { emailAlertId, payload } = job.data;
    const alert = await this.prisma.emailAlert.findUnique({
      where: { id: emailAlertId },
      select: {
        email: true,
        active: true,
        confirmedAt: true,
        defaultOrigin: true,
      },
    });
    if (!alert || !isDeliverable(alert)) {
      this.logger.debug(
        `skipped ${payload.event} for missing, paused or unconfirmed email alert ${emailAlertId}`,
      );
      return;
    }
    const claimedAt = alert.defaultOrigin
      ? await this.intro.claim(emailAlertId)
      : null;
    try {
      await this.mailer.send(
        await this.alertMail.compose(emailAlertId, alert.email, payload, {
          intro: claimedAt !== null,
        }),
      );
      await this.record('email', { emailAlertId }, payload.event, job, null);
      this.logger.debug(`delivered ${payload.event} to email ${emailAlertId}`);
    } catch (error) {
      if (claimedAt) await this.intro.restore(emailAlertId, claimedAt);
      await this.record('email', { emailAlertId }, payload.event, job, error);
      throw error;
    }
  }

  private async record(
    channel: string,
    ref: { webhookId?: string; emailAlertId?: string },
    event: string,
    job: AlertJob,
    error: unknown,
  ): Promise<void> {
    const data: Prisma.AlertDeliveryUncheckedCreateInput = {
      channel,
      ...ref,
      event,
      status: error ? 'failed' : 'success',
      detail: error ? (error as Error).message.slice(0, DETAIL_MAX) : null,
      attempt: job.attemptsMade + 1,
    };
    try {
      await this.prisma.alertDelivery.create({ data });
    } catch (logError) {
      this.logger.warn('delivery log failed', logError);
    }
  }
}
