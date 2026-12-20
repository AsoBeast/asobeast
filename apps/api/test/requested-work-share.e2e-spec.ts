import { Job, Queue, Worker } from 'bullmq';
import { GplayWorker } from '../src/jobs/gplay.worker';
import { SCHEDULED_JOB_OPTIONS } from '../src/jobs/job-options';
import { StoreJobsHandler } from '../src/jobs/store-jobs.handler';
import { ErrorTracking } from '../src/observability/error-tracking.service';
import { PoolCapacity } from '../src/store-providers/egress/pool-capacity.service';

const QUEUE = 'requested-work-share-e2e';
const CONCURRENCY = 4;

const connection = {
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
  db: Number(process.env.REDIS_DB),
};

const eventually = async (assertion: () => void, timeout = 15_000) => {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      assertion();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
};

describe('Store work a person started during the daily run (e2e)', () => {
  jest.setTimeout(40_000);

  const capture = jest.fn();
  const running = new Set<string>();
  const finished: string[] = [];
  let mostAtOnce = 0;
  let release = () => {};
  let released = Promise.resolve();

  const handle = async (job: Job) => {
    const name = job.id ?? '';
    if (!name.startsWith('person')) {
      finished.push(name);
      return;
    }
    running.add(name);
    mostAtOnce = Math.max(mostAtOnce, running.size);
    await released;
    running.delete(name);
    finished.push(name);
  };

  let queue: Queue;
  let worker: Worker;

  const queueForAPerson = (count: number) =>
    queue.addBulk(
      Array.from({ length: count }, (_, index) => ({
        name: 'check-keyword',
        data: {},
        opts: { jobId: `person-${index}`, attempts: 1 },
      })),
    );

  const queueDailyRun = (count: number) =>
    queue.addBulk(
      Array.from({ length: count }, (_, index) => ({
        name: 'check-keyword',
        data: {},
        opts: {
          ...SCHEDULED_JOB_OPTIONS,
          jobId: `daily-${index}`,
          attempts: 1,
        },
      })),
    );

  const finishedOf = (kind: string) =>
    finished.filter((name) => name.startsWith(kind));

  beforeAll(async () => {
    queue = new Queue(QUEUE, { connection });
    const storeWorker = new GplayWorker(
      { handle } as unknown as StoreJobsHandler,
      {
        concurrencyFor: () => Promise.resolve(CONCURRENCY),
      } as unknown as PoolCapacity,
      { capture } as unknown as ErrorTracking,
      queue,
    );
    worker = new Worker(
      QUEUE,
      (job: Job, token?: string) => storeWorker.process(job, token),
      { connection, concurrency: CONCURRENCY },
    );
    Object.assign(storeWorker, { _worker: worker });
    worker.on('failed', (job, error) => storeWorker.onFailed(job, error));
    await worker.waitUntilReady();
  });

  beforeEach(async () => {
    await queue.pause();
    await queue.obliterate({ force: true });
    await queue.pause();
    capture.mockReset();
    running.clear();
    finished.length = 0;
    mostAtOnce = 0;
    released = new Promise((resolve) => {
      release = resolve;
    });
  });

  afterAll(async () => {
    release();
    await worker.close(true);
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it('cannot hold the daily run while every one of its jobs waits for a store', async () => {
    await queueForAPerson(12);
    await queueDailyRun(6);

    await queue.resume();

    await eventually(() => expect(finishedOf('daily')).toHaveLength(6));
    expect(finishedOf('person')).toEqual([]);
    expect(mostAtOnce).toBe(CONCURRENCY / 2);

    release();
    await eventually(() => expect(finishedOf('person')).toHaveLength(12));
    expect(capture).not.toHaveBeenCalled();
  });

  it('uses every slot while no daily job waits', async () => {
    await queueForAPerson(12);

    await queue.resume();

    await eventually(() => expect(running.size).toBe(CONCURRENCY));
    release();
    await eventually(() => expect(finishedOf('person')).toHaveLength(12));
  });
});
