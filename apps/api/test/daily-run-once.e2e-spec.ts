import { Store } from '@prisma/client';
import { Job } from 'bullmq';
import { JOBS, QUEUES, utcDateKey } from '../src/jobs/jobs.types';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';

describe('Daily run once per utc day (e2e)', () => {
  let harness: PipelineHarness;
  let keywordId: string;
  const previousCron = process.env.CRON_DAILY;

  const dailyJob = (id: string): Job =>
    ({ id, name: JOBS.DAILY, data: {} }) as Job;

  const checkJob = (date: string) =>
    harness.queue(QUEUES.APP_STORE).getJob(`daily~check~${keywordId}~${date}`);

  const evictStoreJobs = async (): Promise<void> => {
    for (const name of [QUEUES.APP_STORE, QUEUES.GPLAY]) {
      await harness.queue(name).obliterate({ force: true });
    }
  };

  beforeAll(async () => {
    process.env.CRON_DAILY = '0 0 * * *';
    harness = await createPipelineHarness();
  });

  beforeEach(async () => {
    await harness.reset();
    const app = await harness.seedApp(Store.APP_STORE, 'once-app');
    keywordId = (await harness.seedKeyword(app.id, Store.APP_STORE, 'notes'))
      .id;
  });

  afterAll(async () => {
    await harness.close();
    process.env.CRON_DAILY = previousCron;
  });

  it('does nothing for a second daily job the same day', async () => {
    const today = utcDateKey();

    await harness.pipelineWorker.process(dailyJob('repeat:daily:1'));
    expect(await checkJob(today)).toBeDefined();
    await evictStoreJobs();
    await harness.pipelineWorker.process(dailyJob(`daily-run~${today}`));

    expect(await harness.allJobs(QUEUES.APP_STORE)).toEqual([]);
  });

  it('fans out again for a retry of the claiming job', async () => {
    const today = utcDateKey();

    await harness.pipelineWorker.process(dailyJob('repeat:daily:1'));
    await evictStoreJobs();
    await harness.pipelineWorker.process(dailyJob('repeat:daily:1'));

    expect(await checkJob(today)).toBeDefined();
  });

  it('records the run of the day', async () => {
    const today = utcDateKey();

    await harness.pipelineWorker.process(dailyJob('repeat:daily:1'));

    const run = await harness.prisma.dailyRun.findUniqueOrThrow({
      where: { date: new Date(today) },
    });
    expect(run.claimedBy).toBe('repeat:daily:1');
    expect(run.fannedOutAt).not.toBeNull();
    expect(run.completedAt).toBeNull();
  });
});
