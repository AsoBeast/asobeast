import { Injectable } from '@nestjs/common';
import { QUERY_BOUNDS, RankingsComparison } from '@asobeast/shared';
import { AnnotationsService } from '../annotations/annotations.service';
import { ensureAppExists } from '../apps/ensure-app';
import { ChangesService } from '../changes/changes.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDays,
  inMarket,
  referenceDate,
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

const earlier = (a: Date, b: Date): Date => (a < b ? a : b);

const newestOnOrBefore = (days: Date[], limit: Date): Date | null =>
  days.find((day) => day <= limit) ?? null;

const oldestOnOrBefore = (days: Date[], limit: Date | null): Date | null =>
  limit ? (days.filter((day) => day <= limit).at(-1) ?? null) : null;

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
    const latest = await referenceDate(this.prisma, scope);
    const toAsked = query.to ? utcDay(query.to) : (latest ?? utcToday());
    const fromAsked = query.from
      ? utcDay(query.from)
      : addDays(toAsked, -COMPARE_DEFAULT_DAYS);
    assertRange(fromAsked, toAsked, COMPARE_MAX_DAYS);

    if (!latest) {
      return { fromAsked, toAsked, fromDay: null, toDay: null, checkDays: [] };
    }

    const boundStart = addDays(latest, -COMPARE_MAX_DAYS);
    const days = await this.checkDaysBetween(
      scope,
      earlier(fromAsked, boundStart),
      latest,
    );
    const toDay = newestOnOrBefore(days, toAsked);
    const fromDay =
      newestOnOrBefore(days, fromAsked) ??
      (query.from ? null : oldestOnOrBefore(days, toDay));

    return {
      fromAsked,
      toAsked,
      fromDay,
      toDay,
      checkDays: days.filter((day) => day >= boundStart).map(toDateKey),
    };
  }

  private async checkDaysBetween(
    { appId, country }: TrackedScope,
    start: Date,
    end: Date,
  ): Promise<Date[]> {
    const rows = await this.prisma.keywordRanking.findMany({
      where: { appId, ...inMarket(country), date: { gte: start, lte: end } },
      distinct: ['date'],
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    return rows.map((row) => row.date);
  }
}
