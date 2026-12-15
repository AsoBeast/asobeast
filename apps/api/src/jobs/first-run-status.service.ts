import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FIRST_RUN_HISTORY_DAYS,
  FIRST_RUN_STAGES,
  type FirstRunStage,
  type FirstRunStageStatus,
  type FirstRunStatus,
} from '@asobeast/shared';
import { Queue } from 'bullmq';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { nextDailyRun, nextWeeklyRun } from './daily-schedule';
import { QUEUES, resolveSubtitleJobId } from './jobs.types';
import { queuedJobPending } from './queued-job-pending';
import { LATEST_HOME_LISTING } from '../apps/listing';

const DAY_MS = 24 * 60 * 60_000;
const REVIEW_BACKFILL_GRACE_MS = DAY_MS;
const FIRST_RUN_WINDOW_MS = FIRST_RUN_HISTORY_DAYS * DAY_MS;

interface ReadyRow {
  ready: number;
}

interface RecentRow {
  keywordIds: string[];
  days: number;
}

interface Captures {
  keywords: number;
  days: number;
}

interface StageInput {
  ready: number;
  total: number;
  expectedBy: Date | null;
}

@Injectable()
export class FirstRunStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
  ) {}

  async forApp(appId: string, now = new Date()): Promise<FirstRunStatus> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        createdAt: true,
        delistedAt: true,
        snapshots: {
          ...LATEST_HOME_LISTING,
          select: { ratingCount: true },
        },
      },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }

    const keywordIds = await this.activeKeywords(appId);
    const tracked = keywordIds.length;
    const captures = await this.captures(appId, keywordIds);
    const scored = await this.scoredKeywords(keywordIds);
    const reviewed = await this.hasReview(appId);
    const subtitlePending = await queuedJobPending(
      this.appStoreQueue,
      resolveSubtitleJobId(appId),
    );

    const snapshot = app.snapshots[0];
    const age = now.getTime() - app.createdAt.getTime();
    const historyTotal = tracked === 0 ? 0 : FIRST_RUN_HISTORY_DAYS;
    const historyReady = Math.min(captures.days, historyTotal);
    const backfillPending =
      (snapshot?.ratingCount ?? 0) > 0 && age < REVIEW_BACKFILL_GRACE_MS;
    const inputs: Record<FirstRunStage, StageInput> = {
      metadata: listingStage(
        snapshot !== undefined,
        subtitlePending,
        app.delistedAt !== null,
      ),
      keywords: { ready: tracked, total: tracked, expectedBy: null },
      rankings: {
        ready: captures.keywords,
        total: tracked,
        expectedBy: nextDailyRun(this.cron('CRON_DAILY'), now),
      },
      scores: {
        ready: scored,
        total: tracked,
        expectedBy: nextWeeklyRun(this.cron('CRON_SCORING'), now),
      },
      reviews: {
        ready: reviewed ? 1 : 0,
        total: reviewed || backfillPending ? 1 : 0,
        expectedBy: null,
      },
      history: {
        ready: historyReady,
        total: historyTotal,
        expectedBy: new Date(
          now.getTime() + (historyTotal - historyReady) * DAY_MS,
        ),
      },
    };

    const stages = FIRST_RUN_STAGES.map((stage) =>
      stageStatus(stage, inputs[stage], age < FIRST_RUN_WINDOW_MS),
    );

    return {
      appId,
      complete: stages.every((stage) => stage.complete),
      stages,
    };
  }

  private cron(key: 'CRON_DAILY' | 'CRON_SCORING'): string {
    return this.config.get(key, { infer: true });
  }

  private async activeKeywords(appId: string): Promise<string[]> {
    const tracked = await this.prisma.trackedKeyword.findMany({
      where: { appId, active: true },
      select: { keywordId: true },
    });
    return tracked.map(({ keywordId }) => keywordId);
  }

  private async captures(
    appId: string,
    keywordIds: string[],
  ): Promise<Captures> {
    const [recent] = await this.prisma.$queryRaw<RecentRow[]>`
      WITH recent AS (
        SELECT "keywordId", "date"
        FROM "KeywordRanking"
        WHERE "appId" = ${appId} AND "keywordId" = ANY(${keywordIds}::text[])
        ORDER BY "date" DESC
        LIMIT ${keywordIds.length * FIRST_RUN_HISTORY_DAYS}
      )
      SELECT
        ARRAY(SELECT DISTINCT "keywordId" FROM recent) AS "keywordIds",
        (SELECT COUNT(DISTINCT "date")::int FROM recent) AS days
    `;
    const ranked = new Set(recent.keywordIds);
    const older = await this.rankedKeywords(
      appId,
      keywordIds.filter((id) => !ranked.has(id)),
    );
    return { keywords: ranked.size + older, days: recent.days };
  }

  private async rankedKeywords(
    appId: string,
    keywordIds: string[],
  ): Promise<number> {
    if (keywordIds.length === 0) return 0;
    const [row] = await this.prisma.$queryRaw<ReadyRow[]>`
      SELECT COUNT(DISTINCT "keywordId")::int AS ready
      FROM "KeywordRanking"
      WHERE "appId" = ${appId} AND "keywordId" = ANY(${keywordIds}::text[])
    `;
    return row.ready;
  }

  private async scoredKeywords(keywordIds: string[]): Promise<number> {
    const [row] = await this.prisma.$queryRaw<ReadyRow[]>`
      SELECT COUNT(*)::int AS ready
      FROM unnest(${keywordIds}::text[]) AS keyword(id)
      WHERE EXISTS (
        SELECT 1 FROM "KeywordMetric" m WHERE m."keywordId" = keyword.id
      )
    `;
    return row.ready;
  }

  private async hasReview(appId: string): Promise<boolean> {
    const review = await this.prisma.review.findFirst({
      where: { appId },
      select: { id: true },
    });
    return review !== null;
  }
}

function stageStatus(
  stage: FirstRunStage,
  input: StageInput,
  withinWindow: boolean,
): FirstRunStageStatus {
  const total = withinWindow ? input.total : input.ready;
  const complete = input.ready >= total;
  return {
    stage,
    ready: input.ready,
    total,
    complete,
    expectedBy: complete ? null : (input.expectedBy?.toISOString() ?? null),
  };
}

function listingStage(
  captured: boolean,
  subtitlePending: boolean,
  delisted: boolean,
): StageInput {
  if (delisted) {
    const count = captured ? 1 : 0;
    return { ready: count, total: count, expectedBy: null };
  }
  return {
    ready: captured && !subtitlePending ? 1 : 0,
    total: 1,
    expectedBy: null,
  };
}
