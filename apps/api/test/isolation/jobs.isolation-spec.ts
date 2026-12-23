import { getQueueToken } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { AlertFlushService } from '../../src/alerts/alert-flush.service';
import { DefaultAlertsService } from '../../src/alerts/default-alerts.service';
import { ListingCaptureService } from '../../src/apps/listing-capture.service';
import { AuditService } from '../../src/audit/audit.service';
import { WorkspaceContext } from '../../src/common/tenancy/workspace-context';
import { JobWorkspaceMissingError } from '../../src/jobs/job-workspace';
import { JOBS, QUEUES } from '../../src/jobs/jobs.types';
import { DefaultAlertsRun } from '../../src/jobs/default-alerts-run';
import { utcDateKey } from '../../src/jobs/jobs.types';
import { PipelineService } from '../../src/jobs/pipeline.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ReviewsService } from '../../src/reviews/reviews.service';
import { FunnelSpikeAlerts } from '../../src/store-connect/funnel-spike-alerts.service';
import { StoreAppNotFoundError } from '../../src/store-providers/errors';
import { StoreProviderRegistry } from '../../src/store-providers/store-provider.registry';
import type { ReviewResult } from '../../src/store-providers/types';
import { RetentionService } from '../../src/jobs/retention.service';
import { StoreJobsHandler } from '../../src/jobs/store-jobs.handler';
import { createIsolationFixture, IsolationFixture } from './fixture';

interface AlertBatchJob {
  workspaceId: string;
  webhookId?: string;
  payload: { apps?: { id: string }[] };
}

