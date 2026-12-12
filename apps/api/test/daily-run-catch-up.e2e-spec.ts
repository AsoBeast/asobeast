import './helpers/due-daily-run';
import { Store } from '@prisma/client';
import { Queue } from 'bullmq';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import {
  dailyCompleteJobId,
  JOBS,
  QUEUES,
  utcDateKey,
} from '../src/jobs/jobs.types';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';

const HOUR_MS = 60 * 60_000;

describe('Daily run catch up (e2e)', () => {
  let harness: PipelineHarness;
  let pipelineQueue: Queue;
  let appId: string;
  let keywordId: string;

  const catchUpJob = (date: string) =>
    pipelineQueue.getJob(`daily-run~${date}`);

  const checkOn = (date: Date) =>
    harness.prisma.keywordRanking.create({
      data: {
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId,
        date,
        position: 4,
      },
    });

  const dayBefore = (date: string) => new Date(Date.parse(date) - 24 * HOUR_MS);

  const runOf = (date: string) =>
    harness.prisma.dailyRun.findUnique({ where: { date: new Date(date) } });

  beforeAll(async () => {
    harness = await createPipelineHarness();
    pipelineQueue = harness.queue(QUEUES.PIPELINE);
  });

  beforeEach(async () => {
    await harness.reset();
    const app = await harness.seedApp(Store.APP_STORE, 'catch-up-app');
    appId = app.id;
    keywordId = (await harness.seedKeyword(app.id, Store.APP_STORE, 'notes'))
      .id;
  });

  afterAll(async () => {
    await harness.close();
  });

  it('enqueues a passed trigger that has no run', async () => {
    const today = utcDateKey();

    await harness.pipelineWorker.registerSchedules();

    const job = await catchUpJob(today);
    expect(job?.name).toBe(JOBS.DAILY);
  });

  it('runs the caught up day once', async () => {
    const today = utcDateKey();
    await harness.pipelineWorker.registerSchedules();
    const job = await catchUpJob(today);
    if (!job) throw new Error('no catch up job was enqueued');

    await harness.pipelineWorker.process(job);
    await job.remove();
    await harness.pipelineWorker.registerSchedules();

    const run = await runOf(today);
    expect(run?.claimedBy).toBe(`daily-run~${today}`);
    expect(run?.fannedOutAt).not.toBeNull();
    expect(await catchUpJob(today)).toBeUndefined();
    const checks = (await harness.allJobs(QUEUES.APP_STORE)).filter(
      ({ id }) => id === `daily~check~${keywordId}~${today}`,
    );
    expect(checks).toHaveLength(1);
  });

  it('adopts the run the previous version fanned out on the upgrade day', async () => {
    const today = utcDateKey();
    const flow = await pipelineQueue.add(
      JOBS.DAILY_COMPLETE,
      { date: today },
      { jobId: dailyCompleteJobId(today) },
    );

    await harness.pipelineWorker.registerSchedules();

    expect(await catchUpJob(today)).toBeUndefined();
    const run = await runOf(today);
    expect(run?.claimedBy).toBe(flow.id);
    expect(run?.fannedOutAt).not.toBeNull();
  });

  it('adopts the run the previous version finished before Redis came back empty', async () => {
    const today = utcDateKey();
    await checkOn(dayBefore(today));
    await checkOn(new Date(today));

    await harness.pipelineWorker.registerSchedules();

    expect(await catchUpJob(today)).toBeUndefined();
    const run = await runOf(today);
    expect(run?.startedAt.toISOString()).toBe(`${today}T00:00:00.000Z`);
    expect(run?.fannedOutAt).not.toBeNull();
  });

  it('catches up a missed day once a run was recorded, whatever today checked', async () => {
    const today = utcDateKey();
    const yesterday = dayBefore(today);
    await harness.prisma.dailyRun.create({
      data: {
        date: yesterday,
        claimedBy: 'repeat:daily:1',
        startedAt: yesterday,
        fannedOutAt: yesterday,
        completedAt: yesterday,
      },
    });
    await checkOn(yesterday);
    await checkOn(new Date(today));

    await harness.pipelineWorker.registerSchedules();

    expect((await catchUpJob(today))?.name).toBe(JOBS.DAILY);
  });

  it('runs the first day of a new instance whatever today checked', async () => {
    const today = utcDateKey();
    await checkOn(new Date(today));

    await harness.pipelineWorker.registerSchedules();

    expect((await catchUpJob(today))?.name).toBe(JOBS.DAILY);
  });

  it('leaves a day that fanned out alone', async () => {
    const today = utcDateKey();
    await harness.prisma.dailyRun.create({
      data: {
        date: new Date(today),
        claimedBy: 'repeat:daily:1',
        startedAt: new Date(),
        fannedOutAt: new Date(),
      },
    });

    await harness.pipelineWorker.registerSchedules();

    expect(await catchUpJob(today)).toBeUndefined();
  });

  it('leaves a finished day alone when its fan out was never recorded', async () => {
    const today = utcDateKey();
    await harness.prisma.dailyRun.create({
      data: {
        date: new Date(today),
        claimedBy: 'repeat:daily:1',
        startedAt: new Date(Date.now() - 2 * HOUR_MS),
        completedAt: new Date(),
      },
    });

    await harness.pipelineWorker.registerSchedules();

    expect(await catchUpJob(today)).toBeUndefined();
  });

  it('reopens a claim abandoned before it fanned out', async () => {
    const today = utcDateKey();
    await harness.prisma.dailyRun.create({
      data: {
        date: new Date(today),
        claimedBy: 'repeat:daily:1',
        startedAt: new Date(Date.now() - 2 * HOUR_MS),
      },
    });

    await harness.pipelineWorker.registerSchedules();
    const job = await catchUpJob(today);
    if (!job) throw new Error('no catch up job was enqueued');
    await harness.pipelineWorker.process(job);

    expect((await runOf(today))?.claimedBy).toBe(`daily-run~${today}`);
  });
});
