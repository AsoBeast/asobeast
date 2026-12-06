import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import { DailyRunLedger } from './daily-run-ledger';
import { dueDailyRunDate } from './daily-schedule';
import { PipelineService } from './pipeline.service';

@Injectable()
export class DailyRunner {
  private readonly logger = new Logger(DailyRunner.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly ledger: DailyRunLedger,
    private readonly pipeline: PipelineService,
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

  complete(date: string): Promise<void> {
    return this.ledger.markCompleted(date, new Date());
  }

  private dueDate(now: Date): string | null {
    return dueDailyRunDate(this.config.get('CRON_DAILY', { infer: true }), now);
  }
}
