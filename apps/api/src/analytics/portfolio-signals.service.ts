import { Injectable, Logger } from '@nestjs/common';
import {
  AppActionCounts,
  AppAuditTrend,
  auditBaseline,
  auditBaselineDays,
} from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { toDateKey } from './analytics.support';

export const EMPTY_ACTION_COUNTS: AppActionCounts = {
  open: 0,
  critical: 0,
  high: 0,
};

@Injectable()
export class PortfolioSignals {
  private readonly logger = new Logger(PortfolioSignals.name);

  constructor(private readonly prisma: PrismaService) {}

  async actionCounts(
    appIds: string[],
  ): Promise<Map<string, AppActionCounts> | null> {
    if (appIds.length === 0) return new Map();
    try {
      const rows = await this.prisma.actionItem.groupBy({
        by: ['appId', 'priority'],
        where: {
          appId: { in: appIds },
          status: 'OPEN',
        },
        _count: { _all: true },
      });

      const counts = new Map<string, AppActionCounts>();
      for (const row of rows) {
        const current = counts.get(row.appId) ?? { ...EMPTY_ACTION_COUNTS };
        current.open += row._count._all;
        if (row.priority === 'critical') current.critical += row._count._all;
        if (row.priority === 'high') current.high += row._count._all;
        counts.set(row.appId, current);
      }
      return counts;
    } catch (error) {
      this.logger.error('action counts unavailable', error);
      return null;
    }
  }

  async auditTrend(appId: string, to: Date): Promise<AppAuditTrend | null> {
    const day = toDateKey(to);
    const window = auditBaselineDays(day);
    const select = { date: true, overall: true, rubricVersion: true };
    const [current, earlier] = await Promise.all([
      this.prisma.auditScore.findFirst({
        where: { appId, date: { lte: to } },
        orderBy: { date: 'desc' },
        select,
      }),
      this.prisma.auditScore.findMany({
        where: {
          appId,
          date: { gte: new Date(window.from), lte: new Date(window.to) },
        },
        orderBy: { date: 'asc' },
        select,
      }),
    ]);

    if (!current) return null;
    if (current.overall === null || toDateKey(current.date) <= window.to) {
      return { current: current.overall, delta7d: null };
    }

    const baseline = auditBaseline(
      earlier.map((score) => ({ ...score, date: toDateKey(score.date) })),
      day,
      current.rubricVersion,
    );
    return {
      current: current.overall,
      delta7d: baseline === null ? null : current.overall - baseline,
    };
  }
}
