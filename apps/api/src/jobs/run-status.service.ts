import { Injectable } from '@nestjs/common';
import {
  STORES,
  type Store,
  type StoreRunStatus,
  type WorkspaceRunStatus,
} from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { captureDayFloor, captureWindowStart } from './capture-window';
import { runStateOf } from './run-state';
import { RunTrigger } from './run-trigger';

const HOUR_MS = 3_600_000;

interface CaptureRow {
  store: Store;
  captured: number;
  lastCaptureAt: Date | null;
}

interface TrackedRow {
  store: Store;
  tracked: number;
  keywordIds: string[];
  appIds: string[];
  checks: string[];
}

@Injectable()
export class RunStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runTrigger: RunTrigger,
  ) {}

  async forWorkspace(now = new Date()): Promise<WorkspaceRunStatus> {
    const { slot, startedAt } = await this.runTrigger.latest(now);

    const tracking = await this.tracked();
    const captures = await this.captures(
      captureWindowStart(slot, now),
      tracking,
    );

    const stores: StoreRunStatus[] = STORES.map((store) => ({
      store,
      tracked: tracking.find((row) => row.store === store)?.tracked ?? 0,
      captured: captures.find((row) => row.store === store)?.captured ?? 0,
    })).filter((status) => status.tracked > 0 || status.captured > 0);

    const tracked = sum(stores, (store) => store.tracked);
    const captured = sum(stores, (store) => store.captured);

    return {
      state: runStateOf({
        tracked,
        captured,
        hoursSinceTrigger: (now.getTime() - startedAt.getTime()) / HOUR_MS,
      }),
      startedAt: startedAt.toISOString(),
      lastCaptureAt: latestCapture(captures),
      tracked,
      captured,
      stores,
    };
  }

  private tracked(): Promise<TrackedRow[]> {
    return this.prisma.$queryRaw<TrackedRow[]>`
      SELECT k."store",
             COUNT(DISTINCT t."keywordId")::int AS tracked,
             array_agg(DISTINCT t."keywordId") AS "keywordIds",
             array_agg(DISTINCT t."appId") AS "appIds",
             array_agg(t."appId" || '~' || t."keywordId") AS checks
      FROM "TrackedKeyword" t
      JOIN "Keyword" k ON k."id" = t."keywordId"
      WHERE t."active" = true
      GROUP BY 1
    `;
  }

  private captures(since: Date, tracked: TrackedRow[]): Promise<CaptureRow[]> {
    return this.prisma.$queryRaw<CaptureRow[]>`
      SELECT k."store",
             COUNT(DISTINCT r."keywordId")::int AS captured,
             MAX(r."createdAt") AS "lastCaptureAt"
      FROM "KeywordRanking" r
      JOIN "Keyword" k ON k."id" = r."keywordId"
      WHERE r."appId" = ANY(${tracked.flatMap(({ appIds }) => appIds)}::text[])
        AND r."keywordId" = ANY(${tracked.flatMap(({ keywordIds }) => keywordIds)}::text[])
        AND r."appId" || '~' || r."keywordId" = ANY(${tracked.flatMap(({ checks }) => checks)}::text[])
        AND r."date" >= ${captureDayFloor(since)}::date
        AND r."createdAt" >= ${since}
      GROUP BY 1
    `;
  }
}

function sum<T>(rows: T[], select: (row: T) => number): number {
  return rows.reduce((total, row) => total + select(row), 0);
}

function latestCapture(rows: CaptureRow[]): string | null {
  const times = rows
    .map((row) => row.lastCaptureAt)
    .filter((value): value is Date => value !== null)
    .map((value) => value.getTime());
  return times.length === 0 ? null : new Date(Math.max(...times)).toISOString();
}
