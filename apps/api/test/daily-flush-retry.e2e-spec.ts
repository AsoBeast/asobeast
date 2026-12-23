import './helpers/due-daily-run';
import { getFlowProducerToken } from '@nestjs/bullmq';
import { AlertBatchPayload } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { FlowJob, FlowProducer, Job } from 'bullmq';
import { ActionsGenerator } from '../src/actions/actions.generator';
import { AlertFlushService } from '../src/alerts/alert-flush.service';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { DailyRunLedger } from '../src/jobs/daily-run-ledger';
import {
  dailyCompleteJobId,
  FLOW_PRODUCERS,
  JOBS,
  QUEUES,
  utcDateKey,
} from '../src/jobs/jobs.types';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';

const FAILING_WORKSPACE_ID = 'ws_failing_flush';

describe('A daily flush that fails for one workspace (e2e)', () => {
  jest.setTimeout(30_000);

  let harness: PipelineHarness;
  let generate: jest.SpyInstance;
  let refuseDeliveries: boolean;

  const flushJob = async () => {
    const [job] = (await harness.allJobs(QUEUES.ALERTS)).filter(
      ({ name }) => name === JOBS.FLUSH_ALERTS,
    );
    return job;
  };

  const flushAttempted = (attempts: number, state: string) =>
    harness.waitFor(async () => {
      const job = await flushJob();
      expect(job?.attemptsMade).toBe(attempts);
      expect(await job?.getState()).toBe(state);
    });

  const reportedApps = () =>
    harness.webhookDelivery.send.mock.calls.flatMap(([, , payload]) =>
      (payload as AlertBatchPayload).apps.map(({ app }) => app.name),
    );

  const recordDrop = async (
    workspaceId: string,
    name: string,
    dedupeKey: string,
  ) => {
    const app = await harness.prisma.app.findFirstOrThrow({
      where: { storeAppId: name },
      select: { id: true },
    });
    await harness.prisma.alertEvent.create({
      data: {
        workspaceId,
        appId: app.id,
        event: 'rank.dropped',
        dedupeKey: `${name}-${dedupeKey}`,
        payload: {
          event: 'rank.dropped',
          occurredAt: '2026-12-20T03:30:00.000Z',
          app: { id: app.id, name },
          keyword: { id: 'keyword', text: 'planner' },
          from: 3,
          to: 12,
          threshold: 5,
        },
      },
    });
  };

  const seedWorkspace = async (workspaceId: string, name: string) => {
    await harness.prisma.app.create({
      data: {
        workspaceId,
        store: Store.APP_STORE,
        storeAppId: name,
        country: 'us',
        name,
      },
    });
    await harness.prisma.webhook.create({
      data: {
        workspaceId,
        url: 'https://hooks.example.com/daily',
        events: ['rank.dropped'],
      },
    });
    await recordDrop(workspaceId, name, 'drop');
  };

  beforeAll(async () => {
    harness = await createPipelineHarness();
    await harness.prisma.workspace.create({
      data: { id: FAILING_WORKSPACE_ID, name: 'Failing' },
    });
  });

  beforeEach(async () => {
    await harness.reset();
    generate = jest.spyOn(
      harness.app.get(ActionsGenerator, { strict: false }),
      'generateForWorkspace',
    );
    const producer = harness.app.get<FlowProducer>(
      getFlowProducerToken(FLOW_PRODUCERS.ALERT_DELIVERY),
      { strict: false },
    );
    const addBulk = producer.addBulk.bind(producer);
    refuseDeliveries = true;
    jest.spyOn(producer, 'addBulk').mockImplementation((flows: FlowJob[]) => {
      const [{ data }] = flows as { data: { workspaceId: string } }[];
      return refuseDeliveries && data.workspaceId === FAILING_WORKSPACE_ID
        ? Promise.reject(new Error('injected queue failure'))
        : addBulk(flows);
    });
    await seedWorkspace(FAILING_WORKSPACE_ID, 'failing-app');
    await seedWorkspace(DEFAULT_WORKSPACE_ID, 'healthy-app');
    await harness.pipelineWorker.process({
      id: 'repeat:daily:1',
      name: JOBS.DAILY,
      data: {},
    } as Job);
    await harness.resumeQueues();
    await flushAttempted(1, 'delayed');
  });

  afterEach(async () => {
    await harness.settle();
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await harness.prisma.workspace.delete({
      where: { id: FAILING_WORKSPACE_ID },
    });
    await harness.close();
  });

  it('finishes the day and reports for the other workspaces', async () => {
    await harness.waitFor(() =>
      expect(reportedApps()).toEqual(['healthy-app']),
    );

    const date = utcDateKey();
    expect(await harness.app.get(DailyRunLedger).isCompleted(date)).toBe(true);
    const completion = await harness
      .queue(QUEUES.PIPELINE)
      .getJob(dailyCompleteJobId(date));
    expect(await completion?.getState()).toBe('completed');
    expect(completion?.attemptsMade).toBe(1);
  });

  it('retries the failed workspace without generating actions again', async () => {
    refuseDeliveries = false;
    await (await flushJob())?.promote();
    await flushAttempted(2, 'completed');

    await harness.waitFor(() =>
      expect([...reportedApps()].sort()).toEqual([
        'failing-app',
        'healthy-app',
      ]),
    );
    expect(generate).toHaveBeenCalledTimes(2);
    expect(
      await harness.prisma.alertEvent.count({ where: { flushedAt: null } }),
    ).toBe(0);
  });

  it('sends a served workspace nothing more when another one is retried', async () => {
    await harness.waitFor(() =>
      expect(reportedApps()).toEqual(['healthy-app']),
    );
    await recordDrop(DEFAULT_WORKSPACE_ID, 'healthy-app', 'later');
    await recordDrop(FAILING_WORKSPACE_ID, 'failing-app', 'later');

    refuseDeliveries = false;
    await (await flushJob())?.promote();
    await flushAttempted(2, 'completed');

    await harness.waitFor(() =>
      expect(reportedApps()).toEqual(['healthy-app', 'failing-app']),
    );
    expect(
      await harness.prisma.alertEvent.count({ where: { flushedAt: null } }),
    ).toBe(2);
  });

  it('keeps the alerts for the next flush once the retries are spent', async () => {
    for (let attempt = 2; attempt <= 9; attempt += 1) {
      await (await flushJob())?.promote();
      await flushAttempted(attempt, attempt < 9 ? 'delayed' : 'failed');
    }
    expect(reportedApps()).toEqual(['healthy-app']);

    refuseDeliveries = false;
    await harness.app.get(AlertFlushService).flushEveryWorkspace(new Date());

    await harness.waitFor(() =>
      expect(reportedApps()).toEqual(['healthy-app', 'failing-app']),
    );
    expect(generate).toHaveBeenCalledTimes(2);
  });
});
