import type { FlowJob, FlowProducer, Queue } from 'bullmq';
import { DAILY_FLOW_BATCH, DailyFlow } from './daily-flow';
import { JOBS, QUEUES } from './jobs.types';

const payload = {
  date: '2026-07-27',
  apps: 0,
  keywords: 0,
  categories: 0,
  reviews: 0,
};

const childrenOf = (count: number): FlowJob[] =>
  Array.from({ length: count }, (_, index) => ({
    name: JOBS.CHECK_KEYWORD,
    queueName: QUEUES.APP_STORE,
    opts: { jobId: `daily~check~kw${index}~2026-07-27` },
  }));

const build = (failed: string[] = []) => {
  const add = jest
    .fn<Promise<unknown>, [FlowJob]>()
    .mockResolvedValue(undefined);
  const remove = jest.fn().mockResolvedValue(1);
  const detach = jest.fn().mockResolvedValue(true);
  const storeQueue = (ids: string[]) => ({
    getRanges: jest.fn().mockResolvedValue(ids),
    getJob: jest.fn((jobId: string) =>
      Promise.resolve({
        parentKey: 'bull:pipeline:daily-complete~2026-07-27',
        removeChildDependency: () => detach(jobId) as unknown,
      }),
    ),
  });
  const appStoreQueue = storeQueue(failed);
  const gplayQueue = storeQueue([]);
  const flow = new DailyFlow(
    { add } as unknown as FlowProducer,
    { remove } as unknown as Queue,
    appStoreQueue as unknown as Queue,
    gplayQueue as unknown as Queue,
  );
  const batches = () => add.mock.calls.map(([job]) => job.children ?? []);
  return { flow, add, remove, detach, batches, appStoreQueue, gplayQueue };
};

describe('DailyFlow', () => {
  beforeEach(() =>
    jest.useFakeTimers().setSystemTime(new Date('2026-07-27T03:00:00.000Z')),
  );

  afterEach(() => jest.useRealTimers());

  it('never sends more than one batch of jobs in a call', async () => {
    const { flow, add, batches } = build();

    await flow.add(payload, childrenOf(1_200));

    expect(batches().map((batch) => batch.length)).toEqual([500, 500, 201]);
    expect(DAILY_FLOW_BATCH).toBe(500);
    expect(add.mock.calls.map(([job]) => job.opts?.jobId)).toEqual([
      'daily-complete~2026-07-27',
      'daily-complete~2026-07-27',
      'daily-complete~2026-07-27',
    ]);
  });

  it('holds the day until the last batch is in', async () => {
    const { flow, add, remove, batches } = build();

    await flow.add(payload, childrenOf(600));

    expect(batches()[0][0]).toEqual({
      name: JOBS.DAILY_HOLD,
      queueName: QUEUES.PIPELINE,
      opts: {
        jobId: 'daily-hold~2026-07-27',
        delay: 22 * 60 * 60_000,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: true,
        removeDependencyOnFailure: true,
      },
    });
    expect(remove).toHaveBeenCalledWith('daily-hold~2026-07-27');
    expect(remove.mock.invocationCallOrder[0]).toBeGreaterThan(
      add.mock.invocationCallOrder[1],
    );
  });

  it('keeps the hold when a batch fails', async () => {
    const { flow, add, remove } = build();
    const failure = new Error('redis unavailable');
    add.mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure);

    await expect(flow.add(payload, childrenOf(600))).rejects.toBe(failure);

    expect(add).toHaveBeenCalledTimes(2);
    expect(remove).not.toHaveBeenCalled();
  });

  it('detaches the jobs that failed for good before it releases the hold', async () => {
    const { flow, add, remove, detach } = build([
      'daily~check~kw1~2026-07-27',
      'daily~check~kw1~2026-07-26',
      'check~kw1~2026-07-27',
    ]);

    await flow.add(payload, childrenOf(3));

    expect(detach.mock.calls).toEqual([['daily~check~kw1~2026-07-27']]);
    const [detached] = detach.mock.invocationCallOrder;
    expect(detached).toBeGreaterThan(add.mock.invocationCallOrder[0]);
    expect(detached).toBeLessThan(remove.mock.invocationCallOrder[0]);
  });

  it('reads every failed job of both stores', async () => {
    const { flow, appStoreQueue, gplayQueue } = build();

    await flow.add(payload, childrenOf(1));

    expect(appStoreQueue.getRanges).toHaveBeenCalledWith(['failed'], 0, -1);
    expect(gplayQueue.getRanges).toHaveBeenCalledWith(['failed'], 0, -1);
  });
});
