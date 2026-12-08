import { Injectable } from '@nestjs/common';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TodaysChecks {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
  ) {}

  async coverAll(
    keywordId: string,
    appIds: readonly string[],
    date: Date,
  ): Promise<boolean> {
    if (appIds.length === 0) return false;
    const rows = await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      'one search serves every workspace, so it is skipped only when every one of them has today',
      () =>
        this.prisma.keywordRanking.findMany({
          where: { keywordId, date, appId: { in: [...appIds] } },
          select: { appId: true },
        }),
    );
    const checked = new Set(rows.map((row) => row.appId));
    return appIds.every((appId) => checked.has(appId));
  }
}