describe('Job isolation', () => {
  let fixture: IsolationFixture;

  const queue = (name: string): Queue =>
    fixture.app.get<Queue>(getQueueToken(name), { strict: false });

  const jobsOn = (name: string): Promise<Job[]> =>
    queue(name).getJobs([
      'wait',
      'paused',
      'prioritized',
      'delayed',
      'waiting-children',
    ]);

  const deliveriesOn = async (name: string): Promise<Job[]> =>
    (await jobsOn(name)).filter((job) => job.name !== JOBS.RELAY_ALERTS);

  beforeAll(async () => {
    fixture = await createIsolationFixture();
  }, 60_000);

  afterAll(() => fixture.close());

  it('stamps every daily child with the workspace that scheduled it', async () => {
    await fixture.app.get(PipelineService).fanOutDaily();

    const children = [
      ...(await jobsOn(QUEUES.APP_STORE)),
      ...(await jobsOn(QUEUES.GPLAY)),
    ];
    const byWorkspace = new Map<string, number>();
    for (const job of children) {
      const { workspaceId } = job.data as { workspaceId: string };
      expect([fixture.a.id, fixture.b.id]).toContain(workspaceId);
      byWorkspace.set(workspaceId, (byWorkspace.get(workspaceId) ?? 0) + 1);
    }

    expect(byWorkspace.get(fixture.a.id)).toBeGreaterThan(0);
    expect(byWorkspace.get(fixture.b.id)).toBeGreaterThan(0);
  });

  it('keeps a refresh job pointed at its own workspace app', async () => {
    const refreshes = (await jobsOn(QUEUES.APP_STORE))
      .filter((job) => job.name === 'refresh-app')
      .map((job) => job.data as { appId: string; workspaceId: string });

    for (const job of refreshes) {
      const app = await fixture.db.app.findUniqueOrThrow({
        where: { id: job.appId },
        select: { workspaceId: true },
      });
      expect(app.workspaceId).toBe(job.workspaceId);
    }
  });

  it('fails a store job whose payload carries no workspace', async () => {
    const handler = fixture.app.get(StoreJobsHandler);

    await expect(
      handler.handle({
        name: 'refresh-app',
        id: '1',
        data: { appId: fixture.a.appleAppId },
      } as Job),
    ).rejects.toThrow(JobWorkspaceMissingError);
  });

  it('delivers one alert batch per workspace, each carrying only its own apps', async () => {
    for (const workspace of [fixture.a, fixture.b]) {
      await fixture.db.alertEvent.create({
        data: {
          workspaceId: workspace.id,
          event: 'metadata.changed',
          appId: workspace.appleAppId,
          dedupeKey: `${workspace.id}-metadata`,
          payload: {
            event: 'metadata.changed',
            occurredAt: new Date().toISOString(),
            app: { id: workspace.appleAppId, name: workspace.id },
            changes: [{ field: 'title', before: 'Old', after: workspace.id }],
          },
        },
      });
    }

    const result = await fixture.app
      .get(AlertFlushService)
      .flushEveryWorkspace(new Date());
    expect(result.flushed).toBe(2);

    const delivered = (await deliveriesOn(QUEUES.ALERTS)).map(
      (job) => job.data as AlertBatchJob,
    );
    expect(delivered.length).toBeGreaterThan(0);

    for (const job of delivered) {
      const owner = job.workspaceId === fixture.a.id ? fixture.a : fixture.b;
      const stranger = job.workspaceId === fixture.a.id ? fixture.b : fixture.a;

      expect(JSON.stringify(job.payload)).toContain(owner.appleAppId);
      expect(JSON.stringify(job.payload)).not.toContain(stranger.appleAppId);
    }
  });

  it('targets each webhook from its own workspace only', async () => {
    const delivered = (await deliveriesOn(QUEUES.ALERTS)).map(
      (job) => job.data as AlertBatchJob,
    );

    for (const job of delivered) {
      if (!job.webhookId) continue;
      const webhook = await fixture.db.webhook.findUniqueOrThrow({
        where: { id: job.webhookId },
        select: { workspaceId: true },
      });
      expect(webhook.workspaceId).toBe(job.workspaceId);
    }
  });

  it('snapshots an audit score into each workspace separately', async () => {
    const before = await fixture.db.auditScore.count();

    await fixture.app.get(AuditService).snapshotAll();

    const rows = await fixture.db.auditScore.findMany({
      select: { app: { select: { workspaceId: true } } },
    });
    expect(rows.length).toBeGreaterThanOrEqual(before);
    expect(new Set(rows.map((row) => row.app.workspaceId))).toEqual(
      new Set([fixture.a.id, fixture.b.id]),
    );
  });

  it('cannot mint one action fingerprint for two workspaces tracking the same app', async () => {
    const fingerprints = await fixture.db.actionItem.findMany({
      select: { workspaceId: true, fingerprint: true, appId: true },
    });

    expect(new Set(fingerprints.map((row) => row.appId)).size).toBe(
      fingerprints.length,
    );
    expect(new Set(fingerprints.map((row) => row.workspaceId))).toEqual(
      new Set([fixture.a.id, fixture.b.id]),
    );
  });

  it('gives each workspace its own category job so neither is deduplicated away', async () => {
    const categories = [
      ...(await jobsOn(QUEUES.APP_STORE)),
      ...(await jobsOn(QUEUES.GPLAY)),
    ].filter((job) => job.name === 'check-category');

    const owners = categories.map(
      (job) => (job.data as { workspaceId: string }).workspaceId,
    );
    expect(new Set(owners)).toEqual(new Set([fixture.a.id, fixture.b.id]));
    for (const job of categories) {
      const { workspaceId } = job.data as { workspaceId: string };
      expect(job.id).toContain(workspaceId);
    }
    expect(new Set(categories.map((job) => job.id)).size).toBe(
      categories.length,
    );
  });

  it('prunes both workspaces by age without touching the wrong rows', async () => {
    const before = await fixture.db.keywordRanking.groupBy({
      by: ['workspaceId'],
      _count: { _all: true },
    });

    await fixture.app.get(RetentionService).prune();

    const after = await fixture.db.keywordRanking.groupBy({
      by: ['workspaceId'],
      _count: { _all: true },
    });
    expect(after).toEqual(before);
  });

  it('keeps a rating drop alert in the workspace whose capture raised it', async () => {
    const workspaces = [fixture.a, fixture.b];
    const scope = fixture.app.get(WorkspaceContext);
    const prisma = fixture.app.get(PrismaService);
    for (const workspace of workspaces) {
      await fixture.db.appSnapshot.create({
        data: {
          appId: workspace.appleAppId,
          title: 'Shared Fixture',
          description: 'Shared description',
          raw: {},
          ratingAvg: 4.8,
          ratingCount: 100,
          version: '1.0.0',
          capturedAt: new Date(Date.now() - 8 * 86_400_000),
        },
      });
      await scope.run(workspace.id, () =>
        fixture.app
          .get(ListingCaptureService)
          .refreshListing(workspace.appleAppId),
      );
    }

    for (const workspace of workspaces) {
      const stored = await fixture.db.alertEvent.findMany({
        where: { workspaceId: workspace.id, event: 'rating.dropped' },
        select: { appId: true },
      });
      const visible = await scope.run(workspace.id, () =>
        prisma.alertEvent.findMany({
          where: { event: 'rating.dropped' },
          select: { appId: true },
        }),
      );

      expect(stored).toEqual([{ appId: workspace.appleAppId }]);
      expect(visible).toEqual([{ appId: workspace.appleAppId }]);
    }
  });

  it('keeps a review spike alert in the workspace whose sync raised it', async () => {
    const scope = fixture.app.get(WorkspaceContext);
    const prisma = fixture.app.get(PrismaService);
    const noon = (daysAgo: number) => {
      const now = new Date();
      return new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate(),
          12,
        ) -
          daysAgo * 86_400_000,
      );
    };
    const burst: ReviewResult[] = Array.from({ length: 9 }, (_, index) => ({
      reviewId: `spike-${index}`,
      score: 1,
      text: 'crashes on launch',
      updatedAt: noon(1),
    }));
    const registry = fixture.app.get(StoreProviderRegistry);
    const original = registry.get.bind(registry);
    const spy = jest.spyOn(registry, 'get').mockImplementation((store) => ({
      ...original(store),
      reviews: () => Promise.resolve(burst),
    }));
    for (const workspace of [fixture.a, fixture.b]) {
      await fixture.db.review.createMany({
        data: Array.from({ length: 40 }, (_, back) => ({
          appId: workspace.appleAppId,
          reviewId: `history-${back}`,
          score: 5,
          text: 'calm',
          reviewedAt: noon(back + 2),
        })),
      });
      await scope.run(workspace.id, () =>
        fixture.app.get(ReviewsService).syncReviews({
          appId: workspace.appleAppId,
          pages: 1,
          backfill: false,
        }),
      );
    }
    spy.mockRestore();

    for (const workspace of [fixture.a, fixture.b]) {
      const stored = await fixture.db.alertEvent.findMany({
        where: { workspaceId: workspace.id, event: 'review.spike' },
        select: { appId: true },
      });
      const visible = await scope.run(workspace.id, () =>
        prisma.alertEvent.findMany({
          where: { event: 'review.spike' },
          select: { appId: true },
        }),
      );

      expect(stored).toEqual([{ appId: workspace.appleAppId }]);
      expect(visible).toEqual([{ appId: workspace.appleAppId }]);
    }
  });

  it('keeps a funnel spike alert in the workspace whose console reported it', async () => {
    const scope = fixture.app.get(WorkspaceContext);
    const prisma = fixture.app.get(PrismaService);
    const now = new Date();
    const dayAgo = (daysAgo: number) =>
      new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
          daysAgo * 86_400_000,
      );
    const workspaces = [fixture.a, fixture.b];
    for (const { id: workspaceId, appleAppId: appId } of workspaces) {
      await fixture.db.storeReportRequest.updateMany({
        where: { appId },
        data: { spikesJudgedThrough: dayAgo(5) },
      });
      await fixture.db.storeFunnelDay.createMany({
        data: Array.from({ length: 60 }, (_, daysAgo) => ({
          workspaceId,
          appId,
          date: dayAgo(daysAgo),
          territory: 'United States',
          country: 'us',
          sourceType: 'browse',
          pageType: 'productPage',
          impressions: daysAgo === 4 ? 5000 : 10,
          uniqueImpressions: 10,
          pageViews: 1,
          uniquePageViews: 1,
          gets: 1,
          uniqueGets: 1,
          processingDate: dayAgo(daysAgo),
        })),
      });
    }

    const stored = async (workspaceId: string) =>
      fixture.db.alertEvent.findMany({
        where: { workspaceId, event: 'funnel.browse_spike' },
        select: { appId: true },
      });
    const judge = (workspaceId: string) =>
      scope.run(workspaceId, () =>
        fixture.app.get(FunnelSpikeAlerts).run('APP_STORE'),
      );

    await judge(fixture.a.id);
    expect(await stored(fixture.b.id)).toEqual([]);
    await judge(fixture.b.id);

    for (const workspace of workspaces) {
      const visible = await scope.run(workspace.id, () =>
        prisma.alertEvent.findMany({
          where: { event: 'funnel.browse_spike' },
          select: { appId: true },
        }),
      );

      expect(await stored(workspace.id)).toEqual([
        { appId: workspace.appleAppId },
      ]);
      expect(visible).toEqual([{ appId: workspace.appleAppId }]);
    }
  });

  it('keeps a competitor delisting alert in the workspace that tracks it', async () => {
    const scope = fixture.app.get(WorkspaceContext);
    const prisma = fixture.app.get(PrismaService);
    const registry = fixture.app.get(StoreProviderRegistry);
    const original = registry.get.bind(registry);
    const spy = jest.spyOn(registry, 'get').mockImplementation((store) => ({
      ...original(store),
      getApp: (storeAppId: string) =>
        Promise.reject(new StoreAppNotFoundError(store, storeAppId)),
    }));
    for (const workspace of [fixture.a, fixture.b]) {
      await scope.run(workspace.id, () =>
        fixture.app
          .get(ListingCaptureService)
          .refreshListing(workspace.competitorId),
      );
    }
    spy.mockRestore();

    const ids = [];
    for (const workspace of [fixture.a, fixture.b]) {
      const stored = await fixture.db.alertEvent.findMany({
        where: { workspaceId: workspace.id, event: 'app.delisted' },
        select: { appId: true },
      });
      const visible = await scope.run(workspace.id, () =>
        prisma.alertEvent.findMany({
          where: { event: 'app.delisted' },
          select: { appId: true },
        }),
      );

      expect(stored).toEqual([{ appId: workspace.competitorId }]);
      expect(visible).toEqual([{ appId: workspace.competitorId }]);
      ids.push(workspace.competitorId);
    }
    expect(new Set(ids).size).toBe(2);
  });

  it('keeps a competitor rating jump alert in the workspace that tracks it', async () => {
    const scope = fixture.app.get(WorkspaceContext);
    const prisma = fixture.app.get(PrismaService);
    for (const workspace of [fixture.a, fixture.b]) {
      await fixture.db.appSnapshot.createMany({
        data: Array.from({ length: 29 }, (_, index) => ({
          appId: workspace.competitorId,
          title: 'Shared rival',
          description: 'Shared description',
          raw: {},
          ratingCount: 40,
          capturedAt: new Date(Date.now() - (index + 1) * 86_400_000),
        })),
      });
      await scope.run(workspace.id, () =>
        fixture.app
          .get(ListingCaptureService)
          .refreshListing(workspace.competitorId),
      );
    }

    for (const workspace of [fixture.a, fixture.b]) {
      const visible = await scope.run(workspace.id, () =>
        prisma.alertEvent.findMany({
          where: { event: 'competitor.rating_spike' },
          select: { appId: true, workspaceId: true },
        }),
      );

      expect(visible).toEqual([
        { appId: workspace.competitorId, workspaceId: workspace.id },
      ]);
    }
  });

  it('creates the essential alert of each workspace for its own owner', async () => {
    const date = utcDateKey();
    const workspaces = [fixture.a, fixture.b];
    for (const workspace of workspaces) {
      await fixture.db.webhook.deleteMany({
        where: { workspaceId: workspace.id },
      });
      await fixture.db.emailAlert.deleteMany({
        where: { workspaceId: workspace.id },
      });
      await fixture.db.workspace.update({
        where: { id: workspace.id },
        data: { defaultAlertsAt: null },
      });
      await fixture.db.keywordRanking.upsert({
        where: {
          appId_keywordId_date: {
            appId: workspace.appleAppId,
            keywordId: workspace.keywordId,
            date: new Date(`${date}T00:00:00.000Z`),
          },
        },
        update: {},
        create: {
          appId: workspace.appleAppId,
          workspaceId: workspace.id,
          keywordId: workspace.keywordId,
          date: new Date(`${date}T00:00:00.000Z`),
          position: 7,
        },
      });
    }
    const mail = jest
      .spyOn(fixture.app.get(DefaultAlertsService), 'mailWorks', 'get')
      .mockReturnValue(true);

    await fixture.app.get(DefaultAlertsRun).run(date);
    mail.mockRestore();

    for (const workspace of workspaces) {
      const alerts = await fixture.db.emailAlert.findMany({
        where: { defaultOrigin: true, email: workspace.email },
        select: { workspaceId: true },
      });
      expect(alerts).toEqual([{ workspaceId: workspace.id }]);
    }
  });
});
