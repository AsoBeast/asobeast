import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { PrismaService } from '../prisma/prisma.service';

export const GROWING_TABLES: readonly string[] = [
  'SerpEntry',
  'KeywordRanking',
  'KeywordMetric',
  'AppSnapshot',
];

const LOCK_WAIT = '5s';
const ANALYZE_TIMEOUT_MS = 5 * 60_000;

@Injectable()
export class StatisticsRefresh {
  private readonly logger = new Logger(StatisticsRefresh.name);
  private readonly failed = new Set<string>();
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
    const unanalyzed = await this.unanalyzed();
    const pending = GROWING_TABLES.filter(
      (table) =>
        !this.ignored.has(table) &&
        (unanalyzed.includes(table) || this.failed.has(table)),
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
        AND last_autoanalyze IS NULL`;
    return tables.map(({ name }) => name);
  }

  private async analyze(table: string): Promise<boolean> {
    try {
      await this.prisma.withTransaction(
        async (tx) => {
          await tx.$executeRaw`SELECT set_config('lock_timeout', ${LOCK_WAIT}, true)`;
          await tx.$executeRaw`ANALYZE ${Prisma.raw(`"${table}"`)}`;
        },
        { timeout: ANALYZE_TIMEOUT_MS },
      );
      this.failed.delete(table);
      return true;
    } catch (error) {
      this.failed.add(table);
      this.logger.error(`could not analyze ${table}`, error);
      return false;
    }
  }
}
