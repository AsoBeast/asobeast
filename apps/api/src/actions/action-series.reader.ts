import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActionItem, ActionTrend, ActionTrendMetric } from '@asobeast/shared';
import {
  addDays,
  toDateKey,
  trackedRows,
  TrackedRow,
} from '../analytics/analytics.support';
import { KeywordTurns } from '../keyword-load/keyword-turns.service';
import { PrismaService } from '../prisma/prisma.service';
import { loadOwnNames } from '../metadata/own-names';
import { normalizeDiscriminator } from './action-fingerprint';
import {
  ACTION_TREND_RATING_DAYS,
  dailyPoints,
  MARKET_TREND_METRIC,
  trailingMeanPoints,
  TREND_DIRECTION,
  TREND_METRIC,
  trendMetricOf,
  TrendWindow,
  trendWindow,
  updateAgePoints,
  conversionPercent,
} from './action-trend';
import { lintErrorPoints, snapshotLintField } from './action-lint-trend';
import { isSettledOn } from './action-outcome';
import { panelVisibilityPoints } from './rules/comparable-visibility';
import { confirmedRankings } from './rules/confirmed-checks';
import type { ActionRankingDay, ActionVisibilityPoint } from './action-context';
import { defaultListingLanguages } from '../keywords/listing-languages';
import { HOME_LISTING, listingIn } from '../apps/listing';
import { finalThrough, marketFunnelScope } from '../store-connect/store-funnel';

function panelPointsOf(rows: readonly TrackedRow[]): ActionVisibilityPoint[] {
  const checks = new Map<string, ActionRankingDay[]>(
    rows.map((row) => [
      row.keywordId,
      row.keyword.rankings.map((ranking) => ({
        date: toDateKey(ranking.date),
        position: ranking.position,
      })),
    ]),
  );
  const keywords = rows.map((row) => ({
    keywordId: row.keywordId,
    traffic: row.keyword.metrics.at(0)?.traffic ?? null,
  }));
  const days = confirmedRankings(checks, keywords);
  const dates = [
    ...new Set([...days.values()].flat().map((day) => day.date)),
  ].sort();
  return panelVisibilityPoints(keywords, days, dates);
}

interface FunnelDaySum {
  date: Date;
  _sum: { gets: number; uniqueImpressions: number; pageViews: number };
}

interface SeriesBody {
  depth: number | null;
  points: ActionTrend['points'];
}

interface TrendApp {
  country: string;
  storeAppId: string;
  defaultLocalization: string | null;
}

interface TrendSubject {
  metric: ActionTrendMetric;
  app: TrendApp | null;
}

function trendKeywordId(item: ActionItem): string | null {
  return item.evidence?.rule === 'competitor.investigate_overtake'
    ? (item.evidence.keywords[0]?.keywordId ?? null)
    : item.scope.keywordId;
}

interface RubricDay {
  date: Date;
  rubricVersion: string;
}

function judgedRubric(
  rows: readonly RubricDay[],
  closedAt: string | null,
): string | undefined {
  const newest = rows.at(-1)?.rubricVersion;
  if (closedAt === null) return newest;
  const closed = new Date(closedAt);
  const atClose = rows
    .filter((row) => row.date <= closed)
    .at(-1)?.rubricVersion;
  const measured = rows.some(
    (row) =>
      row.rubricVersion === atClose && isSettledOn(toDateKey(row.date), closed),
  );
  return measured ? atClose : newest;
}

