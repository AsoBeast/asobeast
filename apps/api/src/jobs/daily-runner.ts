import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { Env } from '../config/env';
import { AlertDeadline } from './alert-deadline';
import { DailyRunLedger, type EarlierRun } from './daily-run-ledger';
import { dueDailyRunDate, firstDueSlot } from './daily-schedule';
import { enqueueReplacingFailed } from './enqueue-replacing-failed';
import { JOB_OPTIONS } from './job-options';
import {
  dailyCompleteJobId,
  dailyRunJobId,
  JOBS,
  QUEUES,
  utcDateKey,
} from './jobs.types';
import { PipelineService } from './pipeline.service';
import { PreLedgerRun } from './pre-ledger-run';

@Injectable()
export class DailyRunner {
  private readonly logger = new Logger(DailyRunner.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly ledger: DailyRunLedger,
    private readonly pipeline: PipelineService,
    private readonly preLedgerRun: PreLedgerRun,
    private readonly alertDeadline: AlertDeadline,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
  ) {}

  async run(jobId: string, now = new Date()): Promise<void> {
    const date = this.dueDate(now);
    if (date === null || !(await this.ledger.claim(date, jobId, now))) {
      this.logger.log(`daily run skipped ${JSON.stringify({ jobId, date })}`);
      return;
    }
    const { failure } = await this.pipeline.scheduleDaily(date);
    await this.alertDeadline.schedule(date, now);
    await this.ledger.markFannedOut(date, new Date());
    if (failure) throw failure;
  }

  async catchUp(now = new Date()): Promise<boolean> {
    const slot = firstDueSlot(this.cron(), now);
    if (slot === null) return false;
    const date = utcDateKey(slot);
    if (await this.adoptedEarlierRun(date, slot)) return false;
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
    await this.ledger.adopt(date, { timestamp: flow.timestamp });
    await this.ledger.markCompleted(date, new Date());
  }

  private async adoptedEarlierRun(date: string, slot: Date): Promise<boolean> {
    const flow = await this.pipelineQueue.getJob(dailyCompleteJobId(date));
    if (flow !== undefined) return this.ledger.adopt(date, flow);
    if (!(await this.preLedgerRun.ranOn(date, slot))) return false;
    return this.ledger.adopt(date, { timestamp: slot.getTime() });
  }

  private dueDate(now: Date): string | null {
    return dueDailyRunDate(this.cron(), now);
  }

  private cron(): string {
    return this.config.get('CRON_DAILY', { infer: true });
  }
}
