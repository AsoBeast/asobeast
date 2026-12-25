import { getFlowProducerToken } from '@nestjs/bullmq';
import { FlowJob, FlowProducer, Job, JobState, Queue } from 'bullmq';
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
  const finished = async () => {
    const counts = await Promise.all(
      [QUEUES.APP_STORE, QUEUES.GPLAY].map((name) =>
        harness.queue(name).getJobCountByTypes('completed', 'failed'),
      ),
    );
    return counts[0] + counts[1];
  };
  const finishedIs = (count: number) =>
    harness.waitFor(async () => expect(await finished()).toBe(count));
  const flowProducer = () =>
    harness.app.get<FlowProducer>(
      getFlowProducerToken(FLOW_PRODUCERS.DAILY_PIPELINE),
      { strict: false },
    );

  const stopHalfway = async (
    children = childrenOf(600),
    finishedBefore = jobsOfTheFirstBatch,
  ) => {
    const producer = flowProducer();
    const add = producer.add.bind(producer);
    jest
      .spyOn(producer, 'add')
      .mockImplementationOnce((job, options) => add(job, options))
      .mockImplementationOnce(async () => {
        await harness.resumeQueues();
        await finishedIs(finishedBefore);
        throw new Error('redis unavailable');
      });
    await expect(flow().add(payload, children)).rejects.toThrow(
      'redis unavailable',
    );
    jest.restoreAllMocks();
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

  it('completes a day whose job fails for good while it is queued again', async () => {
    let giveUp = () => {};
    const running = new Promise<void>((_, reject) => {
      giveUp = () => reject(new Error('gone'));
    });
    harness.storeJobs.handle.mockImplementation((job: Job) =>
      (job.data as { index: number }).index === 0 ? running : Promise.resolve(),
    );
    await stopHalfway(childrenOf(600), jobsOfTheFirstBatch - 1);
    const producer = flowProducer();
    const add = producer.add.bind(producer);
    jest.spyOn(producer, 'add').mockImplementationOnce(async (job, options) => {
      giveUp();
      await finishedIs(jobsOfTheFirstBatch);
      return add(job, options);
    });

    await flow().add(payload, childrenOf(600));

    await rootIs('completed');
  });

  const firstJobFailsForGood = () =>
    harness.storeJobs.handle.mockImplementation((job: Job) =>
      (job.data as { index: number }).index === 0
        ? Promise.reject(new Error('gone'))
        : Promise.resolve(),
    );

  it('completes a day whose failed job is no longer planned after a second stop', async () => {
    firstJobFailsForGood();
    await stopHalfway();
    await stopHalfway();

    await flow().add(payload, childrenOf(600).slice(1));

    await rootIs('completed');
  });

  it('completes a day whose failed job was detached before the last stop', async () => {
    firstJobFailsForGood();
    await stopHalfway();
    jest
      .spyOn(Queue.prototype, 'remove')
      .mockRejectedValueOnce(new Error('redis unavailable'));
    await expect(flow().add(payload, childrenOf(600))).rejects.toThrow(
      'redis unavailable',
    );

    await flow().add(payload, childrenOf(600).slice(1));

    await rootIs('completed');
  });

  it('runs a job whose namesake in the other store failed for good', async () => {
    const [failing, ...others] = childrenOf(600);
    const namesake = { ...failing, data: { index: 600 } };
    const children = [
      { ...failing, queueName: QUEUES.GPLAY },
      ...others,
      namesake,
    ];
    harness.storeJobs.handle.mockImplementation((job: Job) =>
      job.queueName === QUEUES.GPLAY
        ? Promise.reject(new Error('gone'))
        : Promise.resolve(),
    );
    await stopHalfway(children);

    await flow().add(payload, children);

    await rootIs('completed');
    expect(
      harness.storeJobs.handle.mock.calls.map(
        ([job]) => (job.data as { index: number }).index,
      ),
    ).toContain(600);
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
