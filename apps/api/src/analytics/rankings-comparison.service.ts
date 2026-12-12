import { Injectable } from '@nestjs/common';
import { QUERY_BOUNDS, RankingsComparison } from '@asobeast/shared';
import { AnnotationsService } from '../annotations/annotations.service';
import { ensureAppExists } from '../apps/ensure-app';
import { ChangesService } from '../changes/changes.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDays,
  inMarket,
  startOfUtcDay,
  toDateKey,
  trackedRows,
  TrackedScope,
  utcToday,
} from './analytics.support';
import { assertRange } from './date-range';
import { RankingsCompareQueryDto } from './dto/rankings-compare-query.dto';
import { compareRankings } from './rankings-comparison';

const COMPARE_DEFAULT_DAYS = 30;
const COMPARE_MAX_DAYS = QUERY_BOUNDS.historyDays.max;

const utcDay = (value: string): Date => startOfUtcDay(new Date(value));

const later = (a: Date, b: Date | null): Date => (b && b > a ? b : a);

const activeChecks = ({ appId, country }: TrackedScope) => ({
  appId,
  keyword: {
    ...(country ? { country } : {}),
    tracked: { some: { appId, active: true } },
  },
});

interface ResolvedDays {
  fromAsked: Date;
  toAsked: Date;
  fromDay: Date | null;
  toDay: Date | null;
  checkDays: string[];
}

@Injectable()
export class RankingsComparisonService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly changes: ChangesService,
    private readonly annotations: AnnotationsService,
  ) {}

  async compare(
    appId: string,
    query: RankingsCompareQueryDto,
  ): Promise<RankingsComparison> {
    await ensureAppExists(this.prisma, appId);
    const scope = { appId, country: query.country };
    const { fromAsked, toAsked, fromDay, toDay, checkDays } =
      await this.resolveDays(scope, query);
    const toWindow = toDay ?? toAsked;
    const between = [fromDay ?? fromAsked, toWindow, query.country] as const;

    const [fromRows, toRows, tracked, changes, annotations] = await Promise.all(
      [
        fromDay
          ? trackedRows(
              this.prisma,
              scope,
              addDays(fromDay, -1),
              addDays(fromDay, 1),
            )
          : [],
        trackedRows(this.prisma, scope, addDays(toWindow, -1), toWindow),
        this.prisma.trackedKeyword.findMany({
          where: { appId, active: true, ...inMarket(query.country) },
          select: { keywordId: true, createdAt: true },
        }),
        this.changes.between(appId, ...between),
        this.annotations.between(appId, ...between),
      ],
    );

    return {
      ...compareRankings({
        fromRows,
        toRows,
        trackedSince: new Map(
          tracked.map((row) => [row.keywordId, row.createdAt]),
        ),
        fromDay,
        toDay,
        requested: { from: toDateKey(fromAsked), to: toDateKey(toAsked) },
      }),
      changes,
      annotations,
      checkDays,
    };
  }

  private async resolveDays(
    scope: TrackedScope,
    query: RankingsCompareQueryDto,
  ): Promise<ResolvedDays> {
    const latest = await this.checkDay(scope, 'desc');
    const fromGiven = query.from ? utcDay(query.from) : null;
    const toAsked = query.to
      ? utcDay(query.to)
      : later(latest ?? utcToday(), fromGiven);
    const fromAsked = fromGiven ?? addDays(toAsked, -COMPARE_DEFAULT_DAYS);
    assertRange(fromAsked, toAsked, COMPARE_MAX_DAYS);

    if (!latest) {
      return { fromAsked, toAsked, fromDay: null, toDay: null, checkDays: [] };
    }

    const [days, toDay, fromChecked] = await Promise.all([
      this.checkDaysBetween(scope, addDays(latest, -COMPARE_MAX_DAYS), latest),
      this.checkDay(scope, 'desc', toAsked),
      this.checkDay(scope, 'desc', fromAsked),
    ]);
    const fromDay =
      fromChecked ??
      (query.from || !toDay ? null : await this.checkDay(scope, 'asc', toDay));

    return {
      fromAsked,
      toAsked,
      fromDay,
      toDay,
      checkDays: days.map(toDateKey),
    };
  }

  private async checkDay(
    scope: TrackedScope,
    order: 'asc' | 'desc',
    onOrBefore?: Date,
  ): Promise<Date | null> {
    const row = await this.prisma.keywordRanking.findFirst({
      where: { ...activeChecks(scope), date: { lte: onOrBefore } },
      orderBy: { date: order },
      select: { date: true },
    });
    return row?.date ?? null;
  }

  private async checkDaysBetween(
    scope: TrackedScope,
    start: Date,
    end: Date,
  ): Promise<Date[]> {
    const rows = await this.prisma.keywordRanking.findMany({
      where: { ...activeChecks(scope), date: { gte: start, lte: end } },
      distinct: ['date'],
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    return rows.map((row) => row.date);
  }
}
