import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { Env } from '../config/env';
import { AlertDeadline } from './alert-deadline';
import { DailyRunLedger } from './daily-run-ledger';
import { DailyRunner } from './daily-runner';
import { JOB_OPTIONS } from './job-options';
import { JOBS } from './jobs.types';
import { PipelineService } from './pipeline.service';
import { PreLedgerRun } from './pre-ledger-run';

interface StoredJob {
  name: string;
  data: object;
  failed: boolean;
}

describe('DailyRunner', () => {
  const due = new Date('2026-12-07T05:00:00.000Z');
  const early = new Date('2026-12-07T01:00:00.000Z');
  const summary = { apps: 1, keywords: 2, categories: 0, reviews: 1 };

  const build = () => {
    const ledger = {
      claim: jest.fn().mockResolvedValue(true),
      adopt: jest.fn().mockResolvedValue(true),
      isOpen: jest.fn().mockResolvedValue(true),
      markFannedOut: jest.fn().mockResolvedValue(undefined),
      markCompleted: jest.fn().mockResolvedValue(undefined),
    };
    const preLedgerRun = { ranOn: jest.fn().mockResolvedValue(false) };
    const pipeline = {
      scheduleDaily: jest.fn().mockResolvedValue({ summary, failure: null }),
    };
    const alertDeadline = { schedule: jest.fn().mockResolvedValue(undefined) };
    const config = { get: jest.fn().mockReturnValue('0 3 * * *') };
    const stored = new Map<string, StoredJob>();
    const asJob = (id: string, job: StoredJob) => ({
      id,
      ...job,
      timestamp: 1765083600000,
      isFailed: () => Promise.resolve(job.failed),
    });
    const queue = {
      getJob: jest.fn((id: string) => {
        const job = stored.get(id);
        return Promise.resolve(job && asJob(id, job));
      }),
      add: jest.fn((name: string, data: object, opts: { jobId: string }) => {
        stored.set(opts.jobId, { name, data, failed: false });
        return Promise.resolve();
      }),
      remove: jest.fn((id: string) =>
        Promise.resolve(stored.delete(id) ? 1 : 0),
      ),
    };
    const runner = new DailyRunner(
      config as unknown as ConfigService<Env, true>,
      ledger as unknown as DailyRunLedger,
      pipeline as unknown as PipelineService,
      preLedgerRun as unknown as PreLedgerRun,
      alertDeadline as unknown as AlertDeadline,
      queue as unknown as Queue,
    );
    return {
      runner,
      ledger,
      pipeline,
      queue,
      stored,
      config,
      preLedgerRun,
      alertDeadline,
    };
  };

  it('does nothing before the day reached its slot', async () => {
    const { runner, ledger, pipeline } = build();

    await runner.run('job-1', early);

    expect(ledger.claim).not.toHaveBeenCalled();
    expect(pipeline.scheduleDaily).not.toHaveBeenCalled();
  });

  it('does nothing when another job holds the day', async () => {
    const { runner, ledger, pipeline, alertDeadline } = build();
    ledger.claim.mockResolvedValue(false);

    await runner.run('job-1', due);

    expect(ledger.claim).toHaveBeenCalledWith('2026-12-07', 'job-1', due);
    expect(pipeline.scheduleDaily).not.toHaveBeenCalled();
    expect(alertDeadline.schedule).not.toHaveBeenCalled();
  });

  it('fans out the day it claimed and records the fan out', async () => {
    const { runner, ledger, pipeline } = build();

    await runner.run('job-1', due);

    expect(pipeline.scheduleDaily).toHaveBeenCalledWith('2026-12-07');
    expect(ledger.markFannedOut).toHaveBeenCalledWith(
      '2026-12-07',
      expect.any(Date),
    );
  });

  it('sets the alert deadline of the day it fanned out', async () => {
    const { runner, alertDeadline } = build();

    await runner.run('job-1', due);

    expect(alertDeadline.schedule).toHaveBeenCalledWith('2026-12-07', due);
  });

  it('leaves the day open for the catch up when its alert deadline could not be set', async () => {
    const { runner, ledger, alertDeadline } = build();
    alertDeadline.schedule.mockRejectedValue(new Error('redis unavailable'));

    await expect(runner.run('job-1', due)).rejects.toThrow('redis unavailable');

    expect(ledger.markFannedOut).not.toHaveBeenCalled();
  });

  it('sets the alert deadline even when the day could not be queued', async () => {
    const { runner, ledger, pipeline, alertDeadline } = build();
    pipeline.scheduleDaily.mockRejectedValue(new Error('redis unavailable'));

    await expect(runner.run('job-1', due)).rejects.toThrow('redis unavailable');

    expect(alertDeadline.schedule).toHaveBeenCalledTimes(1);
    expect(alertDeadline.schedule).toHaveBeenCalledWith('2026-12-07', due);
    expect(ledger.markFannedOut).not.toHaveBeenCalled();
  });

  it('records the fan out before it rejects with a workspace failure', async () => {
    const { runner, ledger, pipeline, alertDeadline } = build();
    const failure = new Error('workspace ws_one failed');
    pipeline.scheduleDaily.mockResolvedValue({ summary, failure });

    await expect(runner.run('job-1', due)).rejects.toBe(failure);
    expect(ledger.markFannedOut).toHaveBeenCalledTimes(1);
    expect(alertDeadline.schedule).toHaveBeenCalledTimes(1);
  });

  it('records no fan out when nothing was added', async () => {
    const { runner, ledger, pipeline } = build();
    pipeline.scheduleDaily.mockRejectedValue(new Error('redis unavailable'));

    await expect(runner.run('job-1', due)).rejects.toThrow('redis unavailable');
    expect(ledger.markFannedOut).not.toHaveBeenCalled();
  });

  it('records the completion of the day the flow carries', async () => {
    const { runner, ledger } = build();

    await runner.complete('2026-12-07', { timestamp: due.getTime() });

    expect(ledger.markCompleted).toHaveBeenCalledWith(
      '2026-12-07',
      expect.any(Date),
    );
  });

  it('records a finished flow whose day has no run yet', async () => {
    const { runner, ledger } = build();
    const timestamp = Date.UTC(2026, 11, 6, 23);

    await runner.complete('2026-12-07', { timestamp });

    expect(ledger.adopt).toHaveBeenCalledWith('2026-12-07', { timestamp });
    expect(ledger.adopt.mock.invocationCallOrder[0]).toBeLessThan(
      ledger.markCompleted.mock.invocationCallOrder[0],
    );
  });

  it('records the finish when a catch-up adopted the flow first', async () => {
    const { runner, ledger } = build();
    ledger.adopt.mockResolvedValue(false);

    await runner.complete('2026-12-07', { timestamp: due.getTime() });

    const adopted = ledger.adopt.mock.invocationCallOrder[0];
    expect(
      ledger.markCompleted.mock.invocationCallOrder.some(
        (order) => order > adopted,
      ),
    ).toBe(true);
  });

  describe('catchUp', () => {
    const catchUpId = 'daily-run~2026-12-07';

    it('enqueues nothing before the day reached its slot', async () => {
      const { runner, ledger, queue } = build();

      await expect(runner.catchUp(early)).resolves.toBe(false);
      expect(ledger.isOpen).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('adopts the run an earlier version fanned out instead of running it again', async () => {
      const { runner, ledger, queue, stored } = build();
      stored.set('daily-complete~2026-12-07', {
        name: JOBS.DAILY_COMPLETE,
        data: {},
        failed: false,
      });

      await expect(runner.catchUp(due)).resolves.toBe(false);
      expect(ledger.adopt).toHaveBeenCalledWith(
        '2026-12-07',
        expect.objectContaining({ timestamp: 1765083600000 }),
      );
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('adopts a run an earlier version left only in the rankings', async () => {
      const { runner, ledger, queue, preLedgerRun } = build();
      const slot = new Date('2026-12-07T03:00:00.000Z');
      preLedgerRun.ranOn.mockResolvedValue(true);

      await expect(runner.catchUp(due)).resolves.toBe(false);
      expect(preLedgerRun.ranOn).toHaveBeenCalledWith('2026-12-07', slot);
      expect(ledger.adopt).toHaveBeenCalledWith('2026-12-07', {
        timestamp: slot.getTime(),
      });
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('judges the rankings from the first slot of a day with several', async () => {
      const { runner, config, preLedgerRun } = build();
      config.get.mockReturnValue('0 3,15 * * *');

      await runner.catchUp(new Date('2026-12-07T16:00:00.000Z'));

      expect(preLedgerRun.ranOn).toHaveBeenCalledWith(
        '2026-12-07',
        new Date('2026-12-07T03:00:00.000Z'),
      );
    });

    it('adopts nothing without a run of an earlier version', async () => {
      const { runner, ledger, queue } = build();

      await expect(runner.catchUp(due)).resolves.toBe(true);
      expect(ledger.adopt).not.toHaveBeenCalled();
      expect(queue.add).toHaveBeenCalledTimes(1);
    });

    it('goes on to the ledger when the earlier run is already recorded', async () => {
      const { runner, ledger, stored } = build();
      stored.set('daily-complete~2026-12-07', {
        name: JOBS.DAILY_COMPLETE,
        data: {},
        failed: false,
      });
      ledger.adopt.mockResolvedValue(false);
      ledger.isOpen.mockResolvedValue(false);

      await expect(runner.catchUp(due)).resolves.toBe(false);
      expect(ledger.isOpen).toHaveBeenCalledWith('2026-12-07', due);
    });

    it('enqueues nothing while a claim holds the day', async () => {
      const { runner, ledger, queue } = build();
      ledger.isOpen.mockResolvedValue(false);

      await expect(runner.catchUp(due)).resolves.toBe(false);
      expect(ledger.adopt).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('enqueues the daily job of a day that is due and open', async () => {
      const { runner, queue } = build();

      await expect(runner.catchUp(due)).resolves.toBe(true);
      expect(queue.add).toHaveBeenCalledWith(
        JOBS.DAILY,
        expect.objectContaining({}),
        { ...JOB_OPTIONS, removeOnComplete: true, jobId: catchUpId },
      );
    });

    it('never adds a second copy of a waiting job', async () => {
      const { runner, queue } = build();

      await runner.catchUp(due);
      await expect(runner.catchUp(due)).resolves.toBe(false);
      expect(queue.add).toHaveBeenCalledTimes(1);
    });

    it('replaces a failed job', async () => {
      const { runner, queue, stored } = build();
      stored.set(catchUpId, { name: JOBS.DAILY, data: {}, failed: true });

      await expect(runner.catchUp(due)).resolves.toBe(true);
      expect(queue.remove).toHaveBeenCalledWith(catchUpId);
      expect(queue.add).toHaveBeenCalledTimes(1);
    });
  });
});
