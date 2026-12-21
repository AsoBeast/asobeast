import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue } from 'bullmq';
import { ALERT_DELIVERY_JOB_OPTIONS } from '../alerts/alert-delivery-flow';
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
    const reports = {
      send: jest.fn().mockResolvedValue({ sent: 2, waiting: 1, failure: null }),
    };
    const tracking = { capture: jest.fn() };
    const deadline = new AlertDeadline(
      { get: () => hours } as unknown as ConfigService<Env, true>,
      ledger as unknown as DailyRunLedger,
      defaultAlerts as unknown as DefaultAlertsRun,
      reports as unknown as CollectedWorkspaceReports,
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