@Injectable()
export class ActionSeriesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly turns: KeywordTurns,
  ) {}

  async read(item: ActionItem, today: Date): Promise<ActionTrend | null> {
    const subject = await this.subjectOf(item);
    if (!subject) return null;
    const window = trendWindow(
      new Date(item.firstSeenAt),
      item.closedAt ? new Date(item.closedAt) : null,
      today,
    );
    const body = await this.series(subject, item, window);
    if (!body) return null;
    const { metric } = subject;
    return { metric, direction: TREND_DIRECTION[metric], ...body };
  }

  private async subjectOf(item: ActionItem): Promise<TrendSubject | null> {
    if (MARKET_TREND_METRIC[item.rule] === undefined) {
      return { metric: TREND_METRIC[item.rule], app: null };
    }
    const app = await this.prisma.app.findFirst({
      where: { id: item.scope.appId },
      select: { country: true, storeAppId: true, defaultLocalization: true },
    });
    if (!app) return null;
    return {
      metric: trendMetricOf(item.rule, item.scope.country, app.country),
      app,
    };
  }

  private series(
    { metric, app }: TrendSubject,
    item: ActionItem,
    window: TrendWindow,
  ): Promise<SeriesBody | null> {
    switch (metric) {
      case 'position':
        return this.position(item, window);
      case 'visibility':
        return this.visibility(item, window);
      case 'audit':
        return this.audit(item, window);
      case 'rating':
        return this.rating(item, window);
      case 'updateAge':
        return this.updateAge(item, window);
      case 'conversion':
        return this.conversion(item, window);
      case 'lintErrors':
        return this.lintErrors(item, window, app);
    }
  }

  private async position(
    item: ActionItem,
    { from, to }: TrendWindow,
  ): Promise<SeriesBody | null> {
    const keywordId = trendKeywordId(item);
    if (keywordId === null) return null;
    const rows = await this.prisma.keywordRanking.findMany({
      where: { appId: item.scope.appId, keywordId, date: { gte: from } },
      orderBy: { date: 'asc' },
      select: { date: true, position: true, depth: true },
    });
    return {
      depth: rows.at(-1)?.depth ?? null,
      points: dailyPoints(
        rows.map((row) => ({ date: row.date, value: row.position })),
        from,
        to,
      ),
    };
  }

  private async visibility(
    item: ActionItem,
    { from, to }: TrendWindow,
  ): Promise<SeriesBody> {
    const scope = { appId: item.scope.appId, country: item.scope.country };
    const rows = await this.turns.during(scope.appId, () =>
      trackedRows(this.prisma, scope, addDays(from, -1), to),
    );
    return {
      depth: null,
      points: dailyPoints(
        panelPointsOf(rows).map((point) => ({
          date: new Date(point.date),
          value: point.visibility,
        })),
        from,
        to,
      ),
    };
  }

  private async audit(
    item: ActionItem,
    { from, to }: TrendWindow,
  ): Promise<SeriesBody> {
    const rows = await this.prisma.auditScore.findMany({
      where: {
        appId: item.scope.appId,
        date: { gte: from },
        overall: { not: null },
      },
      orderBy: { date: 'asc' },
      select: { date: true, overall: true, rubricVersion: true },
    });
    const rubric = judgedRubric(rows, item.closedAt);
    return {
      depth: null,
      points: dailyPoints(
        rows
          .filter((row) => row.rubricVersion === rubric)
          .map((row) => ({ date: row.date, value: row.overall })),
        from,
        to,
      ),
    };
  }

  private async rating(
    item: ActionItem,
    { from, to }: TrendWindow,
  ): Promise<SeriesBody> {
    const rows = await this.prisma.review.findMany({
      where: {
        appId: item.scope.appId,
        reviewedAt: { gte: addDays(from, -ACTION_TREND_RATING_DAYS) },
      },
      select: { score: true, reviewedAt: true },
    });
    return {
      depth: null,
      points: trailingMeanPoints(
        rows.flatMap((row) =>
          row.reviewedAt ? [{ date: row.reviewedAt, score: row.score }] : [],
        ),
        from,
        to,
        ACTION_TREND_RATING_DAYS,
      ),
    };
  }

  private async conversion(
    item: ActionItem,
    { from, to }: TrendWindow,
  ): Promise<SeriesBody | null> {
    if (
      item.rule === 'listing.cpp_underperforms' &&
      item.evidence?.rule !== 'listing.cpp_underperforms'
    ) {
      return null;
    }
    const { appId, store, country } = item.scope;
    const where = {
      appId,
      ...marketFunnelScope(store, country, country),
      date: {
        gte: from,
        lte: new Date(`${finalThrough(new Date(), store)}T00:00:00.000Z`),
      },
    };
    const pageTitle =
      item.evidence?.rule === 'listing.cpp_underperforms'
        ? item.evidence.pageTitle
        : null;
    const rows =
      pageTitle !== null
        ? await this.pageDaySums(where, pageTitle)
        : await this.prisma.storeFunnelDay.groupBy({
            by: ['date'],
            where,
            _sum: { gets: true, uniqueImpressions: true, pageViews: true },
          });
    const byPageViews = pageTitle !== null || store === 'GOOGLE_PLAY';
    const base = (sum: (typeof rows)[number]['_sum']): number =>
      (byPageViews ? sum.pageViews : sum.uniqueImpressions) ?? 0;
    return {
      depth: null,
      points: dailyPoints(
        rows.map((row) => ({
          date: row.date,
          value: conversionPercent(row._sum.gets ?? 0, base(row._sum)),
        })),
        from,
        to,
      ),
    };
  }

  private async pageDaySums(
    where: Prisma.StoreFunnelPageDayWhereInput,
    pageTitle: string,
  ): Promise<FunnelDaySum[]> {
    const page = normalizeDiscriminator(pageTitle);
    const rows = await this.prisma.storeFunnelPageDay.groupBy({
      by: ['date', 'pageTitle'],
      where,
      _sum: { gets: true, uniqueImpressions: true, pageViews: true },
    });
    const byDate = new Map<number, FunnelDaySum>();
    for (const row of rows) {
      if (normalizeDiscriminator(row.pageTitle) !== page) continue;
      const day = byDate.get(row.date.getTime()) ?? {
        date: row.date,
        _sum: { gets: 0, uniqueImpressions: 0, pageViews: 0 },
      };
      day._sum.gets += row._sum.gets ?? 0;
      day._sum.uniqueImpressions += row._sum.uniqueImpressions ?? 0;
      day._sum.pageViews += row._sum.pageViews ?? 0;
      byDate.set(row.date.getTime(), day);
    }
    return [...byDate.values()];
  }

  private async updateAge(
    item: ActionItem,
    { from, to }: TrendWindow,
  ): Promise<SeriesBody> {
    const rows = await this.prisma.appSnapshot.findMany({
      where: {
        appId: item.scope.appId,
        ...HOME_LISTING,
        capturedAt: { gte: from },
      },
      select: { capturedAt: true, storeUpdatedAt: true },
    });
    return { depth: null, points: updateAgePoints(rows, from, to) };
  }

  private async lintErrors(
    item: ActionItem,
    window: TrendWindow,
    app: TrendApp | null,
  ): Promise<SeriesBody | null> {
    const field = snapshotLintField(item);
    if (field === null || app === null) return null;
    const { appId, store, country } = item.scope;
    const ownNames = await loadOwnNames(this.prisma, {
      id: appId,
      store,
      storeAppId: app.storeAppId,
    });
    const rows = await this.prisma.appSnapshot.findMany({
      where: {
        appId: item.scope.appId,
        ...listingIn(app.country, country),
        capturedAt: { gte: window.from },
      },
      select: {
        capturedAt: true,
        title: true,
        subtitle: true,
        summary: true,
        description: true,
      },
    });
    return {
      depth: null,
      points: lintErrorPoints(
        {
          store,
          field,
          ownNames,
          languages: defaultListingLanguages({ ...app, store }, country),
        },
        rows,
        window,
      ),
    };
  }
}
