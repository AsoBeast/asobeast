import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { AlertFlushService } from '../alerts/alert-flush.service';
import { Env } from '../config/env';
import { ErrorTracking } from '../observability/error-tracking.service';
import { AlertDeadline } from './alert-deadline';
import { DailyRunLedger } from './daily-run-ledger';
import { DefaultAlertsRun } from './default-alerts-run';
import { JOB_OPTIONS, JOB_PRIORITY } from './job-options';
import { JOBS } from './jobs.types';

describe('AlertDeadline', () => {
  const date = '2026-12-20';

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  const storeQueue = (waiting: number, running: number, delayed: number) => ({
    getCountsPerPriority: jest
      .fn()
      .mockResolvedValue({ [JOB_PRIORITY.scheduled]: waiting }),
    getActiveCount: jest.fn().mockResolvedValue(running),
    getDelayedCount: jest.fn().mockResolvedValue(delayed),
  });

  const build = ({ hours = 4, completed = false } = {}) => {
    const pipelineQueue = { add: jest.fn().mockResolvedValue(undefined) };
    const ledger = { isCompleted: jest.fn().mockResolvedValue(completed) };
    const defaultAlerts = { run: jest.fn().mockResolvedValue({}) };
    const flush = {
      flushEveryWorkspace: jest
        .fn()
        .mockResolvedValue({ flushed: 2, channels: 1, notifications: 1 }),
    };
    const tracking = { capture: jest.fn() };
    const deadline = new AlertDeadline(
      { get: () => hours } as unknown as ConfigService<Env, true>,
      ledger as unknown as DailyRunLedger,
      defaultAlerts as unknown as DefaultAlertsRun,
      flush as unknown as AlertFlushService,
      tracking as unknown as ErrorTracking,
      pipelineQueue as unknown as Queue,
      storeQueue(0, 0, 0) as unknown as Queue,
      storeQueue(40, 8, 3) as unknown as Queue,
    );
    return {
      deadline,
      pipelineQueue,
      ledger,
      defaultAlerts,
      flush,
      tracking,
    };
  };

  it('sets one deadline a day, the configured hours after the fan out', async () => {
    const { deadline, pipelineQueue } = build({ hours: 2.5 });

    await deadline.schedule(date);

    expect(pipelineQueue.add).toHaveBeenCalledWith(
      JOBS.ALERT_DEADLINE,
      { date },
      {
        ...JOB_OPTIONS,
        delay: 2.5 * 3_600_000,
        jobId: 'alert-deadline~2026-12-20',
      },
    );
  });

  it('sets no deadline when it is switched off', async () => {
    const { deadline, pipelineQueue } = build({ hours: 0 });

    await deadline.schedule(date);

    expect(pipelineQueue.add).not.toHaveBeenCalled();
  });

  it('creates the essential alerts before it sends what was recorded', async () => {
    const { deadline, defaultAlerts, flush } = build();

    await deadline.enforce(date);

    expect(defaultAlerts.run).toHaveBeenCalledWith(date);
    expect(flush.flushEveryWorkspace).toHaveBeenCalledTimes(1);
    expect(defaultAlerts.run.mock.invocationCallOrder[0]).toBeLessThan(
      flush.flushEveryWorkspace.mock.invocationCallOrder[0],
    );
  });

  it('reports one error that names what is left per store', async () => {
    const { deadline, tracking } = build();

    await deadline.enforce(date);

    expect(tracking.capture).toHaveBeenCalledTimes(1);
    const [[error]] = tracking.capture.mock.calls as [[Error]];
    expect(error.message).toBe(
      'the daily run of 2026-12-20 is not finished after 4 hours: APP_STORE 0 waiting, 0 running and 0 delayed, GOOGLE_PLAY 40 waiting, 8 running and 3 delayed',
    );
  });

  it('does nothing once the run is finished', async () => {
    const { deadline, defaultAlerts, flush, tracking } = build({
      completed: true,
    });

    await deadline.enforce(date);

    expect(defaultAlerts.run).not.toHaveBeenCalled();
    expect(flush.flushEveryWorkspace).not.toHaveBeenCalled();
    expect(tracking.capture).not.toHaveBeenCalled();
  });

  it('reports the late run even when a workspace fails to flush', async () => {
    const { deadline, flush, tracking } = build();
    flush.flushEveryWorkspace.mockRejectedValue(new Error('flush failed'));

    await expect(deadline.enforce(date)).rejects.toThrow('flush failed');

    expect(tracking.capture).toHaveBeenCalledTimes(1);
  });
});
