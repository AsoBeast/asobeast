import { Queue } from 'bullmq';
import { ensureCronScheduler } from './cron-scheduler';

describe('ensureCronScheduler', () => {
  const held = {
    name: 'daily-pipeline',
    pattern: '0 3 * * *',
    tz: 'UTC',
    next: 1765076400000,
  };

  const build = (stored: Partial<typeof held> | undefined, state?: string) => {
    const queue = {
      getJobScheduler: jest.fn().mockResolvedValue(stored),
      getJobState: jest.fn().mockResolvedValue(state),
      upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
    };
    return { queue, ensure: () => ensureDaily(queue) };
  };

  const ensureDaily = (queue: object) =>
    ensureCronScheduler(
      queue as unknown as Queue,
      'daily',
      '0 3 * * *',
      'daily-pipeline',
    );

  it('writes a scheduler redis does not hold', async () => {
    const { queue, ensure } = build(undefined);

    await ensure();

    expect(queue.getJobState).not.toHaveBeenCalled();
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'daily',
      { pattern: '0 3 * * *', tz: 'UTC' },
      { name: 'daily-pipeline' },
    );
  });

  it.each(['delayed', 'waiting', 'prioritized'])(
    'leaves an unchanged scheduler whose next iteration is %s alone',
    async (state) => {
      const { queue, ensure } = build(held, state);

      await ensure();

      expect(queue.getJobState).toHaveBeenCalledWith(
        'repeat:daily:1765076400000',
      );
      expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
    },
  );

  it.each(['unknown', 'completed', 'active'])(
    'writes the scheduler again when its next iteration is %s',
    async (state) => {
      const { queue, ensure } = build(held, state);

      await ensure();

      expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['has no next iteration', { ...held, next: undefined }],
    ['has another pattern', { ...held, pattern: '0 4 * * *' }],
    ['has another name', { ...held, name: 'other' }],
    ['has no time zone', { ...held, tz: undefined }],
  ])('writes the scheduler again when the stored one %s', async (_, stored) => {
    const { queue, ensure } = build(stored);

    await ensure();

    expect(queue.getJobState).not.toHaveBeenCalled();
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
  });
});
