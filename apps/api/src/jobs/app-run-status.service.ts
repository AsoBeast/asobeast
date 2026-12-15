import { Injectable, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import { appRunTotals, type AppRunStatus } from '@asobeast/shared';
import { EVERY_LISTING, listingMarket } from '../apps/listing';
import { CollectionEligibility } from '../auth/collection-eligibility.service';
import { CategoryRanksService } from '../category-ranks/category-ranks.service';
import { rankedChartKey } from '../category-ranks/ranked-charts';
import { PrismaService } from '../prisma/prisma.service';
import { utcDay } from '../rankings/rankings.support';
import { appRunStages, type StageCount } from './app-run-stages';
import { captureDayFloor, captureWindowStart } from './capture-window';
import { appFamilyMarketListings } from './daily-targets.service';
import { utcDateKey } from './jobs.types';
import { runStateOf } from './run-state';
import { RunTrigger } from './run-trigger';

const HOUR_MS = 3_600_000;

interface FamilyMember {
  id: string;
  store: Store;
  country: string;
  delistedAt: Date | null;
  unlistedMarkets: string[];
}

interface RunApp extends FamilyMember {
  competitors: FamilyMember[];
  tracked: { keywordId: string; keyword: { country: string } }[];
}

interface CaptureRow {
  captured: number;
  lastCaptureAt: Date | null;
}

interface KeywordCount extends StageCount {
  lastCaptureAt: Date | null;
}

const listingKey = (appId: string, country: string): string =>
  `${appId}~${country}`;

const listedIn = (member: FamilyMember | undefined, country: string): boolean =>
  member !== undefined && !member.unlistedMarkets.includes(country);

@Injectable()
export class AppRunStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runTrigger: RunTrigger,
    private readonly categoryRanks: CategoryRanksService,
    private readonly eligibility: CollectionEligibility,
  ) {}

  async forApp(appId: string, now = new Date()): Promise<AppRunStatus> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        store: true,
        country: true,
        delistedAt: true,
        unlistedMarkets: true,
        competitors: {
          select: {
            id: true,
            store: true,
            country: true,
            delistedAt: true,
            unlistedMarkets: true,
          },
        },
        tracked: {
          where: { active: true },
          select: { keywordId: true, keyword: { select: { country: true } } },
        },
      },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }

    const { slot, startedAt } = await this.runTrigger.latest(now);
    const since = captureWindowStart(slot, now);
    const [listings, keywords, categories, eligible] = await Promise.all([
      this.listings(app, since),
      this.keywords(app, since),
      this.categories(app.id, since),
      this.eligibility.forWorkspace(now),
    ]);
    const stages = appRunStages({ listings, keywords, categories });
    const totals = appRunTotals({ stages });

    return {
      appId,
      date: utcDateKey(since),
      state: runStateOf({
        tracked: totals.total,
        captured: totals.ready,
        hoursSinceTrigger: (now.getTime() - startedAt.getTime()) / HOUR_MS,
      }),
      startedAt: startedAt.toISOString(),
      lastCaptureAt: keywords.lastCaptureAt?.toISOString() ?? null,
      stages,
      paused: !eligible,
    };
  }

  private async listings(app: RunApp, since: Date): Promise<StageCount> {
    const family = [app, ...app.competitors].filter(
      (member) => member.delistedAt === null,
    );
    const members = new Map(family.map((member) => [member.id, member]));
    const expected = new Set([
      ...family.map((member) => listingKey(member.id, member.country)),
      ...appFamilyMarketListings(app)
        .filter((target) => listedIn(members.get(target.id), target.country))
        .map((target) => listingKey(target.id, target.country)),
    ]);
    const rows = await this.prisma.appSnapshot.findMany({
      where: {
        appId: { in: [...members.keys()] },
        ...EVERY_LISTING,
        localization: null,
        capturedAt: { gte: since },
      },
      select: { appId: true, country: true },
      distinct: ['appId', 'country'],
    });
    const captured = rows.filter(({ appId, country }) => {
      const home = members.get(appId)?.country;
      return (
        home !== undefined &&
        expected.has(listingKey(appId, listingMarket(home, country)))
      );
    });
    return { ready: captured.length, total: expected.size };
  }

  private async keywords(app: RunApp, since: Date): Promise<KeywordCount> {
    const [row] = await this.prisma.$queryRaw<CaptureRow[]>`
      SELECT COUNT(DISTINCT r."keywordId")::int AS captured,
             MAX(r."createdAt") AS "lastCaptureAt"
      FROM "KeywordRanking" r
      WHERE r."appId" = ${app.id}
        AND r."keywordId" = ANY(${app.tracked.map(({ keywordId }) => keywordId)}::text[])
        AND r."date" >= ${captureDayFloor(since)}::date
        AND r."createdAt" >= ${since}
    `;
    return {
      ready: row?.captured ?? 0,
      total: app.tracked.length,
      lastCaptureAt: row?.lastCaptureAt ?? null,
    };
  }

  private async categories(appId: string, since: Date): Promise<StageCount> {
    const expected = new Set(
      (await this.categoryRanks.rankedCharts(appId)).map(rankedChartKey),
    );
    const rows = await this.prisma.categoryRank.findMany({
      where: {
        appId,
        date: { gte: utcDay(captureDayFloor(since)) },
        createdAt: { gte: since },
      },
      select: { collection: true, genre: true },
      distinct: ['collection', 'genre'],
    });
    return {
      ready: rows.filter((row) => expected.has(rankedChartKey(row))).length,
      total: expected.size,
    };
  }
}
