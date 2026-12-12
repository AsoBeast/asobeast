import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { startOfUtcDay } from '../analytics/days';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { previousDailyRun } from './daily-schedule';

const DAY_MS = 24 * 3_600_000;

export interface DailyRunWindow {
  slot: Date;
  startedAt: Date;
}

@Injectable()
export class RunTrigger {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async latest(now: Date): Promise<DailyRunWindow> {
    const slot =
      previousDailyRun(this.config.get('CRON_DAILY', { infer: true }), now) ??
      new Date(now.getTime() - DAY_MS);
    const run = await this.prisma.dailyRun.findUnique({
      where: { date: startOfUtcDay(slot) },
      select: { startedAt: true },
    });
    const startedAt =
      run !== null && run.startedAt > slot ? run.startedAt : slot;
    return { slot, startedAt };
  }
}
