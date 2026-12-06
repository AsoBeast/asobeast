import { getEventListeners } from 'events';
import { QueueBase } from 'bullmq';
import {
  REGISTRATION_RETRY_MS,
  registerInBackground,
  SCHEDULE_RECHECK_MS,
} from './schedule-registration';

const exhausted = () =>
  Object.assign(new Error('Reached the max retries per request limit'), {
    name: 'MaxRetriesPerRequestError',
  });

describe('registerInBackground', () => {
  const queue = { closing: undefined } as unknown as QueueBase;
  const report = jest.fn<void, [Error]>();

  beforeEach(() => {
    jest.useFakeTimers();
    report.mockReset();
    (queue as { closing: Promise<void> | undefined }).closing = undefined;
  });

  afterEach(() => jest.useRealTimers());

  it('registers again once redis had been down too long for the first attempt', async () => {
    const register = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(exhausted())
      .mockResolvedValue(undefined);

    registerInBackground(queue, register, report);
    await jest.advanceTimersByTimeAsync(REGISTRATION_RETRY_MS);

    expect(register).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('keeps reporting and retrying a fault that is not an outage', async () => {
    const fault = new Error('ERR Error running script');
    const register = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(fault)
      .mockRejectedValueOnce(fault)
      .mockResolvedValue(undefined);

    registerInBackground(queue, register, report);
    await jest.advanceTimersByTimeAsync(REGISTRATION_RETRY_MS * 3);

    expect(register).toHaveBeenCalledTimes(3);
    expect(report.mock.calls).toEqual([[fault], [fault]]);
  });

  it('stops retrying once the queue is closing', async () => {
    const register = jest.fn<Promise<void>, []>().mockImplementation(() => {
      (queue as { closing: Promise<void> | undefined }).closing =
        Promise.resolve();
      return Promise.reject(new Error('Connection is closed.'));
    });

    registerInBackground(queue, register, report);
    await jest.advanceTimersByTimeAsync(REGISTRATION_RETRY_MS * 3);

    expect(register).toHaveBeenCalledTimes(1);
  });

  it('reports a rejection that carries no error instead of losing it', async () => {
    const register = jest.fn<Promise<void>, []>().mockRejectedValue(undefined);

    registerInBackground(queue, register, report);
    await jest.advanceTimersByTimeAsync(0);

    expect(report).toHaveBeenCalledWith(new Error('undefined'));
  });

  describe('recheck', () => {
    const recheckWith = (run: () => Promise<void>) => {
      const stop = new AbortController();
      return { stop, recheck: { run, signal: stop.signal } };
    };

    it('registers again ten minutes after the first success', async () => {
      const register = jest
        .fn<Promise<void>, []>()
        .mockResolvedValue(undefined);

      await registerInBackground(queue, register, report, {
        run: register,
        signal: new AbortController().signal,
      });
      await jest.advanceTimersByTimeAsync(SCHEDULE_RECHECK_MS);

      expect(register).toHaveBeenCalledTimes(2);
    });

    it('never runs again without a recheck', async () => {
      const register = jest
        .fn<Promise<void>, []>()
        .mockResolvedValue(undefined);

      await registerInBackground(queue, register, report);
      await jest.advanceTimersByTimeAsync(3 * SCHEDULE_RECHECK_MS);

      expect(register).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('runs the recheck, not the boot registration, every ten minutes', async () => {
      const register = jest
        .fn<Promise<void>, []>()
        .mockResolvedValue(undefined);
      const run = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      const { recheck } = recheckWith(run);

      await registerInBackground(queue, register, report, recheck);
      await jest.advanceTimersByTimeAsync(2 * SCHEDULE_RECHECK_MS);

      expect(register).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledTimes(2);
    });

    it('keeps one abort listener however many rechecks ran', async () => {
      const run = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      const { recheck } = recheckWith(run);

      await registerInBackground(
        queue,
        () => Promise.resolve(),
        report,
        recheck,
      );
      await jest.advanceTimersByTimeAsync(12 * SCHEDULE_RECHECK_MS);

      expect(run).toHaveBeenCalledTimes(12);
      expect(getEventListeners(recheck.signal, 'abort')).toHaveLength(1);
    });

    it('reports a failed recheck and tries again ten minutes later', async () => {
      const fault = new Error('ERR Error running script');
      const run = jest
        .fn<Promise<void>, []>()
        .mockRejectedValueOnce(fault)
        .mockResolvedValue(undefined);
      const { recheck } = recheckWith(run);

      await registerInBackground(
        queue,
        () => Promise.resolve(),
        report,
        recheck,
      );
      await jest.advanceTimersByTimeAsync(2 * SCHEDULE_RECHECK_MS);

      expect(report).toHaveBeenCalledWith(fault);
      expect(run).toHaveBeenCalledTimes(2);
    });

    it('clears the waiting timer at once when stopped', async () => {
      const run = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      const { stop, recheck } = recheckWith(run);

      await registerInBackground(
        queue,
        () => Promise.resolve(),
        report,
        recheck,
      );
      await jest.advanceTimersByTimeAsync(0);
      expect(jest.getTimerCount()).toBe(1);
      stop.abort();
      await jest.advanceTimersByTimeAsync(0);

      expect(jest.getTimerCount()).toBe(0);
      await jest.advanceTimersByTimeAsync(SCHEDULE_RECHECK_MS);
      expect(run).not.toHaveBeenCalled();
    });

    it('stops rechecking once the queue is closing', async () => {
      const run = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      const { recheck } = recheckWith(run);

      await registerInBackground(
        queue,
        () => Promise.resolve(),
        report,
        recheck,
      );
      (queue as { closing: Promise<void> | undefined }).closing =
        Promise.resolve();
      await jest.advanceTimersByTimeAsync(2 * SCHEDULE_RECHECK_MS);

      expect(run).not.toHaveBeenCalled();
    });

    it('never rechecks when the first registration never succeeded', async () => {
      const run = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
      const { recheck } = recheckWith(run);
      const register = jest.fn<Promise<void>, []>().mockImplementation(() => {
        (queue as { closing: Promise<void> | undefined }).closing =
          Promise.resolve();
        return Promise.reject(new Error('Connection is closed.'));
      });

      void registerInBackground(queue, register, report, recheck);
      await jest.advanceTimersByTimeAsync(2 * SCHEDULE_RECHECK_MS);

      expect(run).not.toHaveBeenCalled();
    });

    it('settles after the first success without waiting for a recheck', async () => {
      const run = jest.fn<Promise<void>, []>(() => new Promise(() => {}));
      const { recheck } = recheckWith(run);
      const settled = jest.fn();

      void registerInBackground(
        queue,
        () => Promise.resolve(),
        report,
        recheck,
      ).then(settled);
      await jest.advanceTimersByTimeAsync(SCHEDULE_RECHECK_MS);

      expect(settled).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledTimes(1);
    });
  });
});
