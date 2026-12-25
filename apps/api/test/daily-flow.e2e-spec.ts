import { getFlowProducerToken } from '@nestjs/bullmq';
import { FlowJob, FlowProducer, Job, JobState } from 'bullmq';
import { DailyFlow } from '../src/jobs/daily-flow';
import {
  dailyCompleteJobId,
  dailyHoldJobId,
  FLOW_PRODUCERS,
  JOBS,
  QUEUES,
  utcDateKey,
} from '../src/jobs/jobs.types';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';

describe('Daily flow in batches (e2e)', () => {
  let harness: PipelineHarness;
  const date = utcDateKey();
  const payload = { date, apps: 0, keywords: 0, categories: 0, reviews: 0 };
  const jobsOfTheFirstBatch = 499;

  const childrenOf = (count: number): FlowJob[] =>
    Array.from({ length: count }, (_, index) => ({
      name: JOBS.CHECK_KEYWORD,
      queueName: QUEUES.APP_STORE,
      data: { index },
      opts: {
        jobId: `daily~check~kw${index}~${date}`,
        attempts: 1,
        removeDependencyOnFailure: true,
      },
    }));

  const flow = () => harness.app.get(DailyFlow);
  const root = () =>
    harness.queue(QUEUES.PIPELINE).getJob(dailyCompleteJobId(date));
  const hold = () =>
    harness.queue(QUEUES.PIPELINE).getJob(dailyHoldJobId(date));
  const rootIs = (state: JobState) =>
    harness.waitFor(async () =>
      expect(await (await root())?.getState()).toBe(state),
    );
  const firstBatchIsDone = () =>
    harness.waitFor(async () =>
      expect(
        await harness
          .queue(QUEUES.APP_STORE)
          .getJobCountByTypes('completed', 'failed'),
      ).toBe(jobsOfTheFirstBatch),
    );

  const stopHalfway = async () => {
    const producer = harness.app.get<FlowProducer>(
      getFlowProducerToken(FLOW_PRODUCERS.DAILY_PIPELINE),
      { strict: false },
    );
    const add = producer.add.bind(producer);
    jest
      .spyOn(producer, 'add')
      .mockImplementationOnce((job, options) => add(job, options))
      .mockImplementationOnce(async () => {
        await harness.resumeQueues();
        await firstBatchIsDone();
        throw new Error('redis unavailable');
      });
    await expect(flow().add(payload, childrenOf(600))).rejects.toThrow(
      'redis unavailable',
    );
  };

  beforeAll(async () => {
    harness = await createPipelineHarness();
  });
  beforeEach(() => harness.reset());
  afterEach(async () => {
    jest.restoreAllMocks();
    await harness.settle();
  });
  afterAll(() => harness.close());

  it('attaches every batch to one day', async () => {
    await flow().add(payload, childrenOf(1_200));

    await expect((await root())?.getDependenciesCount()).resolves.toMatchObject(
      { unprocessed: 1_200 },
    );
    expect(await hold()).toBeUndefined();
  });

  it('stays open when the first batch finished before the second one', async () => {
    await stopHalfway();
    await expect((await root())?.getState()).resolves.toBe('waiting-children');

    await flow().add(payload, childrenOf(600));

    await rootIs('completed');
    expect(harness.storeJobs.handle).toHaveBeenCalledTimes(600);
  });

  it('completes a day queued again after several jobs failed for good', async () => {
    harness.storeJobs.handle.mockImplementation((job: Job) =>
      (job.data as { index: number }).index < 8
        ? Promise.reject(new Error('gone'))
        : Promise.resolve(),
    );
    await stopHalfway();

    await flow().add(payload, childrenOf(600));

    await rootIs('completed');
    expect(harness.storeJobs.handle).toHaveBeenCalledTimes(600);
  });

  it('completes a day without jobs', async () => {
    await harness.resumeQueues();

    await flow().add(payload, []);

    await rootIs('completed');
  });

  it('completes the day when the hold expires', async () => {
    await stopHalfway();

    await (await hold())?.promote();

    await rootIs('completed');
    expect(harness.storeJobs.handle).toHaveBeenCalledTimes(jobsOfTheFirstBatch);
  });
});
