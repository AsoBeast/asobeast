import { JOB_PRIORITY } from './job-options';
import {
  LeaveSlot,
  MIN_RETURN_MS,
  RequestedWorkShare,
} from './requested-work-share';

describe('RequestedWorkShare', () => {
  const requested = { priority: 0 };

  const build = (
    scheduledWaiting: number,
    { requestedWaiting = 0, delayed = 0 } = {},
  ) => {
    const queue = {
      getCountsPerPriority: jest.fn(() =>
        Promise.resolve<Record<string, number>>({
          0: requestedWaiting,
          [JOB_PRIORITY.scheduled]: scheduledWaiting,
        }),
      ),
      getDelayedCount: jest.fn(() => Promise.resolve(delayed)),
    };
    return { share: new RequestedWorkShare(queue), queue };
  };

  const enterTimes = async (
    share: RequestedWorkShare,
    times: number,
    concurrency: number,
  ) => {
    const entered: (LeaveSlot | null)[] = [];
    for (let index = 0; index < times; index += 1) {
      entered.push(await share.enter(requested, concurrency));
    }
    return entered;
  };

  it.each([
    [8, 4],
    [9, 4],
    [2, 1],
    [1, 1],
  ])(
    'gives requested work of %i slots at most %i while the daily run waits',
    async (concurrency, expected) => {
      const { share } = build(3);

      const entered = await enterTimes(share, concurrency, concurrency);

      expect(entered.filter((leave) => leave !== null)).toHaveLength(expected);
    },
  );

  it('sets no limit while no daily job waits', async () => {
    const { share } = build(0);

    const entered = await enterTimes(share, 8, 8);

    expect(entered).not.toContain(null);
  });

  it('never holds back work that carries a priority', async () => {
    const { share, queue } = build(3);
    await enterTimes(share, 4, 8);

    for (const priority of Object.values(JOB_PRIORITY)) {
      await expect(share.enter({ priority }, 8)).resolves.not.toBeNull();
    }
    expect(queue.getCountsPerPriority).not.toHaveBeenCalled();
  });

  it('opens a slot again once a requested job leaves', async () => {
    const { share } = build(3);
    const [first, second] = await enterTimes(share, 2, 2);
    expect(second).toBeNull();

    first?.();

    await expect(share.enter(requested, 2)).resolves.not.toBeNull();
  });

  it('keeps the share of jobs that enter at the same moment', async () => {
    const { share } = build(3);

    const entered = await Promise.all(
      Array.from({ length: 8 }, () => share.enter(requested, 8)),
    );

    expect(entered.filter((leave) => leave !== null)).toHaveLength(4);
  });

  it('keeps no slot for a job whose backlog read failed', async () => {
    const { share, queue } = build(3);
    const [first] = await enterTimes(share, 1, 2);
    queue.getCountsPerPriority.mockRejectedValueOnce(new Error('redis down'));

    await expect(share.enter(requested, 2)).rejects.toThrow('redis down');
    first?.();

    await expect(share.enter(requested, 2)).resolves.not.toBeNull();
  });

  it('sends a job back for a few seconds while little work waits', async () => {
    const { share } = build(3, { requestedWaiting: 20, delayed: 40 });

    await expect(share.returnInMs()).resolves.toBe(MIN_RETURN_MS);
  });

  it('waits longer the more jobs take turns, so sending them back stays cheap', async () => {
    const { share } = build(3, { requestedWaiting: 8_000, delayed: 12_000 });

    await expect(share.returnInMs()).resolves.toBe(100_000);
  });
});
