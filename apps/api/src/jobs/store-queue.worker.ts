import { OnWorkerEvent, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import { Store } from '@prisma/client';
import { DelayedError, Job, Queue } from 'bullmq';
import { ErrorTracking } from '../observability/error-tracking.service';
import { isDatabaseUnavailable } from '../prisma/database-fault';
import { PoolCapacity } from '../store-providers/egress/pool-capacity.service';
import { pause } from '../store-providers/store-deadline';
import { busyPoolRetryAt, endsQuietly } from './busy-pool';
import { reportJobFailure } from './job-failure';
import { LeaveSlot, RequestedWorkShare } from './requested-work-share';
import { StoreJobsHandler } from './store-jobs.handler';
import { withoutRetry } from './unrecoverable';

export abstract class StoreQueueWorker
  extends WorkerHost
  implements OnModuleInit
{
  private readonly requestedWork: RequestedWorkShare;

  protected constructor(
    protected readonly logger: Logger,
    private readonly store: Store,
    private readonly handler: StoreJobsHandler,
    private readonly capacity: PoolCapacity,
    private readonly tracking: ErrorTracking,
    queue: Queue,
  ) {
    super();
    this.requestedWork = new RequestedWorkShare(queue);
  }

  async onModuleInit(): Promise<void> {
    await this.matchPoolCapacity();
  }

  async process(job: Job, token?: string): Promise<void> {
    const leave = await this.delayingWhenBusy(job, token, () =>
      this.admit(job),
    );
    if (leave === null) {
      this.logger.debug(`${job.name} #${job.id} lets the daily run go first`);
      const delay = await this.requestedWork.returnInMs();
      await job.moveToDelayed(Date.now() + delay, token);
      throw new DelayedError();
    }
    try {
      await this.delayingWhenBusy(job, token, () => this.run(job));
    } finally {
      leave();
    }
  }

  private async admit(job: Job): Promise<LeaveSlot | null> {
    await this.matchPoolCapacity();
    return this.requestedWork.enter(job, this.worker.concurrency);
  }

  private async run(job: Job): Promise<void> {
    const startedAt = Date.now();
    this.logger.debug(`start ${job.name} #${job.id}`);
    try {
      await this.handler.handle(job);
    } catch (error) {
      if (!endsQuietly(job, error)) throw error;
      this.logger.warn(
        `ended ${job.name} #${job.id} without a score, the next weekly run scores it again: ${(error as Error).message}`,
      );
      return;
    }
    this.logger.debug(
      `done ${job.name} #${job.id} in ${Date.now() - startedAt}ms`,
    );
  }

  private async delayingWhenBusy<T>(
    job: Job,
    token: string | undefined,
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      const retryAt = busyPoolRetryAt(job, error);
      if (retryAt !== null) {
        this.logger.warn(
          `delayed ${job.name} #${job.id}: ${(error as Error).message}`,
        );
        if (isDatabaseUnavailable(error)) await pause(retryAt - Date.now());
        await job.moveToDelayed(retryAt, token);
        throw new DelayedError();
      }
      this.logger.warn(
        `failed ${job.name} #${job.id}: ${(error as Error).message}`,
      );
      throw withoutRetry(error);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    reportJobFailure(this.tracking, job, error, { store: this.store });
  }

  private async matchPoolCapacity(): Promise<void> {
    const target = await this.capacity.concurrencyFor(this.store);
    if (target === null || this.worker.concurrency === target) return;
    this.logger.log(
      `concurrency ${this.worker.concurrency} to ${target} on healthy pool size`,
    );
    this.worker.concurrency = target;
  }
}
