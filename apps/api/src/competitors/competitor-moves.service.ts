import { Injectable, NotFoundException } from '@nestjs/common';
import {
  addUtcDays,
  CompetitorsSinceYesterday,
  utcDayOf,
} from '@asobeast/shared';
import { HOME_EVENTS, HOME_LISTING } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import { utcDay } from '../rankings/rankings.support';
import { competitorMoves, MovesKeyword } from './competitor-moves';
import { RANK_MOVE_EARLIER_CHECKS } from './competitor-rank-moves';
import {
  COMPETITOR_RATING_SPIKE_BASELINE_DAYS,
  dailyRatingCounts,
} from './competitor-rating-spike';
import { newestChecks } from './competitor-recent-checks';

const delistedBy = (delistedAt: Date | null, today: string): Date | null =>
  delistedAt !== null && utcDayOf(delistedAt) <= today ? delistedAt : null;

const byApp = <T extends { appId: string }>(
  rows: readonly T[],
  appId: string,
): T[] => rows.filter((row) => row.appId === appId);

@Injectable()
export class CompetitorMovesService {
  constructor(private readonly prisma: PrismaService) {}

  async sinceYesterday(
    appId: string,
    now: Date = new Date(),
  ): Promise<CompetitorsSinceYesterday> {
    const today = utcDayOf(now);
    const since = addUtcDays(today, -1);
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { id: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    const rows = await this.prisma.app.findMany({
      where: { primaryAppId: appId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, iconUrl: true, delistedAt: true },
    });
    const competitors = rows.map((row) => ({
      ...row,
      delistedAt: delistedBy(row.delistedAt, today),
    }));
    if (competitors.length === 0) return { appId, since, moves: [] };

    const listedIds = competitors
      .filter(({ delistedAt }) => delistedAt === null)
      .map(({ id }) => id);
    const [versions, snapshots, keywords] = await Promise.all([
      this.prisma.changeEvent.findMany({
        where: {
          appId: { in: listedIds },
          field: 'version',
          ...HOME_EVENTS,
          capturedAt: {
            gte: utcDay(since),
            lt: utcDay(addUtcDays(today, 1)),
          },
          after: { not: null },
        },
        orderBy: { capturedAt: 'desc' },
        select: { appId: true, before: true, after: true, capturedAt: true },
      }),
      this.prisma.appSnapshot.findMany({
        where: {
          appId: { in: listedIds },
          ...HOME_LISTING,
          capturedAt: {
            gte: utcDay(
              addUtcDays(since, -(COMPETITOR_RATING_SPIKE_BASELINE_DAYS + 1)),
            ),
          },
        },
        select: { appId: true, ratingCount: true, capturedAt: true },
      }),
      this.trackedKeywords(appId, listedIds, since, today),
    ]);

    const moves = competitorMoves({
      appId,
      since,
      today,
      competitors: competitors.map(({ delistedAt, ...competitor }) => ({
        app: competitor,
        delistedAt,
        versions: byApp(versions, competitor.id),
        ratingCounts: dailyRatingCounts(byApp(snapshots, competitor.id)),
      })),
      keywords,
    });
    return { appId, since, moves };
  }

  private async trackedKeywords(
    appId: string,
    listedIds: readonly string[],
    since: string,
    today: string,
  ): Promise<MovesKeyword[]> {
    const tracked = await this.prisma.trackedKeyword.findMany({
      where: { appId, active: true },
      select: { keyword: { select: { id: true, text: true, country: true } } },
    });
    const checks = await newestChecks(this.prisma, {
      appId,
      rivalIds: listedIds,
      keywordIds: tracked.map(({ keyword }) => keyword.id),
      since,
      through: today,
      earlier: RANK_MOVE_EARLIER_CHECKS,
    });
    return tracked.map(({ keyword }) => ({
      keyword,
      checks: checks.get(keyword.id) ?? new Map(),
    }));
  }
}
