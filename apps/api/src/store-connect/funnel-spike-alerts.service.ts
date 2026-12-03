import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  addUtcDays,
  type FunnelSpikeEvidence,
  type FunnelSpikePayload,
  type Store,
} from '@asobeast/shared';
import { AlertOutbox } from '../alerts/alert-outbox';
import { startOfUtcDay, toDateKey } from '../analytics/analytics.support';
import { EVERY_LISTING } from '../apps/listing';
import { readChangeDetail } from '../changes/change-detail';
import { PrismaService } from '../prisma/prisma.service';
import { funnelSpikePayloads } from './funnel-spike-payload';
import { startingSpikes } from './funnel-spikes';
import { FunnelSpikesService } from './funnel-spikes.service';
import {
  finalReportedThrough,
  finalThrough,
  importedThrough,
  reportScope,
} from './store-funnel';
import { reporting, StoreFunnelService } from './store-funnel.service';

export const SPIKE_ALERT_MAX_AGE_DAYS = 14;
export const PLAY_FILE_WAIT_DAYS = 12;

const STORY_LEAD_DAYS = 1;
const STORY_LAG_DAYS = 3;

const JUDGED_REQUEST = {
  id: true,
  spikesJudgedThrough: true,
  app: {
    select: { id: true, name: true, store: true, country: true, iconUrl: true },
  },
} satisfies Prisma.StoreReportRequestSelect;

type JudgedRequest = Prisma.StoreReportRequestGetPayload<{
  select: typeof JUDGED_REQUEST;
}>;

interface JudgedDays {
  firstDate: string;
  from: string;
  through: string;
}

const dayFrom = (date: string, offset: number): Date =>
  new Date(addUtcDays(date, offset));

const laterOf = (date: string, other: string): string =>
  date > other ? date : other;

@Injectable()
export class FunnelSpikeAlerts {
  private readonly logger = new Logger(FunnelSpikeAlerts.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly funnel: StoreFunnelService,
    private readonly spikes: FunnelSpikesService,
    private readonly outbox: AlertOutbox,
  ) {}

  async run(store: Store, now = new Date()): Promise<void> {
    const requests = await this.prisma.storeReportRequest.findMany({
      where: { ...reporting(store), app: { isCompetitor: false } },
      select: JUDGED_REQUEST,
    });
    for (const request of requests) {
      try {
        await this.judge(request, now);
      } catch (error: unknown) {
        this.logger.warn(
          `funnel spikes of app ${request.app.id} were not judged: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private async judge(request: JudgedRequest, now: Date): Promise<void> {
    const { app, spikesJudgedThrough } = request;
    const today = startOfUtcDay(now);
    const { firstDate, lastDate } = await this.funnel.range(app.id);
    if (!spikesJudgedThrough || !firstDate) {
      await this.settle(request, finalThrough(today, app.store), []);
      return;
    }
    const unjudged = addUtcDays(toDateKey(spikesJudgedThrough), 1);
    const from = laterOf(
      unjudged,
      addUtcDays(toDateKey(today), -SPIKE_ALERT_MAX_AGE_DAYS),
    );
    const through = await this.importedDays(
      app,
      laterOf(from, addUtcDays(toDateKey(today), 1 - PLAY_FILE_WAIT_DAYS)),
      finalReportedThrough(today, lastDate, app.store),
    );
    if (unjudged > through) return;
    await this.settle(
      request,
      through,
      await this.alertsOf(app, { firstDate, from, through }, now),
    );
  }

  private async importedDays(
    { id, store, country }: JudgedRequest['app'],
    from: string,
    through: string,
  ): Promise<string> {
    if (store !== 'GOOGLE_PLAY' || from > through) return through;
    const reports = await Promise.all(
      [undefined, country].map((scope) =>
        this.funnel.reportedDates(
          id,
          new Date(from),
          reportScope(store, scope),
        ),
      ),
    );
    return importedThrough(reports, from, through);
  }

  private async alertsOf(
    app: JudgedRequest['app'],
    { firstDate, from, through }: JudgedDays,
    now: Date,
  ): Promise<FunnelSpikePayload[]> {
    if (from > through) return [];
    const scopes = await this.spikes.everyScope(app, from, firstDate);
    const alerts: FunnelSpikePayload[] = [];
    for (let date = from; date <= through; date = addUtcDays(date, 1)) {
      const spikes = startingSpikes(scopes, date);
      if (spikes.length === 0) continue;
      const evidence = await this.evidenceOf(app.id, date);
      alerts.push(...funnelSpikePayloads({ app, date, spikes, evidence, now }));
    }
    return alerts;
  }

  private async settle(
    { id, spikesJudgedThrough }: JudgedRequest,
    through: string,
    alerts: FunnelSpikePayload[],
  ): Promise<void> {
    await this.prisma.withTransaction(async (tx) => {
      const { count } = await tx.storeReportRequest.updateMany({
        where: { id, spikesJudgedThrough },
        data: { spikesJudgedThrough: new Date(through) },
      });
      if (count === 0) return;
      for (const alert of alerts) {
        await this.outbox.record(
          tx,
          `the ${alert.event} of app ${alert.app.id} on ${alert.date}`,
          () => Promise.resolve(alert),
        );
      }
    });
  }

  private async evidenceOf(
    appId: string,
    date: string,
  ): Promise<FunnelSpikeEvidence | null> {
    return (
      (await this.storyAround(appId, date)) ??
      (await this.nominationOn(appId, date))
    );
  }

  private async storyAround(
    appId: string,
    date: string,
  ): Promise<FunnelSpikeEvidence | null> {
    const changes = await this.prisma.changeEvent.findMany({
      where: {
        appId,
        ...EVERY_LISTING,
        field: 'featuring',
        capturedAt: {
          gte: dayFrom(date, -STORY_LEAD_DAYS),
          lt: dayFrom(date, STORY_LAG_DAYS + 1),
        },
      },
      orderBy: { capturedAt: 'asc' },
      select: { detail: true },
    });
    const [story] = changes.flatMap(({ detail }) => {
      const change = readChangeDetail(detail);
      return change?.kind === 'featuring' ? change.added : [];
    });
    return story ? { kind: 'story', title: story.title } : null;
  }

  private async nominationOn(
    appId: string,
    date: string,
  ): Promise<FunnelSpikeEvidence | null> {
    const covering = await this.prisma.featuringSync.count({
      where: {
        appId,
        submittedNominations: { gt: 0 },
        publishStartDate: { lt: dayFrom(date, 1) },
        OR: [
          { publishEndDate: null },
          { publishEndDate: { gte: dayFrom(date, 0) } },
        ],
      },
    });
    return covering > 0 ? { kind: 'nomination' } : null;
  }
}
