import './helpers/due-daily-run';
import { getFlowProducerToken } from '@nestjs/bullmq';
import { AlertBatchPayload } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { FlowJob, FlowProducer, Job } from 'bullmq';
import { AuditService } from '../src/audit/audit.service';
import {
  ActionsGenerator,
  emptyActionRun,
} from '../src/actions/actions.generator';
import { AlertFlushService } from '../src/alerts/alert-flush.service';
import { ALERT_CUTOFF_HOURS, AlertDeadline } from '../src/jobs/alert-deadline';
import {
  alertCutoffJobId,
  alertDeadlineJobId,
  dailyCompleteJobId,
  FLOW_PRODUCERS,
  JOBS,
  QUEUES,
  utcDateKey,
} from '../src/jobs/jobs.types';
import { ErrorTracking } from '../src/observability/error-tracking.service';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';

const SLOW_WORKSPACE_ID = 'ws_slow_store';

describe('Alerts of a daily run one store holds up (e2e)', () => {
  jest.setTimeout(30_000);

  let harness: PipelineHarness;
  let capture: jest.SpyInstance;
  let generate: jest.SpyInstance;
  let finishStore: () => void;
  let finishHeldWork: () => void;
  let primaryId: string;
  let slowId: string;

  const recordCheck = async (keywordId: string) => {
    const tracked = await harness.prisma.trackedKeyword.findMany({
      where: { keywordId },
      select: { appId: true, app: { select: { workspaceId: true } } },
    });
    await harness.prisma.keywordRanking.createMany({
      data: tracked.map(({ appId, app }) => ({
        appId,
        keywordId,
        workspaceId: app.workspaceId,
        date: new Date(utcDateKey()),
        position: 5,
        depth: 200,
      })),
    });
  };

  const seedSlowAlert = (dedupeKey: string) =>
    harness.seedAlert(slowId, dedupeKey, 'rank.dropped', SLOW_WORKSPACE_ID);

  const deadlineJob = () =>
    harness.queue(QUEUES.ALERTS).getJob(alertDeadlineJobId(utcDateKey()));

  const completionJob = () =>
    harness.queue(QUEUES.PIPELINE).getJob(dailyCompleteJobId(utcDateKey()));

  const startDailyRun = () =>
    harness.pipelineWorker.process({
      id: 'repeat:daily:1',
      name: JOBS.DAILY,
      data: {},
    } as Job);

  const cutoffJob = () =>
    harness.queue(QUEUES.ALERTS).getJob(alertCutoffJobId(utcDateKey()));

  const reachJob = async (job: Job | undefined) => {
    await job?.promote();
    await harness.waitFor(async () =>
      expect(await job?.getState()).toBe('completed'),
    );
  };

  const reachDeadline = async () => reachJob(await deadlineJob());

  const reachCutoff = async () => reachJob(await cutoffJob());

  const heldWork = (result?: unknown) =>
    new Promise((resolve) => {
      finishHeldWork = () => resolve(result);
    });

  const runIsComplete = () =>
    harness.waitFor(async () => {
      expect(await (await completionJob())?.getState()).toBe('completed');
      const flush = (await harness.allJobs(QUEUES.ALERTS)).find(
        ({ name }) => name === JOBS.FLUSH_ALERTS,
      );
      expect(await flush?.getState()).toBe('completed');
    });

  const reports = () =>
    harness.webhookDelivery.send.mock.calls
      .map(([, , payload]) => {
        const { apps, totals } = payload as AlertBatchPayload;
        return `${apps[0].app.name} ${totals.events}`;
      })
      .sort();

  const reportsAre = (expected: string[]) =>
    harness.waitFor(() => expect(reports()).toEqual(expected));

  const pendingAlerts = () =>
    harness.prisma.alertEvent.count({ where: { flushedAt: null } });

  beforeAll(async () => {
    harness = await createPipelineHarness();
    await harness.prisma.workspace.upsert({
      where: { id: SLOW_WORKSPACE_ID },
      update: {},
      create: { id: SLOW_WORKSPACE_ID, name: 'Slow store' },
    });
  });

  beforeEach(async () => {
    await harness.reset();
    finishHeldWork = () => undefined;
    capture = jest
      .spyOn(harness.app.get(ErrorTracking), 'capture')
      .mockReturnValue(undefined);
    generate = jest.spyOn(
      harness.app.get(ActionsGenerator, { strict: false }),
      'generateForWorkspace',
    );
    const held = new Promise<void>((resolve) => {
      finishStore = resolve;
    });
    harness.storeJobs.handle.mockImplementation(async (job: Job) => {
      if (job.queueName === QUEUES.GPLAY) await held;
      if (job.name !== JOBS.CHECK_KEYWORD) return;
      await recordCheck((job.data as { keywordId: string }).keywordId);
    });
    const primary = await harness.seedApp(Store.APP_STORE, 'deadline-app');
    primaryId = primary.id;
    const slow = await harness.prisma.app.create({
      data: {
        workspaceId: SLOW_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'slow-app',
        country: 'us',
        name: 'slow-app',
      },
    });
    slowId = slow.id;
    await harness.seedKeyword(primary.id, Store.APP_STORE, 'notes');
    await harness.seedKeyword(slow.id, Store.GOOGLE_PLAY, 'notes');
    await harness.seedWebhook();
    await harness.seedWebhook(SLOW_WORKSPACE_ID);
  });

  afterEach(async () => {
    finishStore();
    finishHeldWork();
    await harness.settle();
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await harness.prisma.workspace.delete({ where: { id: SLOW_WORKSPACE_ID } });
    await harness.close();
  });

  const appStoreIsDone = () =>
    harness.waitFor(async () =>
      expect(
        await harness.prisma.keywordRanking.count({
          where: { appId: primaryId },
        }),
      ).toBe(1),
    );

  it('sends a collected workspace one full report and the other one when the run is done', async () => {
    generate.mockImplementationOnce(async () => {
      await harness.seedAlert(primaryId, 'from-the-actions', 'rank.dropped');
      return emptyActionRun();
    });
    await startDailyRun();
    await harness.seedAlert(primaryId, 'collected', 'rank.dropped');
    await seedSlowAlert('before-deadline');
    await harness.resumeQueues();
    await appStoreIsDone();

    await reachDeadline();

    await reportsAre(['deadline-app 2']);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(await pendingAlerts()).toBe(1);
    expect(capture).toHaveBeenCalledTimes(1);
    expect((capture.mock.calls[0] as [Error])[0].message).toContain(
      'GOOGLE_PLAY',
    );

    await seedSlowAlert('after-deadline');
    finishStore();
    await runIsComplete();

    await reportsAre(['deadline-app 2', 'slow-app 2']);
    expect(await pendingAlerts()).toBe(0);
  });

  it('leaves a workspace that failed at the deadline to the completion', async () => {
    const flush = jest
      .spyOn(harness.app.get(AlertFlushService), 'flush')
      .mockRejectedValueOnce(new Error('injected queue failure'));
    await startDailyRun();
    await harness.seedAlert(primaryId, 'collected', 'rank.dropped');
    await harness.resumeQueues();
    await appStoreIsDone();

    await reachDeadline();

    expect(flush).toHaveBeenCalledTimes(1);
    expect(reports()).toEqual([]);
    expect((await deadlineJob())?.attemptsMade).toBe(1);
    expect(capture).toHaveBeenCalledTimes(2);
    expect((capture.mock.calls[1] as [Error])[0].message).toContain(
      'injected queue failure',
    );

    finishStore();
    await runIsComplete();

    await reportsAre(['deadline-app 1']);
  });

  it('sends the report on time while the pipeline queue is busy with another job', async () => {
    const snapshotAll = jest.spyOn(
      harness.app.get(AuditService),
      'snapshotAll',
    );
    snapshotAll.mockReturnValue(heldWork(0) as Promise<number>);
    await startDailyRun();
    await harness.seedAlert(primaryId, 'collected', 'rank.dropped');
    const snapshot = await harness
      .queue(QUEUES.PIPELINE)
      .add(JOBS.AUDIT_SNAPSHOT, {});
    await harness.resumeQueues();
    await harness.waitFor(() => expect(snapshotAll).toHaveBeenCalled());
    await appStoreIsDone();

    await reachDeadline();

    await reportsAre(['deadline-app 1']);
    expect(await snapshot.getState()).toBe('active');
  });

  it('sends every report on time while the completion still generates actions', async () => {
    generate.mockReturnValueOnce(heldWork(emptyActionRun()));
    finishStore();
    await startDailyRun();
    await harness.seedAlert(primaryId, 'collected', 'rank.dropped');
    await seedSlowAlert('collected-too');
    await harness.resumeQueues();
    await harness.waitFor(() => expect(generate).toHaveBeenCalled());

    await reachDeadline();

    await reportsAre(['deadline-app 1', 'slow-app 1']);
    expect(await (await completionJob())?.getState()).toBe('active');

    await harness.seedAlert(primaryId, 'during-the-actions', 'rank.dropped');
    finishHeldWork();
    await runIsComplete();

    await reportsAre(['deadline-app 1', 'deadline-app 1', 'slow-app 1']);
  });

  it('does nothing at the deadline of a finished run', async () => {
    finishStore();
    await startDailyRun();
    await harness.resumeQueues();
    await runIsComplete();
    await harness.seedAlert(primaryId, 'after-the-run', 'rank.dropped');

    await reachDeadline();

    expect(harness.webhookDelivery.send).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    expect(
      await harness.prisma.alertEvent.count({ where: { flushedAt: null } }),
    ).toBe(1);
  });

  it('keeps one deadline and one cutoff when the fan out runs again', async () => {
    await startDailyRun();
    const first = await deadlineJob();
    const firstCutoff = await cutoffJob();
    await startDailyRun();

    const deadlines = (await harness.allJobs(QUEUES.ALERTS)).filter(
      (job) => job.name === JOBS.ALERT_DEADLINE,
    );
    expect(deadlines.map(({ id }) => id).sort()).toEqual([
      alertDeadlineJobId(utcDateKey()),
      alertCutoffJobId(utcDateKey()),
    ]);
    expect((await deadlineJob())?.timestamp).toBe(first?.timestamp);
    expect((await cutoffJob())?.timestamp).toBe(firstCutoff?.timestamp);
  });

  it('sends a waiting workspace what is recorded at the cutoff and the rest at completion', async () => {
    await startDailyRun();
    await harness.seedAlert(primaryId, 'collected', 'rank.dropped');
    await seedSlowAlert('before-deadline');
    await harness.resumeQueues();
    await appStoreIsDone();
    await reachDeadline();
    await reportsAre(['deadline-app 1']);

    await seedSlowAlert('before-cutoff');
    await reachCutoff();

    await reportsAre(['deadline-app 1', 'slow-app 2']);
    expect(await pendingAlerts()).toBe(0);
    expect(capture).toHaveBeenCalledTimes(2);
    expect((capture.mock.calls[1] as [Error])[0].message).toContain(
      'after 12 hours',
    );

    await seedSlowAlert('after-cutoff');
    finishStore();
    await runIsComplete();

    await reportsAre(['deadline-app 1', 'slow-app 1', 'slow-app 2']);
    expect(await pendingAlerts()).toBe(0);
  });

  it('keeps a cutoff retry to what was recorded at its first attempt', async () => {
    const producer = harness.app.get<FlowProducer>(
      getFlowProducerToken(FLOW_PRODUCERS.ALERT_DELIVERY),
      { strict: false },
    );
    const addBulk = producer.addBulk.bind(producer);
    let refuseSlow = true;
    jest.spyOn(producer, 'addBulk').mockImplementation((flows: FlowJob[]) => {
      const [{ data }] = flows as { data: { workspaceId: string } }[];
      return refuseSlow && data.workspaceId === SLOW_WORKSPACE_ID
        ? Promise.reject(new Error('injected queue failure'))
        : addBulk(flows);
    });
    await startDailyRun();
    await harness.seedAlert(primaryId, 'before-cutoff', 'rank.dropped');
    await seedSlowAlert('before-cutoff');
    await (await cutoffJob())?.remove();
    await harness.app
      .get(AlertDeadline, { strict: false })
      .schedule(
        utcDateKey(),
        new Date(Date.now() - ALERT_CUTOFF_HOURS * 3_600_000),
      );
    await harness.resumeQueues();
    await harness.waitFor(async () => {
      const cutoff = await cutoffJob();
      expect(cutoff?.attemptsMade).toBe(1);
      expect(await cutoff?.getState()).toBe('delayed');
    });
    await reportsAre(['deadline-app 1']);

    await harness.seedAlert(primaryId, 'after-cutoff', 'rank.dropped');
    refuseSlow = false;
    await reachCutoff();

    await reportsAre(['deadline-app 1', 'slow-app 1']);
    expect(await pendingAlerts()).toBe(1);

    finishStore();
    await runIsComplete();

    await reportsAre(['deadline-app 1', 'deadline-app 1', 'slow-app 1']);
    expect(await pendingAlerts()).toBe(0);
  });

  it('generates no actions at the cutoff and sends them when the run is done', async () => {
    let actionsSeeded = false;
    generate.mockImplementation(async () => {
      if (!actionsSeeded) {
        actionsSeeded = true;
        await harness.seedAlert(primaryId, 'from-the-actions', 'rank.dropped');
      }
      return emptyActionRun();
    });
    await startDailyRun();
    await harness.seedAlert(primaryId, 'collected', 'rank.dropped');
    await seedSlowAlert('before-cutoff');
    await harness.resumeQueues();
    await appStoreIsDone();

    await reachCutoff();

    await reportsAre(['deadline-app 1', 'slow-app 1']);
    expect(generate).not.toHaveBeenCalled();

    finishStore();
    await runIsComplete();

    await reportsAre(['deadline-app 1', 'deadline-app 1', 'slow-app 1']);
    expect(await pendingAlerts()).toBe(0);
  });

  it('sends nothing at the cutoff once the run completed', async () => {
    await startDailyRun();
    await harness.seedAlert(primaryId, 'collected', 'rank.dropped');
    await harness.resumeQueues();
    finishStore();
    await runIsComplete();
    const sent = reports();

    await reachCutoff();

    expect(reports()).toEqual(sent);
    expect(capture).not.toHaveBeenCalled();
  });
});
