import { Logger } from '@nestjs/common';
import { DelayedError, Job, Queue, Worker } from 'bullmq';
import { ErrorTracking } from '../observability/error-tracking.service';
import { ProxyPoolUnavailableError } from '../store-providers/egress/proxy-pool.service';
import { PoolCapacity } from '../store-providers/egress/pool-capacity.service';
import { GplayWorker } from './gplay.worker';
import { JOB_PRIORITY } from './job-options';
import { StoreJobsHandler } from './store-jobs.handler';

describe('StoreQueueWorker', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  const build = (slots = 2) => {
    const handle = jest.fn<Promise<void>, [Job]>().mockResolvedValue(undefined);
    const queue = {
      getCountsPerPriority: () =>
        Promise.resolve({ 0: 0, [JOB_PRIORITY.scheduled]: 5 }),
      getDelayedCount: () => Promise.resolve(0),
    };
    const concurrencyFor = jest
      .fn<Promise<number | null>, []>()
      .mockResolvedValue(null);
    const worker = new GplayWorker(
      { handle } as unknown as StoreJobsHandler,
      { concurrencyFor } as unknown as PoolCapacity,
      {} as ErrorTracking,
      queue as unknown as Queue,
    );
    const bullWorker = { concurrency: slots } as Worker;
    Object.assign(worker, { _worker: bullWorker });
    return { worker, handle, concurrencyFor };
  };

  const requestedJob = () => {
    const moveToDelayed = jest.fn().mockResolvedValue(undefined);
    const job = {
      id: 'person',
      name: 'check-keyword',
      priority: 0,
      timestamp: Date.now(),
      moveToDelayed,
    } as unknown as Job;
    return { job, moveToDelayed };
  };

  it('gives the slot back after every requested job, a failed one included', async () => {
    const { worker, handle } = build();
    handle.mockRejectedValueOnce(new Error('the store refused'));

    await expect(worker.process(requestedJob().job)).rejects.toThrow(
      'the store refused',
    );
    await worker.process(requestedJob().job);
    await worker.process(requestedJob().job);

    expect(handle).toHaveBeenCalledTimes(3);
  });

  it('sends a requested job over the share back before it reaches the store', async () => {
    const { worker, handle } = build();
    let finish = () => {};
    handle.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = worker.process(requestedJob().job);
    const { job, moveToDelayed } = requestedJob();

    await expect(worker.process(job, 'token')).rejects.toThrow(DelayedError);
    finish();
    await first;

    expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'token');
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('shares the slots a shrunken pool leaves, not the ones it had', async () => {
    const { worker, handle, concurrencyFor } = build(8);
    let finish = () => {};
    handle.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = worker.process(requestedJob().job);
    concurrencyFor.mockResolvedValue(2);

    await expect(worker.process(requestedJob().job)).rejects.toThrow(
      DelayedError,
    );
    finish();
    await first;

    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('delays a job whose pool capacity could not be read, without an attempt', async () => {
    const { worker, handle, concurrencyFor } = build();
    concurrencyFor.mockRejectedValueOnce(
      new ProxyPoolUnavailableError('GOOGLE_PLAY', 0, 1_000),
    );
    const { job, moveToDelayed } = requestedJob();

    await expect(worker.process(job, 'token')).rejects.toThrow(DelayedError);

    expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'token');
    expect(handle).not.toHaveBeenCalled();
  });
});
