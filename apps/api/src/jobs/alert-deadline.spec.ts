import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue } from 'bullmq';
import { ALERT_DELIVERY_JOB_OPTIONS } from '../alerts/alert-delivery-flow';
import { AlertFlushService } from '../alerts/alert-flush.service';
import { Env } from '../config/env';
import { ErrorTracking } from '../observability/error-tracking.service';
import { AlertDeadline } from './alert-deadline';
import { CollectedWorkspaceReports } from './collected-workspace-reports';
import { DailyRunLedger } from './daily-run-ledger';
import { DefaultAlertsRun } from './default-alerts-run';
import { JOB_PRIORITY } from './job-options';
import { AlertDeadlinePayload, JOBS } from './jobs.types';

describe('AlertDeadline', () => {
  const date = '2026-12-20';
  const startedAt = new Date('2026-12-20T03:00:00.000Z');

  const scheduledAt = Date.parse('2026-12-20T03:30:00.000Z');
  const wait = 11.5 * 3_600_000;

  const deadlineJob = ({
    final = false,
    attemptsMade = 0,
    delay = wait,
  } = {}) => {
    const job = {
      timestamp: scheduledAt,
      opts: { delay: wait },
      attemptsMade,
      delay,
      data: (final ? { date, final } : { date }) as AlertDeadlinePayload,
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
    const reports = {
      send: jest.fn().mockResolvedValue({ sent: 2, waiting: 1, failure: null }),
    };
    const alertFlush = {
      flushEveryWorkspace: jest
        .fn()
        .mockResolvedValue({ flushed: 3, channels: 1, notifications: 2 }),
    };
    const tracking = { capture: jest.fn() };
    const deadline = new AlertDeadline(
      { get: () => hours } as unknown as ConfigService<Env, true>,
      ledger as unknown as DailyRunLedger,
      defaultAlerts as unknown as DefaultAlertsRun,
      reports as unknown as CollectedWorkspaceReports,
      alertFlush as unknown as AlertFlushService,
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
      reports,
      alertFlush,
      tracking,
    };
  };

  it('sets the cutoff twelve hours after the run started', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-20T03:30:00.000Z') });
    const { deadline, alertsQueue } = build();

    await deadline.schedule(date, startedAt);

    expect(alertsQueue.add).toHaveBeenCalledTimes(2);
    expect(alertsQueue.add).toHaveBeenCalledWith(
      JOBS.ALERT_DEADLINE,
      { date, final: true },
      {
        ...ALERT_DELIVERY_JOB_OPTIONS,
        delay: 11.5 * 3_600_000,
        jobId: 'alert-deadline~2026-12-20~final',
      },
    );
  });

  it.each([12, 18, 24])(
    'sets no cutoff when the deadline is %i hours',
    async (hours) => {
      const { deadline, alertsQueue } = build({ hours });

      await deadline.schedule(date, startedAt);

      expect(alertsQueue.add).toHaveBeenCalledTimes(1);
    },
  );

  it('sends every recorded alert at the cutoff without generating actions', async () => {
    const { deadline, reports, alertFlush } = build();

    await deadline.enforce(deadlineJob({ final: true }));

    expect(alertFlush.flushEveryWorkspace).toHaveBeenCalledTimes(1);
    expect(reports.send).not.toHaveBeenCalled();
  });

  it.each([
    ['first attempt', { final: true }],
    ['retry', { final: true, attemptsMade: 1, delay: 60_000 }],
  ])(
    'sends at the %s only what was recorded when the cutoff was due',
    async (_, job) => {
      const { deadline, alertFlush } = build();

      await deadline.enforce(deadlineJob(job));

      expect(alertFlush.flushEveryWorkspace).toHaveBeenCalledWith(
        new Date('2026-12-20T15:00:00.000Z'),
      );
    },
  );

  it('creates the essential alerts before the cutoff sends', async () => {
    const { deadline, defaultAlerts, alertFlush } = build();

    await deadline.enforce(deadlineJob({ final: true }));

    expect(defaultAlerts.run).toHaveBeenCalledWith(date);
    expect(defaultAlerts.run.mock.invocationCallOrder[0]).toBeLessThan(
      alertFlush.flushEveryWorkspace.mock.invocationCallOrder[0],
    );
  });

  it('never sends every workspace at the first deadline', async () => {
    const { deadline, alertFlush } = build();

    await deadline.enforce(deadlineJob());

    expect(alertFlush.flushEveryWorkspace).not.toHaveBeenCalled();
  });

  it('does nothing at the cutoff once the run is finished', async () => {
    const { deadline, reports, alertFlush, tracking } = build({
      completed: true,
    });

    await deadline.enforce(deadlineJob({ final: true }));

    expect(reports.send).not.toHaveBeenCalled();
    expect(alertFlush.flushEveryWorkspace).not.toHaveBeenCalled();
    expect(tracking.capture).not.toHaveBeenCalled();
  });

  it('names the twelve hours of the cutoff in its one error', async () => {
    const { deadline, tracking } = build();

    await deadline.enforce(deadlineJob({ final: true }));

    const [[error]] = tracking.capture.mock.calls as [[Error]];
    expect(error.message).toMatch(
      /^the daily run of 2026-12-20 is not finished after 12 hours: /,
    );
  });

  it('keeps the cutoff flag when it marks the late run reported', async () => {
    const { deadline } = build();
    const job = deadlineJob({ final: true });

    await deadline.enforce(job);

    expect(job.data).toEqual({ date, final: true, reported: true });
  });

  it('fails the cutoff when its send failed, so it is tried again', async () => {
    const { deadline, alertFlush } = build();
    const failure = new Error('workspace ws_two failed to flush');
    alertFlush.flushEveryWorkspace.mockRejectedValue(failure);

    await expect(deadline.enforce(deadlineJob({ final: true }))).rejects.toBe(
      failure,
    );
  });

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

  it('creates the essential alerts before it sends the reports', async () => {
    const { deadline, defaultAlerts, reports } = build();

    await deadline.enforce(deadlineJob());

    expect(defaultAlerts.run).toHaveBeenCalledWith(date);
    expect(reports.send).toHaveBeenCalledWith(date);
    expect(defaultAlerts.run.mock.invocationCallOrder[0]).toBeLessThan(
      reports.send.mock.invocationCallOrder[0],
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
    const { deadline, defaultAlerts, reports, tracking } = build({
      completed: true,
    });

    await deadline.enforce(deadlineJob());

    expect(defaultAlerts.run).not.toHaveBeenCalled();
    expect(reports.send).not.toHaveBeenCalled();
    expect(tracking.capture).not.toHaveBeenCalled();
  });

  it('reports a workspace that failed without trying the others again', async () => {
    const { deadline, reports, tracking } = build();
    const failure = new Error('workspace ws_one failed to get its report');
    reports.send.mockResolvedValue({ sent: 1, waiting: 0, failure });

    await expect(deadline.enforce(deadlineJob())).resolves.toBeUndefined();

    expect(tracking.capture).toHaveBeenCalledTimes(2);
    expect(tracking.capture).toHaveBeenLastCalledWith(failure);
  });

  it('reports a late run once however often the job is tried again', async () => {
    const { deadline, reports, tracking } = build();
    const job = deadlineJob();
    reports.send.mockRejectedValueOnce(new Error('no database'));
    await expect(deadline.enforce(job)).rejects.toThrow('no database');

    await deadline.enforce(job);

    expect(reports.send).toHaveBeenCalledTimes(2);
    expect(tracking.capture).toHaveBeenCalledTimes(1);
  });

  it('leaves the alerts to the completion when it was switched off meanwhile', async () => {
    const { deadline, reports, tracking } = build({ hours: 0 });

    await deadline.enforce(deadlineJob());

    expect(reports.send).not.toHaveBeenCalled();
    expect(tracking.capture).not.toHaveBeenCalled();
  });
});
