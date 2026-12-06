import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { Env } from '../config/env';
import { DailyRunLedger, type EarlierRun } from './daily-run-ledger';
import { dueDailyRunDate } from './daily-schedule';
import { enqueueReplacingFailed } from './enqueue-replacing-failed';
import { JOB_OPTIONS } from './job-options';
import { dailyCompleteJobId, dailyRunJobId, JOBS, QUEUES } from './jobs.types';
import { PipelineService } from './pipeline.service';

@Injectable()
export class DailyRunner {
  private readonly logger = new Logger(DailyRunner.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly ledger: DailyRunLedger,
    private readonly pipeline: PipelineService,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
  ) {}

  async run(jobId: string, now = new Date()): Promise<void> {
    const date = this.dueDate(now);
    if (date === null || !(await this.ledger.claim(date, jobId, now))) {
      this.logger.log(`daily run skipped ${JSON.stringify({ jobId, date })}`);
      return;
    }
    const { failure } = await this.pipeline.scheduleDaily(date);
    await this.ledger.markFannedOut(date, new Date());
    if (failure) throw failure;
  }

  async catchUp(now = new Date()): Promise<boolean> {
    const date = this.dueDate(now);
    if (date === null || (await this.adoptedEarlierRun(date))) return false;
    if (!(await this.ledger.isOpen(date, now))) return false;
    const queued = await enqueueReplacingFailed(
      this.pipelineQueue,
      JOBS.DAILY,
      {},
      { ...JOB_OPTIONS, removeOnComplete: true, jobId: dailyRunJobId(date) },
    );
    if (queued) {
      this.logger.log(`daily run caught up ${JSON.stringify({ date })}`);
    }
    return queued;
  }

  async complete(date: string, flow: EarlierRun): Promise<void> {
    const finishedAt = new Date();
    if (await this.ledger.markCompleted(date, finishedAt)) return;
    await this.ledger.adopt(date, {
      timestamp: flow.timestamp,
      finishedOn: finishedAt.getTime(),
    });
  }

  private async adoptedEarlierRun(date: string): Promise<boolean> {
    const flow = await this.pipelineQueue.getJob(dailyCompleteJobId(date));
    return flow !== undefined && (await this.ledger.adopt(date, flow));
  }

  private dueDate(now: Date): string | null {
    return dueDailyRunDate(this.config.get('CRON_DAILY', { infer: true }), now);
  }
}
