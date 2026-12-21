import './helpers/due-daily-run';
import { AlertBatchPayload } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { Job } from 'bullmq';
import { AuditService } from '../src/audit/audit.service';
import {
  ActionsGenerator,
  emptyActionRun,
} from '../src/actions/actions.generator';
import {
  alertDeadlineJobId,
  dailyCompleteJobId,
  JOBS,
  QUEUES,
  utcDateKey,
} from '../src/jobs/jobs.types';
import { ErrorTracking } from '../src/observability/error-tracking.service';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';

describe('Alerts of a daily run one store holds up (e2e)', () => {
  jest.setTimeout(30_000);

  let harness: PipelineHarness;
  let capture: jest.SpyInstance;
  let generate: jest.SpyInstance;
  let finishStore: () => void;
  let finishHeldWork: () => void;
  let primaryId: string;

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

  const reachDeadline = async () => {
    const deadline = await deadlineJob();
    await deadline?.promote();
    await harness.waitFor(async () =>
      expect(await deadline?.getState()).toBe('completed'),
    );
  };

  const holdOpen = (work: jest.SpyInstance, result?: unknown) => {
    const held = new Promise((resolve) => {
      finishHeldWork = () => resolve(result);
    });
    work.mockReturnValue(held);
  };

  const runIsComplete = () =>
    harness.waitFor(async () => {
      expect(await (await completionJob())?.getState()).toBe('completed');
      const flush = (await harness.allJobs(QUEUES.ALERTS)).find(
        ({ name }) => name === JOBS.FLUSH_ALERTS,
      );
      expect(await flush?.getState()).toBe('completed');
    });

  const eventsPerReport = () =>
    harness.webhookDelivery.send.mock.calls.map(
      ([, , payload]) => (payload as AlertBatchPayload).totals.events,
    );

  beforeAll(async () => {
    harness = await createPipelineHarness();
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
    harness.storeJobs.handle.mockImplementation((job: Job) =>
      job.queueName === QUEUES.GPLAY ? held : Promise.resolve(),
    );
    const primary = await harness.seedApp(Store.APP_STORE, 'deadline-app');
    primaryId = primary.id;
    const slow = await harness.seedApp(Store.GOOGLE_PLAY, 'slow-app');
    await harness.seedKeyword(primary.id, Store.APP_STORE, 'notes');
    await harness.seedKeyword(slow.id, Store.GOOGLE_PLAY, 'notes');
    await harness.seedWebhook();
  });

  afterEach(async () => {
    finishStore();
    finishHeldWork();
    await harness.settle();
    jest.restoreAllMocks();
  });

  afterAll(() => harness.close());

  it('sends what was recorded at the deadline and the rest once the run is done', async () => {
    await startDailyRun();
    await harness.seedAlert(primaryId, 'before-deadline', 'rank.dropped');
    await harness.resumeQueues();

    await reachDeadline();

    await harness.waitFor(() =>
      expect(harness.webhookDelivery.send).toHaveBeenCalledTimes(1),
    );
    expect(generate).not.toHaveBeenCalled();
    expect(capture).toHaveBeenCalledTimes(1);
    expect((capture.mock.calls[0] as [Error])[0].message).toContain(
      'GOOGLE_PLAY',
    );

    await harness.seedAlert(primaryId, 'after-deadline', 'rank.dropped');
    finishStore();
    await runIsComplete();

    await harness.waitFor(() =>
      expect(harness.webhookDelivery.send).toHaveBeenCalledTimes(2),
    );
    expect(eventsPerReport()).toEqual([1, 1]);
    expect(generate).toHaveBeenCalled();
    expect(await harness.prisma.alertEvent.count()).toBe(2);
    expect(
      await harness.prisma.alertEvent.count({ where: { flushedAt: null } }),
    ).toBe(0);
  });

  it('sends the alerts on time while the pipeline queue is busy with another job', async () => {
    const snapshotAll = jest.spyOn(
      harness.app.get(AuditService),
      'snapshotAll',
    );
    holdOpen(snapshotAll);
    await startDailyRun();
    await harness.seedAlert(primaryId, 'before-deadline', 'rank.dropped');
    const snapshot = await harness
      .queue(QUEUES.PIPELINE)
      .add(JOBS.AUDIT_SNAPSHOT, {});
    await harness.resumeQueues();
    await harness.waitFor(() => expect(snapshotAll).toHaveBeenCalled());

    await reachDeadline();

    await harness.waitFor(() =>
      expect(harness.webhookDelivery.send).toHaveBeenCalledTimes(1),
    );
    expect(await snapshot.getState()).toBe('active');
  });

  it('sends the alerts on time while the actions are still generated', async () => {
    holdOpen(generate, emptyActionRun());
    finishStore();
    await startDailyRun();
    await harness.seedAlert(primaryId, 'before-deadline', 'rank.dropped');
    await harness.resumeQueues();
    await harness.waitFor(() => expect(generate).toHaveBeenCalled());

    await reachDeadline();

    await harness.waitFor(() =>
      expect(harness.webhookDelivery.send).toHaveBeenCalledTimes(1),
    );
    expect(await (await completionJob())?.getState()).toBe('active');

    await harness.seedAlert(primaryId, 'during-the-actions', 'rank.dropped');
    finishHeldWork();
    await runIsComplete();

    await harness.waitFor(() =>
      expect(harness.webhookDelivery.send).toHaveBeenCalledTimes(2),
    );
    expect(eventsPerReport()).toEqual([1, 1]);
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

  it('keeps one deadline when the fan out runs again', async () => {
    await startDailyRun();
    const first = await deadlineJob();
    await startDailyRun();

    const deadlines = (await harness.allJobs(QUEUES.ALERTS)).filter(
      (job) => job.name === JOBS.ALERT_DEADLINE,
    );
    expect(deadlines).toHaveLength(1);
    expect(deadlines[0].timestamp).toBe(first?.timestamp);
  });
});
