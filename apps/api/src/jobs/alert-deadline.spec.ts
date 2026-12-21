import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue } from 'bullmq';
import { ALERT_DELIVERY_JOB_OPTIONS } from '../alerts/alert-delivery-flow';
import { AlertFlushService } from '../alerts/alert-flush.service';
import { Env } from '../config/env';
import { ErrorTracking } from '../observability/error-tracking.service';
import { AlertDeadline } from './alert-deadline';
import { DailyRunLedger } from './daily-run-ledger';
import { DefaultAlertsRun } from './default-alerts-run';
import { JOB_PRIORITY } from './job-options';
import { AlertDeadlinePayload, JOBS } from './jobs.types';

describe('AlertDeadline', () => {
  const date = '2026-12-20';
  const startedAt = new Date('2026-12-20T03:00:00.000Z');

  const deadlineJob = () => {
    const job = {
      data: { date } as AlertDeadlinePayload,
      updateData: jest.fn((data: AlertDeadlinePayload) => {
        job.data = data;
        return Promise.resolve();
      }),
    };
    return job as unknown as Job<AlertDeadlinePayload>;
  };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const storeQueue = (waiting: number, running: number, delayed: number) => ({
    getCountsPerPriority: jest
      .fn()
      .mockResolvedValue({ [JOB_PRIORITY.scheduled]: waiting }),
    getActiveCount: jest.fn().mockResolvedValue(running),
    getDelayedCount: jest.fn().mockResolvedValue(delayed),
  });

  const build = ({ hours = 4, completed = false } = {}) => {
    const alertsQueue = { add: jest.fn().mockResolvedValue(undefined) };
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
      alertsQueue as unknown as Queue,
      storeQueue(0, 0, 0) as unknown as Queue,
      storeQueue(40, 8, 3) as unknown as Queue,
    );
    return {
      deadline,
      alertsQueue,
      ledger,
      defaultAlerts,
      flush,
      tracking,
    };
  };

  it('sets one deadline a day, the configured hours after the run started', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-20T03:30:00.000Z') });
    const { deadline, alertsQueue } = build({ hours: 2.5 });

    await deadline.schedule(date, startedAt);

    expect(alertsQueue.add).toHaveBeenCalledWith(
      JOBS.ALERT_DEADLINE,
      { date },
      {
        ...ALERT_DELIVERY_JOB_OPTIONS,
        delay: 2 * 3_600_000,
        jobId: 'alert-deadline~2026-12-20',
      },
    );
  });

  it('is due at once when the fan out took longer than the deadline', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-20T08:00:00.000Z') });
    const { deadline, alertsQueue } = build();

    await deadline.schedule(date, startedAt);

    expect(alertsQueue.add).toHaveBeenCalledWith(
      JOBS.ALERT_DEADLINE,
      { date },
      expect.objectContaining({ delay: 0 }),
    );
  });

  it('sets no deadline when it is switched off', async () => {
    const { deadline, alertsQueue } = build({ hours: 0 });

    await deadline.schedule(date, startedAt);

    expect(alertsQueue.add).not.toHaveBeenCalled();
  });

  it('creates the essential alerts before it sends what was recorded', async () => {
    const { deadline, defaultAlerts, flush } = build();

    await deadline.enforce(deadlineJob());

    expect(defaultAlerts.run).toHaveBeenCalledWith(date);
    expect(flush.flushEveryWorkspace).toHaveBeenCalledTimes(1);
    expect(defaultAlerts.run.mock.invocationCallOrder[0]).toBeLessThan(
      flush.flushEveryWorkspace.mock.invocationCallOrder[0],
    );
  });

  it('reports one error that names what is left per store', async () => {
    const { deadline, tracking } = build();

    await deadline.enforce(deadlineJob());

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

    await deadline.enforce(deadlineJob());

    expect(defaultAlerts.run).not.toHaveBeenCalled();
    expect(flush.flushEveryWorkspace).not.toHaveBeenCalled();
    expect(tracking.capture).not.toHaveBeenCalled();
  });

  it('reports the late run even when a workspace fails to flush', async () => {
    const { deadline, flush, tracking } = build();
    flush.flushEveryWorkspace.mockRejectedValue(new Error('flush failed'));

    await expect(deadline.enforce(deadlineJob())).rejects.toThrow(
      'flush failed',
    );

    expect(tracking.capture).toHaveBeenCalledTimes(1);
  });

  it('reports a late run once however often the flush is tried again', async () => {
    const { deadline, flush, tracking } = build();
    const job = deadlineJob();
    flush.flushEveryWorkspace.mockRejectedValueOnce(new Error('flush failed'));
    await expect(deadline.enforce(job)).rejects.toThrow('flush failed');

    await deadline.enforce(job);

    expect(flush.flushEveryWorkspace).toHaveBeenCalledTimes(2);
    expect(tracking.capture).toHaveBeenCalledTimes(1);
  });

  it('leaves the alerts to the completion when it was switched off meanwhile', async () => {
    const { deadline, flush, tracking } = build({ hours: 0 });

    await deadline.enforce(deadlineJob());

    expect(flush.flushEveryWorkspace).not.toHaveBeenCalled();
    expect(tracking.capture).not.toHaveBeenCalled();
  });
});
