import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { PrismaService } from '../prisma/prisma.service';

export const GROWING_TABLES = [
  'SerpEntry',
  'KeywordRanking',
  'KeywordMetric',
  'AppSnapshot',
] as const;

@Injectable()
export class StatisticsRefresh {
  private readonly logger = new Logger(StatisticsRefresh.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
  ) {}

  async refresh(): Promise<void> {
    try {
      await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        'planner statistics belong to whole tables',
        () => this.refreshUnanalyzed(),
      );
    } catch (error) {
      this.logger.error('statistics refresh failed', error);
    }
  }

  private async refreshUnanalyzed(): Promise<void> {
    const pending = await this.unanalyzed();
    if (pending.length === 0) return;
    for (const table of pending) {
      await this.analyze(table);
    }
    const ignored = await this.unanalyzed();
    const refreshed = pending.filter((table) => !ignored.includes(table));
    if (refreshed.length > 0) {
      this.logger.log(
        `refreshed the planner statistics of ${refreshed.join(', ')}`,
      );
    }
    if (ignored.length > 0) {
      this.logger.warn(
        `PostgreSQL did not analyze ${ignored.join(', ')}, so run ANALYZE; as the owner of the database`,
      );
    }
  }

  private async unanalyzed(): Promise<string[]> {
    const tables = await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT relname::text AS name FROM pg_stat_user_tables
      WHERE schemaname = current_schema()
        AND relname = ANY(${[...GROWING_TABLES]}::text[])
        AND last_analyze IS NULL
        AND last_autoanalyze IS NULL
      ORDER BY relname`;
    return tables.map(({ name }) => name);
  }

  private async analyze(table: string): Promise<void> {
    try {
      await this.prisma.$executeRaw`ANALYZE ${Prisma.raw(`"${table}"`)}`;
    } catch (error) {
      this.logger.error(`could not analyze ${table}`, error);
    }
  }
}
