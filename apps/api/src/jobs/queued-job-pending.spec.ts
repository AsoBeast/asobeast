import { JobState, Queue } from 'bullmq';
import {
  QUEUED_JOB_LOOKUP_TIMEOUT_MS,
  queuedJobPending,
} from './queued-job-pending';

type Lookup = JobState | 'unknown' | null | 'redis-down' | 'redis-hung';

function queueAnswering(lookup: Lookup): Queue {
  return {
    getJob: jest.fn(() => {
      if (lookup === 'redis-hung') return new Promise<never>(() => undefined);
      if (lookup === 'redis-down') {
        return Promise.reject(new Error('connect ECONNREFUSED'));
      }
      return Promise.resolve(
        lookup === null
          ? undefined
          : { getState: () => Promise.resolve(lookup) },
      );
    }),
  } as unknown as Queue;
}

describe('queuedJobPending', () => {
  afterEach(() => jest.useRealTimers());

  it.each<Lookup>(['waiting', 'delayed', 'prioritized', 'active'])(
    'answers true for a %s job',
    async (state) => {
      await expect(
        queuedJobPending(queueAnswering(state), 'job'),
      ).resolves.toBe(true);
    },
  );

  it.each<Lookup>(['completed', 'failed', 'unknown'])(
    'answers false for a %s job',
    async (state) => {
      await expect(
        queuedJobPending(queueAnswering(state), 'job'),
      ).resolves.toBe(false);
    },
  );

  it('answers false when the queue holds no such job', async () => {
    await expect(queuedJobPending(queueAnswering(null), 'job')).resolves.toBe(
      false,
    );
  });

  it('answers false when redis refuses the lookup', async () => {
    await expect(
      queuedJobPending(queueAnswering('redis-down'), 'job'),
    ).resolves.toBe(false);
  });

  it('answers false once redis stays silent past the timer', async () => {
    jest.useFakeTimers();
    const pending = queuedJobPending(queueAnswering('redis-hung'), 'job');

    await jest.advanceTimersByTimeAsync(QUEUED_JOB_LOOKUP_TIMEOUT_MS);

    await expect(pending).resolves.toBe(false);
  });
});
