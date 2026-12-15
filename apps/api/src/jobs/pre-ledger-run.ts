import { Injectable } from '@nestjs/common';
import { startOfUtcDay } from '../analytics/days';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PreLedgerRun {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
  ) {}

  async ranOn(date: string, slot: Date): Promise<boolean> {
    const recorded = await this.prisma.dailyRun.findFirst({
      select: { date: true },
    });
    if (recorded) return false;
    const day = startOfUtcDay(new Date(date));
    const [history, checked] =
      await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        'a daily run from before the ledger left only the rankings it wrote in every workspace',
        () =>
          Promise.all([
            this.prisma.keywordRanking.findFirst({
              where: { date: { lt: day } },
              select: { date: true },
            }),
            this.prisma.keywordRanking.findFirst({
              where: { date: day, createdAt: { gte: slot } },
              select: { date: true },
            }),
          ]),
      );
    return history !== null && checked !== null;
  }
}
