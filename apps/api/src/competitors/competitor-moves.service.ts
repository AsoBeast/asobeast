import { Injectable, NotFoundException } from '@nestjs/common';
import {
  addUtcDays,
  CompetitorsSinceYesterday,
  THREAT_WINDOW_DAYS,
  utcDayOf,
} from '@asobeast/shared';
import { HOME_EVENTS, HOME_LISTING } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import { competitorMoves, MovesKeyword } from './competitor-moves';
import {
  COMPETITOR_RATING_SPIKE_BASELINE_DAYS,
  dailyRatingCounts,
} from './competitor-rating-spike';
import { recentChecks } from './competitor-recent-checks';

const startOfDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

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
    const competitors = await this.prisma.app.findMany({
      where: { primaryAppId: appId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, iconUrl: true, delistedAt: true },
    });
    if (competitors.length === 0) return { appId, since, moves: [] };

    const competitorIds = competitors.map((competitor) => competitor.id);
    const [versions, snapshots, keywords] = await Promise.all([
      this.prisma.changeEvent.findMany({
        where: {
          appId: { in: competitorIds },
          field: 'version',
          ...HOME_EVENTS,
          capturedAt: { gte: startOfDay(since) },
          after: { not: null },
        },
        orderBy: { capturedAt: 'desc' },
        select: { appId: true, before: true, after: true, capturedAt: true },
      }),
      this.prisma.appSnapshot.findMany({
        where: {
          appId: { in: competitorIds },
          ...HOME_LISTING,
          capturedAt: {
            gte: startOfDay(
              addUtcDays(since, -(COMPETITOR_RATING_SPIKE_BASELINE_DAYS + 1)),
            ),
          },
        },
        select: { appId: true, ratingCount: true, capturedAt: true },
      }),
      this.trackedKeywords(appId, competitorIds, today),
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
    competitorIds: readonly string[],
    today: string,
  ): Promise<MovesKeyword[]> {
    const tracked = await this.prisma.trackedKeyword.findMany({
      where: { appId, active: true },
      select: { keyword: { select: { id: true, text: true, country: true } } },
    });
    const checks = await recentChecks(
      this.prisma,
      [appId, ...competitorIds],
      tracked.map(({ keyword }) => keyword.id),
      addUtcDays(today, -THREAT_WINDOW_DAYS),
    );
    return tracked.map(({ keyword }) => ({
      keyword,
      checks: checks.get(keyword.id) ?? new Map(),
    }));
  }
}
