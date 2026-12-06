import { Injectable } from '@nestjs/common';
import { startOfUtcDay } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';

export const ABANDONED_CLAIM_MS = 60 * 60_000;

const abandonedBy = (now: Date) => ({
  fannedOutAt: null,
  startedAt: { lt: new Date(now.getTime() - ABANDONED_CLAIM_MS) },
});

const dayOf = (date: string): Date => startOfUtcDay(new Date(date));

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
}
