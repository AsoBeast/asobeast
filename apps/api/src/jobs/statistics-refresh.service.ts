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
  private readonly ignored = new Set<string>();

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
    const pending = (await this.unanalyzed()).filter(
      (table) => !this.ignored.has(table),
    );
    const accepted: string[] = [];
    for (const table of pending) {
      if (await this.analyze(table)) accepted.push(table);
    }
    if (accepted.length === 0) return;
    const left = await this.unanalyzed();
    this.report(
      accepted.filter((table) => !left.includes(table)),
      accepted.filter((table) => left.includes(table)),
    );
  }

  private report(refreshed: string[], ignored: string[]): void {
    if (refreshed.length > 0) {
      this.logger.log(
        `refreshed the planner statistics of ${refreshed.join(', ')}`,
      );
    }
    if (ignored.length > 0) {
      ignored.forEach((table) => this.ignored.add(table));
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

  private async analyze(table: string): Promise<boolean> {
    try {
      await this.prisma.$executeRaw`ANALYZE ${Prisma.raw(`"${table}"`)}`;
      return true;
    } catch (error) {
      this.logger.error(`could not analyze ${table}`, error);
      return false;
    }
  }
}
