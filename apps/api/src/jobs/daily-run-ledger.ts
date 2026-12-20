import { Injectable } from '@nestjs/common';
import { QUERY_BOUNDS, type DailyRuns } from '@asobeast/shared';
import { assertRange } from '../analytics/date-range';
import { addDays, startOfUtcDay } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { dailyRunDays } from './daily-run-days';
import { dailyCompleteJobId } from './jobs.types';

export const ABANDONED_CLAIM_MS = 60 * 60_000;

const abandonedBy = (now: Date) => ({
  fannedOutAt: null,
  completedAt: null,
  startedAt: { lt: new Date(now.getTime() - ABANDONED_CLAIM_MS) },
});

const dayOf = (date: string): Date => startOfUtcDay(new Date(date));

const DEFAULT_RUN_DAYS = 30;

export interface DailyRunRange {
  from?: string;
  to?: string;
}

export interface EarlierRun {
  timestamp: number;
  finishedOn?: number;
}

@Injectable()
export class DailyRunLedger {
  constructor(private readonly prisma: PrismaService) {}

  async claim(date: string, jobId: string, now: Date): Promise<boolean> {
    const day = dayOf(date);
    const inserted = await this.prisma.dailyRun.createMany({
      data: [{ date: day, claimedBy: jobId, startedAt: now }],
      skipDuplicates: true,
    });
    if (inserted.count === 1) return true;
    const taken = await this.prisma.dailyRun.updateMany({
      where: { date: day, OR: [{ claimedBy: jobId }, abandonedBy(now)] },
      data: { claimedBy: jobId, startedAt: now },
    });
    return taken.count === 1;
  }

  async adopt(date: string, flow: EarlierRun): Promise<boolean> {
    const startedAt = new Date(flow.timestamp);
    const adopted = await this.prisma.dailyRun.createMany({
      data: [
        {
          date: dayOf(date),
          claimedBy: dailyCompleteJobId(date),
          startedAt,
          fannedOutAt: startedAt,
          completedAt: flow.finishedOn ? new Date(flow.finishedOn) : null,
        },
      ],
      skipDuplicates: true,
    });
    return adopted.count === 1;
  }

  async isOpen(date: string, now: Date): Promise<boolean> {
    const open = await this.prisma.dailyRun.count({
      where: { date: dayOf(date), NOT: abandonedBy(now) },
    });
    return open === 0;
  }

  async markFannedOut(date: string, now: Date): Promise<void> {
    await this.prisma.dailyRun.updateMany({
      where: { date: dayOf(date) },
      data: { fannedOutAt: now },
    });
  }

  async markCompleted(date: string, now: Date): Promise<void> {
    await this.prisma.dailyRun.updateMany({
      where: { date: dayOf(date) },
      data: { completedAt: now },
    });
  }

  async isCompleted(date: string): Promise<boolean> {
    const completed = await this.prisma.dailyRun.count({
      where: { date: dayOf(date), completedAt: { not: null } },
    });
    return completed > 0;
  }

  async days(range: DailyRunRange, now = new Date()): Promise<DailyRuns> {
    const today = startOfUtcDay(now);
    const to = range.to && dayOf(range.to) < today ? dayOf(range.to) : today;
    const from = range.from
      ? dayOf(range.from)
      : addDays(to, 1 - DEFAULT_RUN_DAYS);
    if (from > today) return { days: [] };
    assertRange(from, to, QUERY_BOUNDS.historyDays.max);
    const [rows, first] = await Promise.all([
      this.prisma.dailyRun.findMany({
        where: { date: { gte: from, lte: to } },
      }),
      this.prisma.dailyRun.aggregate({ _min: { date: true } }),
    ]);
    return {
      days: dailyRunDays(rows, { from, to, today, firstRun: first._min.date }),
    };
  }
}
