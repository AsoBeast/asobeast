import { Injectable } from '@nestjs/common';
import {
  PortfolioHistory,
  PortfolioHistoryDays,
  PortfolioHistoryScope,
} from '@asobeast/shared';
import { HOME_EVENTS } from '../apps/listing';
import { KeywordLoadBusyError } from '../keyword-load/keyword-load.errors';
import { PrismaService } from '../prisma/prisma.service';
import { dayChecks } from '../rankings/day-checks';
import { addDays } from './analytics.support';
import { PortfolioCharts } from './portfolio-charts';
import {
  emptyHistory,
  newestReference,
  portfolioHistory,
} from './portfolio-history';
import {
  chartedList,
  comparedRows,
  historyReads,
  keywordsOf,
  trackedLists,
} from './portfolio-history.reads';

const stopOnceLeft = (left?: AbortSignal): void => {
  if (left?.aborted) throw new KeywordLoadBusyError();
};

@Injectable()
export class PortfolioHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async history(
    days: PortfolioHistoryDays,
    scope: PortfolioHistoryScope = {},
    left?: AbortSignal,
  ): Promise<PortfolioHistory> {
    const tracked = await trackedLists(this.prisma, scope);
    if (tracked.length === 0) return emptyHistory(days);

    stopOnceLeft(left);
    const newest = newestReference(tracked);
    const lists = await Promise.all(
      tracked.map((list) => chartedList(this.prisma, list, days)),
    );
    stopOnceLeft(left);
    const members = await Promise.all(
      tracked.map(async (list, index) => ({
        ...list,
        rows: await comparedRows(this.prisma, list, lists[index].scores, days),
      })),
    );
    const charts = new PortfolioCharts(lists, newest, days);
    for (const read of historyReads(lists)) {
      stopOnceLeft(left);
      charts.add(
        await dayChecks(this.prisma, {
          appIds: read.lists.map(({ appId }) => appId),
          keywordIds: keywordsOf(read.lists),
          days: read.days,
        }),
      );
    }
    stopOnceLeft(left);
    const stamps = await this.prisma.changeEvent.findMany({
      where: {
        appId: { in: tracked.map(({ appId }) => appId) },
        ...HOME_EVENTS,
        capturedAt: { gte: addDays(newest, -days) },
      },
      select: { appId: true, field: true, capturedAt: true },
    });
    return portfolioHistory(members, charts, days, stamps);
  }
}
