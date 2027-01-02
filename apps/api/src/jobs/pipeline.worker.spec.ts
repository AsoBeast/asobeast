import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue } from 'bullmq';
import { ActionsGenerator } from '../actions/actions.generator';
import { ALERT_DELIVERY_JOB_OPTIONS } from '../alerts/alert-delivery-flow';
import { AuditService } from '../audit/audit.service';
import { Env } from '../config/env';
import { ErrorTracking } from '../observability/error-tracking.service';
import { ActiveWorkspaces } from './active-workspaces';
import { DailyBudgetService } from './daily-budget.service';
import { DailyRunner } from './daily-runner';
import { DigestDispatcher } from './digest.dispatcher';
import * as heapUse from './heap-use';
import { actionsGeneratedKey, actionsSuppressedKey, JOBS } from './jobs.types';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { WorkspaceFanOut } from '../common/tenancy/workspace-fanout';
import { PrismaService } from '../prisma/prisma.service';
import type { Redis } from 'ioredis';
import { FailFastRedis } from '../redis/fail-fast-redis';
import { RedisOutageLog } from '../redis/redis-outage-log';
import { PublishedStatusService } from '../store-providers/canary/published-status.service';
import { KeywordDiscoverySweep } from './keyword-discovery-sweep.service';
import { LocalizationSweep } from './localization-sweep.service';
import { StoreReportFanOut } from './store-report-fanout';
import { StoreCanaryService } from '../store-providers/canary/store-canary.service';
import { ProxyPoolMaintenance } from '../store-providers/egress/proxy-pool.maintenance';
import { PipelineSchedules } from './pipeline-schedules';
import { PipelineService } from './pipeline.service';
import { ApplePopularitySync } from '../scoring/apple-popularity.sync';
import type { DefaultAlertsRun } from './default-alerts-run';
import { PipelineWorker } from './pipeline.worker';
import { ScheduledActionRun } from './scheduled-action-run';
import { WorkspaceActionRun } from './workspace-action-run';
import { StoreIndexService } from '../store-index/store-index.service';
import { AccountDeletionService } from '../account/account-deletion.service';
import { RetentionService } from './retention.service';
import { StatisticsRefresh } from './statistics-refresh.service';
import { SCHEDULE_RECHECK_MS } from './schedule-registration';

const MB = 1024 * 1024;

describe('PipelineWorker', () => {
  afterEach(() => jest.restoreAllMocks());

  const payload = {
    date: '2026-07-27',
    apps: 2,
    keywords: 3,
    categories: 4,
    reviews: 1,
  };
  const generation = {
    opened: 2,
    refreshed: 1,
    reopened: 0,
    resolved: 3,
    verified: 0,
    touched: 0,
    suppressedByCap: 4,
    durationMs: 12,
  };
  const budget = { total: 12, utilization: 0.12 };
  const WORKSPACES = ['ws_one', 'ws_two'];

  const build = (
    poolEnabled = false,
    canaryCron = '0 2,8,14,20 * * *',
    statusEnabled = false,
    popularityEnabled = false,
    statusCron = '17 * * * *',
    sweepCron = '0 7 * * 1',
    discoveryCron = '30 7 * * 1',
    storeIndexCron = '30 0 * * *',
  ) => {
    const client = { set: jest.fn().mockResolvedValue('OK') };
    const marks = {
      set: jest.fn().mockResolvedValue(null),
      del: jest.fn().mockResolvedValue(1),
    };
    const schedulers = new Map<
      string,
      { name: string; pattern?: string; tz?: string; next?: number }
    >();
    const pipelineQueue = {
      getJobScheduler: jest.fn((id: string) =>
        Promise.resolve(schedulers.get(id)),
      ),
      getJobState: jest.fn().mockResolvedValue('delayed'),
      upsertJobScheduler: jest
        .fn<Promise<void>, [string, unknown, { name: string }]>()
        .mockResolvedValue(undefined),
      removeJobScheduler: jest.fn().mockResolvedValue(true),
      getBackend: () => ({ client: Promise.resolve(client) }),
    };
    const proxyPool = {
      enabled: poolEnabled,
      cron: '0 2 * * *',
      run: jest.fn().mockResolvedValue(undefined),
    };
    const config = {
      get: jest.fn((key: string) =>
        key === 'CRON_STORE_CANARY'
          ? canaryCron
          : key === 'CRON_LOCALIZATION_SWEEP'
            ? sweepCron
            : key === 'CRON_DISCOVERY'
              ? discoveryCron
              : key === 'CRON_STORE_INDEX'
                ? storeIndexCron
                : `value:${key}`,
      ),
    };
    const pipeline = {
      fanOutDaily: jest.fn().mockResolvedValue(payload),
      fanOutScoring: jest.fn().mockResolvedValue(0),
      fanOutOutdatedScores: jest.fn().mockResolvedValue(0),
      estimateDailyBudget: jest.fn().mockResolvedValue(budget),
    };
    const retention = { prune: jest.fn().mockResolvedValue(undefined) };
    const statistics = { refresh: jest.fn().mockResolvedValue(undefined) };
    const digest = { run: jest.fn().mockResolvedValue(undefined) };
    const audit = { snapshotAll: jest.fn().mockResolvedValue(undefined) };
    const alertsQueue = { add: jest.fn().mockResolvedValue(undefined) };
    const actions = {
      generateForWorkspace: jest.fn().mockResolvedValue(generation),
    };
    const workspace = new WorkspaceContext();
    const crossTenant = new CrossTenantAccess(workspace);
    const fanOut = new WorkspaceFanOut(
      {
        workspace: {
          findMany: jest
            .fn()
            .mockResolvedValue(
              [...WORKSPACES, 'ws_not_collected'].map((id) => ({ id })),
            ),
        },
      } as unknown as PrismaService,
      workspace,
      crossTenant,
    );
    const activeWorkspaces = {
      forDailyRun: jest.fn().mockResolvedValue(WORKSPACES),
    };
    const deletion = { eraseDue: jest.fn().mockResolvedValue([]) };
    const storeCanary = { run: jest.fn().mockResolvedValue({}) };
    const tracking = { capture: jest.fn() };
    const publishedStatus = {
      enabled: statusEnabled,
      cron: statusCron,
      run: jest.fn().mockResolvedValue(undefined),
    };
    const popularity = {
      enabled: popularityEnabled,
      run: jest.fn().mockResolvedValue({ countries: 1, rows: 2, week: 'w' }),
    };
    const sweep = { run: jest.fn().mockResolvedValue(3) };
    const discoverySweep = { run: jest.fn().mockResolvedValue(40) };
    const storeIndex = {
      recordClosedDays: jest
        .fn()
        .mockResolvedValue({ days: 1, rows: 2, scored: 2 }),
    };
    const storeReports = {
      enabled: false,
      run: jest.fn().mockResolvedValue(2),
    };
    const defaultAlerts = {
      run: jest.fn().mockResolvedValue({ created: 1 }),
    };
    const dailyRunner = {
      run: jest.fn().mockResolvedValue(undefined),
      complete: jest.fn().mockResolvedValue(undefined),
      catchUp: jest.fn().mockResolvedValue(false),
    };
    const schedules = new PipelineSchedules(
      pipelineQueue as unknown as Queue,
      config as unknown as ConfigService<Env, true>,
      pipeline as unknown as PipelineService,
      proxyPool as unknown as ProxyPoolMaintenance,
      publishedStatus as unknown as PublishedStatusService,
      popularity as unknown as ApplePopularitySync,
      storeReports as unknown as StoreReportFanOut,
    );
    const actionRun = new WorkspaceActionRun(
      pipelineQueue as unknown as Queue,
      {
        estimate: pipeline.estimateDailyBudget,
      } as unknown as DailyBudgetService,
      actions as unknown as ActionsGenerator,
      workspace,
    );
    const worker = new PipelineWorker(
      pipelineQueue as unknown as Queue,
      alertsQueue as unknown as Queue,
      pipeline as unknown as PipelineService,
      retention as unknown as RetentionService,
      deletion as unknown as AccountDeletionService,
      digest as unknown as DigestDispatcher,
      audit as unknown as AuditService,
      actionRun,
      new ScheduledActionRun(
        new FailFastRedis(marks as unknown as Redis),
        actionRun,
        workspace,
        tracking as unknown as ErrorTracking,
      ),
      crossTenant,
      workspace,
      fanOut,
      activeWorkspaces as unknown as ActiveWorkspaces,
      proxyPool as unknown as ProxyPoolMaintenance,
      storeCanary as unknown as StoreCanaryService,
      publishedStatus as unknown as PublishedStatusService,
      tracking as unknown as ErrorTracking,
      popularity as unknown as ApplePopularitySync,
      new RedisOutageLog(),
      sweep as unknown as LocalizationSweep,
      storeReports as unknown as StoreReportFanOut,
      defaultAlerts as unknown as DefaultAlertsRun,
      discoverySweep as unknown as KeywordDiscoverySweep,
      schedules,
      storeIndex as unknown as StoreIndexService,
      dailyRunner as unknown as DailyRunner,
      statistics as unknown as StatisticsRefresh,
    );
    return {
      worker,
      pipelineQueue,
      schedulers,
      config,
      client,
      marks,
      pipeline,
      retention,
      statistics,
      deletion,
      digest,
      audit,
      alertsQueue,
      actions,
      activeWorkspaces,
      proxyPool,
      storeCanary,
      publishedStatus,
      tracking,
      popularity,
      sweep,
      discoverySweep,
      storeIndex,
      storeReports,
      defaultAlerts,
      dailyRunner,
    };
  };

  const job = (name: string, data: unknown = {}, id?: string): Job =>
    ({ id, name, data }) as Job;

  const spyOnHeapLog = () => {
    jest
      .spyOn(heapUse, 'heapNow')
      .mockReturnValue({ usedBytes: 100 * MB, limitBytes: 640 * MB });
    return jest.spyOn(Logger.prototype, 'debug').mockReturnValue();
  };

  const completions = (dailyRunner: { complete: jest.Mock }): number =>
    dailyRunner.complete.mock.calls.length;

  it('logs the heap a finished job ended with', async () => {
    const { worker } = build();
    const debug = spyOnHeapLog();

    await worker.process(job(JOBS.AUDIT_SNAPSHOT, {}, 'audit~1'));

    expect(debug).toHaveBeenCalledWith(
      expect.stringMatching(
        /^audit-snapshot #audit~1 took \d+ms, heap 100 of 640 MB$/,
      ),
    );
  });

  it('logs the heap of a job that failed and lets it fail', async () => {
    const { worker, audit } = build();
    const debug = spyOnHeapLog();
    const failure = new Error('audit failed');
    audit.snapshotAll.mockRejectedValueOnce(failure);

    await expect(
      worker.process(job(JOBS.AUDIT_SNAPSHOT, {}, 'audit~2')),
    ).rejects.toBe(failure);

    expect(debug).toHaveBeenCalledWith(
      expect.stringContaining('audit-snapshot #audit~2 took'),
    );
  });

  it('boots without waiting for redis to register the schedulers', () => {
    const { worker, pipelineQueue } = build();
    pipelineQueue.getJobScheduler.mockReturnValue(new Promise(() => {}));

    expect(worker.onModuleInit()).toBeUndefined();
    expect(pipelineQueue.getJobScheduler).toHaveBeenCalledTimes(1);
  });

  it('settles the boot registration only after the outdated score check', async () => {
    const { worker, pipeline } = build();
    let checked!: (count: number) => void;
    pipeline.fanOutOutdatedScores.mockReturnValue(
      new Promise<number>((resolve) => (checked = resolve)),
    );
    const settled = jest.fn();

    worker.onModuleInit();
    void worker.schedulesRegistered().then(settled);
    await new Promise((resolve) => setImmediate(resolve));
    expect(pipeline.fanOutOutdatedScores).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();

    checked(0);
    await worker.schedulesRegistered();
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('names a registration cut short by a redis outage in the outage log', async () => {
    const { worker, pipelineQueue } = build();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const failed = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    pipelineQueue.upsertJobScheduler.mockImplementation(() => {
      Object.assign(pipelineQueue, { closing: Promise.resolve() });
      return Promise.reject(new Error('Connection is closed.'));
    });

    worker.onModuleInit();
    await new Promise((resolve) => setImmediate(resolve));

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^redis is unreachable.*Connection is closed\.$/),
    );
    expect(failed).not.toHaveBeenCalled();
  });

  it.each(['registerSchedules', 'recheckSchedules'] as const)(
    'refreshes lost planner statistics in %s, once the missed day is caught up',
    async (step) => {
      const { worker, dailyRunner, statistics } = build();
      let caughtUp!: () => void;
      dailyRunner.catchUp.mockReturnValue(
        new Promise<void>((resolve) => (caughtUp = resolve)),
      );

      const finished = worker[step]();
      await new Promise((resolve) => setImmediate(resolve));
      expect(dailyRunner.catchUp).toHaveBeenCalledTimes(1);
      expect(statistics.refresh).not.toHaveBeenCalled();

      caughtUp();
      await finished;
      expect(statistics.refresh).toHaveBeenCalledTimes(1);
    },
  );

  it('registers the pipeline schedulers without an independent alert flush', async () => {
    const { worker, pipelineQueue } = build();

    await worker.registerSchedules();

    expect(
      pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
    ).toEqual([
      'daily',
      'weekly',
      'retention',
      'digest',
      'audit',
      'store-canary',
      'localization-sweep',
      'keyword-discovery',
      'store-index',
    ]);
    expect(
      pipelineQueue.upsertJobScheduler.mock.calls.map(
        ([, , data]) => data.name,
      ),
    ).toEqual([
      JOBS.DAILY,
      JOBS.SCORING,
      JOBS.RETENTION,
      JOBS.DIGEST,
      JOBS.AUDIT_SNAPSHOT,
      JOBS.STORE_CANARY,
      JOBS.LOCALIZATION_SWEEP,
      JOBS.KEYWORD_DISCOVERY,
      JOBS.STORE_INDEX,
    ]);
  });

  it('catches up the day after the schedulers are registered', async () => {
    const { worker, pipelineQueue, dailyRunner } = build();

    await worker.registerSchedules();

    expect(dailyRunner.catchUp).toHaveBeenCalledTimes(1);
    const lastUpsert = Math.max(
      ...pipelineQueue.upsertJobScheduler.mock.invocationCallOrder,
    );
    expect(dailyRunner.catchUp.mock.invocationCallOrder[0]).toBeGreaterThan(
      lastUpsert,
    );
  });

  it('rechecks the schedulers and the day without rescoring', async () => {
    const { worker, pipelineQueue, pipeline, dailyRunner } = build();

    await worker.recheckSchedules();

    expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalled();
    expect(dailyRunner.catchUp).toHaveBeenCalledTimes(1);
    expect(pipeline.fanOutOutdatedScores).not.toHaveBeenCalled();
  });

  it('stops rechecking once destroyed', async () => {
    jest.useFakeTimers();
    const { worker, dailyRunner } = build();

    worker.onModuleInit();
    await worker.schedulesRegistered();
    worker.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(SCHEDULE_RECHECK_MS);

    expect(dailyRunner.catchUp).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('leaves a scheduler that is already registered unchanged', async () => {
    const { worker, pipelineQueue, schedulers, config } = build();
    schedulers.set('daily', {
      name: JOBS.DAILY,
      pattern: config.get('CRON_DAILY'),
      tz: 'UTC',
      next: Date.UTC(2026, 11, 7, 3),
    });

    await worker.registerSchedules();

    const keys = pipelineQueue.upsertJobScheduler.mock.calls.map(
      ([key]) => key,
    );
    expect(keys).not.toContain('daily');
    expect(keys).toContain('weekly');
  });

  describe('apple search popularity', () => {
    it('schedules the weekly sync only when apple ads is configured', async () => {
      const { worker, pipelineQueue } = build(false, '', false, true);

      await worker.registerSchedules();

      expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
        'apple-popularity',
        { pattern: 'value:CRON_APPLE_POPULARITY', tz: 'UTC' },
        { name: JOBS.APPLE_POPULARITY },
      );
      expect(pipelineQueue.removeJobScheduler).not.toHaveBeenCalledWith(
        'apple-popularity',
      );
    });

    it('removes a leftover scheduler when apple ads is not configured', async () => {
      const { worker, pipelineQueue } = build();

      await worker.registerSchedules();

      expect(
        pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
      ).not.toContain('apple-popularity');
      expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
        'apple-popularity',
      );
    });

    it('runs the sync for its job', async () => {
      const { worker, popularity } = build(false, '', false, true);

      await worker.process(job(JOBS.APPLE_POPULARITY));

      expect(popularity.run).toHaveBeenCalledTimes(1);
      expect(popularity.run).toHaveBeenCalledWith(expect.any(Date));
    });
  });

  it('checks for outdated scores once, after the schedulers', async () => {
    const { worker, pipelineQueue, pipeline } = build();

    await worker.registerSchedules();

    expect(pipeline.fanOutOutdatedScores).toHaveBeenCalledTimes(1);
    expect(
      pipeline.fanOutOutdatedScores.mock.invocationCallOrder[0],
    ).toBeGreaterThan(
      Math.max(...pipelineQueue.upsertJobScheduler.mock.invocationCallOrder),
    );
  });

  it('starts even when the outdated score check fails', async () => {
    const { worker, pipeline } = build();
    pipeline.fanOutOutdatedScores.mockRejectedValue(new Error('redis down'));

    await expect(worker.registerSchedules()).resolves.toBeUndefined();
  });

  it('schedules the store canary an hour before the daily run', async () => {
    const { worker, pipelineQueue } = build();

    await worker.registerSchedules();

    expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
      'store-canary',
      { pattern: '0 2,8,14,20 * * *', tz: 'UTC' },
      { name: JOBS.STORE_CANARY },
    );
  });

  it('removes the canary scheduler when its pattern is emptied', async () => {
    const { worker, pipelineQueue } = build(false, '');

    await worker.registerSchedules();

    expect(
      pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
    ).not.toContain('store-canary');
    expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
      'store-canary',
    );
  });

  describe('the store report sync', () => {
    it('schedules store reports when store connections are on', async () => {
      const { worker, pipelineQueue, storeReports } = build();
      storeReports.enabled = true;

      await worker.registerSchedules();

      expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
        'store-reports',
        { pattern: 'value:CRON_STORE_REPORTS', tz: 'UTC' },
        { name: JOBS.STORE_REPORTS },
      );
      expect(pipelineQueue.removeJobScheduler).not.toHaveBeenCalledWith(
        'store-reports',
      );
    });

    it('removes the scheduler when store connections are off', async () => {
      const { worker, pipelineQueue } = build();

      await worker.registerSchedules();

      expect(
        pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
      ).not.toContain('store-reports');
      expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
        'store-reports',
      );
    });

    it('dispatches the store reports job to the fan out', async () => {
      const { worker, storeReports } = build();

      await worker.process(job(JOBS.STORE_REPORTS));

      expect(storeReports.run).toHaveBeenCalledTimes(1);
    });
  });

  describe('the weekly localization sweep', () => {
    it('schedules the sweep with its pattern in utc', async () => {
      const { worker, pipelineQueue } = build();

      await worker.registerSchedules();

      expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
        'localization-sweep',
        { pattern: '0 7 * * 1', tz: 'UTC' },
        { name: JOBS.LOCALIZATION_SWEEP },
      );
    });

    it('removes the sweep scheduler when its pattern is emptied', async () => {
      const { worker, pipelineQueue } = build(
        false,
        '0 2,8,14,20 * * *',
        false,
        false,
        '17 * * * *',
        '',
      );

      await worker.registerSchedules();

      expect(
        pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
      ).not.toContain('localization-sweep');
      expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
        'localization-sweep',
      );
    });

    it('runs the sweep across tenants for its job', async () => {
      const { worker, sweep } = build();
      const crossTenant = jest.spyOn(
        CrossTenantAccess.prototype,
        'becauseThisWorkIsNotOwnedByOneWorkspace',
      );

      try {
        await worker.process(job(JOBS.LOCALIZATION_SWEEP));

        expect(sweep.run).toHaveBeenCalledTimes(1);
        expect(crossTenant).toHaveBeenCalledTimes(1);
      } finally {
        crossTenant.mockRestore();
      }
    });
  });

  describe('the weekly keyword discovery', () => {
    it('schedules the discovery with its pattern in utc', async () => {
      const { worker, pipelineQueue } = build();

      await worker.registerSchedules();

      expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
        'keyword-discovery',
        { pattern: '30 7 * * 1', tz: 'UTC' },
        { name: JOBS.KEYWORD_DISCOVERY },
      );
    });

    it('removes the discovery scheduler when its pattern is emptied', async () => {
      const { worker, pipelineQueue } = build(
        false,
        '0 2,8,14,20 * * *',
        false,
        false,
        '17 * * * *',
        '0 7 * * 1',
        '',
      );

      await worker.registerSchedules();

      expect(
        pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
      ).not.toContain('keyword-discovery');
      expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
        'keyword-discovery',
      );
    });

    it('runs the discovery sweep once for its job and logs what it queued', async () => {
      const { worker, discoverySweep } = build();
      const log = jest.spyOn(Logger.prototype, 'log');

      try {
        await worker.process(job(JOBS.KEYWORD_DISCOVERY));

        expect(discoverySweep.run).toHaveBeenCalledTimes(1);
        expect(log).toHaveBeenCalledWith('keyword discovery {"queued":40}');
      } finally {
        log.mockRestore();
      }
    });
  });

  describe('the nightly store index', () => {
    it('schedules the store index with its pattern in utc', async () => {
      const { worker, pipelineQueue } = build();

      await worker.registerSchedules();

      expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
        'store-index',
        { pattern: '30 0 * * *', tz: 'UTC' },
        { name: JOBS.STORE_INDEX },
      );
    });

    it('removes the store index scheduler when its pattern is emptied', async () => {
      const { worker, pipelineQueue } = build(
        false,
        '0 2,8,14,20 * * *',
        false,
        false,
        '17 * * * *',
        '0 7 * * 1',
        '30 7 * * 1',
        '',
      );

      await worker.registerSchedules();

      expect(
        pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
      ).not.toContain('store-index');
      expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
        'store-index',
      );
    });

    it('records the closed days for its job and logs what it wrote', async () => {
      const { worker, storeIndex } = build();
      const log = jest.spyOn(Logger.prototype, 'log');

      try {
        await worker.process(job(JOBS.STORE_INDEX));

        expect(storeIndex.recordClosedDays).toHaveBeenCalledTimes(1);
        expect(storeIndex.recordClosedDays).toHaveBeenCalledWith(
          expect.any(Date),
        );
        expect(log).toHaveBeenCalledWith(
          'store index {"days":1,"rows":2,"scored":2}',
        );
      } finally {
        log.mockRestore();
      }
    });
  });

  it('probes the stores when the canary job runs', async () => {
    const { worker, storeCanary } = build();

    await worker.process(job(JOBS.STORE_CANARY));

    expect(storeCanary.run).toHaveBeenCalledTimes(1);
  });

  it('schedules no status poll while no status url is configured', async () => {
    const { worker, pipelineQueue } = build();

    await worker.registerSchedules();

    expect(
      pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
    ).not.toContain('store-status');
    expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
      'store-status',
    );
  });

  it('schedules the status poll once a status url is configured', async () => {
    const { worker, pipelineQueue } = build(false, '0 2 * * *', true);

    await worker.registerSchedules();

    expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
      'store-status',
      { pattern: '17 * * * *', tz: 'UTC' },
      { name: JOBS.STORE_STATUS },
    );
  });

  it('removes the status poll when its pattern is emptied although a status url is configured', async () => {
    const { worker, pipelineQueue } = build(
      false,
      '0 2 * * *',
      true,
      false,
      '',
    );

    await worker.registerSchedules();

    expect(
      pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
    ).not.toContain('store-status');
    expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith(
      'store-status',
    );
  });

  it('reports an exhausted job to error tracking rather than throwing', () => {
    const { worker, tracking } = build();

    worker.onFailed(
      { name: JOBS.STORE_CANARY, queueName: 'pipeline', finishedOn: 1 } as Job,
      new Error('canary failed'),
    );

    expect(tracking.capture).toHaveBeenCalledTimes(1);
  });

  it('polls the published status when the status job runs', async () => {
    const { worker, publishedStatus } = build(false, '0 2 * * *', true);

    await worker.process(job(JOBS.STORE_STATUS));

    expect(publishedStatus.run).toHaveBeenCalledTimes(1);
  });

  it('schedules no pool sync while no proxy provider is configured', async () => {
    const { worker, pipelineQueue } = build();

    await worker.registerSchedules();

    expect(
      pipelineQueue.upsertJobScheduler.mock.calls.map(([key]) => key),
    ).not.toContain('proxy-sync');
    expect(pipelineQueue.removeJobScheduler).toHaveBeenCalledWith('proxy-sync');
  });

  it('schedules the pool sync once a proxy provider is configured', async () => {
    const { worker, pipelineQueue } = build(true);

    await worker.registerSchedules();

    expect(pipelineQueue.upsertJobScheduler).toHaveBeenCalledWith(
      'proxy-sync',
      { pattern: '0 2 * * *', tz: 'UTC' },
      { name: JOBS.PROXY_SYNC },
    );
  });

  it('runs pool maintenance when the sync job runs', async () => {
    const { worker, proxyPool } = build(true);

    await worker.process(job(JOBS.PROXY_SYNC));

    expect(proxyPool.run).toHaveBeenCalledTimes(1);
  });

  it('lets the daily scheduler branch only add the flow', async () => {
    const { worker, dailyRunner, alertsQueue } = build();

    await worker.process(job(JOBS.DAILY, {}, 'repeat:daily:1'));

    expect(dailyRunner.run).toHaveBeenCalledTimes(1);
    expect(dailyRunner.run).toHaveBeenCalledWith('repeat:daily:1');
    expect(alertsQueue.add).not.toHaveBeenCalled();
    expect(completions(dailyRunner)).toBe(0);
  });

  it('queues the flush and records completion only in the finalizer branch', async () => {
    const { worker, pipeline, alertsQueue, dailyRunner } = build();

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(pipeline.fanOutDaily).not.toHaveBeenCalled();
    expect(alertsQueue.add.mock.calls).toEqual([
      [JOBS.FLUSH_ALERTS, {}, ALERT_DELIVERY_JOB_OPTIONS],
    ]);
    expect(dailyRunner.complete).toHaveBeenCalledWith(
      payload.date,
      expect.objectContaining({ name: JOBS.DAILY_COMPLETE }),
    );
    expect(alertsQueue.add.mock.invocationCallOrder[0]).toBeLessThan(
      dailyRunner.complete.mock.invocationCallOrder[0],
    );
  });

  it('does not fan out or write completion when the flush cannot be queued', async () => {
    const { worker, pipeline, alertsQueue, dailyRunner } = build();
    alertsQueue.add.mockRejectedValueOnce(new Error('queue unavailable'));

    await expect(
      worker.process(job(JOBS.DAILY_COMPLETE, payload)),
    ).rejects.toThrow('queue unavailable');

    expect(pipeline.fanOutDaily).not.toHaveBeenCalled();
    expect(completions(dailyRunner)).toBe(0);
  });

  it('retries finalization after a completion timestamp failure', async () => {
    const { worker, pipeline, alertsQueue, dailyRunner } = build();
    dailyRunner.complete.mockRejectedValueOnce(
      new Error('database write failed'),
    );
    const finalizer = job(JOBS.DAILY_COMPLETE, payload);

    await expect(worker.process(finalizer)).rejects.toThrow(
      'database write failed',
    );
    await expect(worker.process(finalizer)).resolves.toBeUndefined();

    expect(alertsQueue.add).toHaveBeenCalledTimes(2);
    expect(completions(dailyRunner)).toBe(2);
    expect(pipeline.fanOutDaily).not.toHaveBeenCalled();
  });

  it('preserves the scoring, retention, digest and audit branches', async () => {
    const { worker, pipeline, retention, digest, audit } = build();

    await worker.process(job(JOBS.SCORING));
    await worker.process(job(JOBS.RETENTION));
    await worker.process(job(JOBS.DIGEST));
    await worker.process(job(JOBS.AUDIT_SNAPSHOT));

    expect(pipeline.fanOutScoring).toHaveBeenCalledTimes(1);
    expect(retention.prune).toHaveBeenCalledTimes(1);
    expect(digest.run).toHaveBeenCalledTimes(1);
    expect(audit.snapshotAll).toHaveBeenCalledTimes(1);
  });

  it('erases workspaces past their deletion grace period before pruning', async () => {
    const { worker, retention, deletion } = build();

    await worker.process(job(JOBS.RETENTION));

    expect(deletion.eraseDue).toHaveBeenCalledTimes(1);
    expect(deletion.eraseDue.mock.invocationCallOrder[0]).toBeLessThan(
      retention.prune.mock.invocationCallOrder[0],
    );
  });

  it('runs the interactive job only for the workspace that queued it', async () => {
    const { worker, actions, alertsQueue, client, dailyRunner } = build();

    await worker.process(job(JOBS.ACTIONS, { workspaceId: 'ws_two' }));

    expect(actions.generateForWorkspace).toHaveBeenCalledTimes(1);
    expect(actions.generateForWorkspace).toHaveBeenCalledWith(budget);
    expect(alertsQueue.add).not.toHaveBeenCalled();
    expect(completions(dailyRunner)).toBe(0);
    expect(client.set).toHaveBeenCalledWith(
      actionsSuppressedKey('ws_two'),
      '4',
    );
    expect(client.set).toHaveBeenCalledWith(
      actionsGeneratedKey('ws_two'),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    );
  });

  it('refuses an interactive action job that carries no workspace', async () => {
    const { worker, actions } = build();

    await expect(worker.process(job(JOBS.ACTIONS))).rejects.toThrow(
      'carries no workspaceId',
    );
    expect(actions.generateForWorkspace).not.toHaveBeenCalled();
  });

  it('keys the suppression counter per workspace on the scheduled run', async () => {
    const { worker, actions, client } = build();

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(actions.generateForWorkspace).toHaveBeenCalledTimes(
      WORKSPACES.length,
    );
    for (const workspaceId of WORKSPACES) {
      expect(client.set).toHaveBeenCalledWith(
        actionsSuppressedKey(workspaceId),
        '4',
      );
      expect(client.set).toHaveBeenCalledWith(
        actionsGeneratedKey(workspaceId),
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      );
    }
  });

  it('runs the nightly actions only for the workspaces the daily run collects for', async () => {
    const { worker, actions, client } = build();

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(actions.generateForWorkspace).toHaveBeenCalledTimes(
      WORKSPACES.length,
    );
    expect(client.set).not.toHaveBeenCalledWith(
      actionsGeneratedKey('ws_not_collected'),
      expect.any(String),
    );
  });

  it('completes the day when the workspaces to visit cannot be read', async () => {
    const { worker, activeWorkspaces, actions, dailyRunner } = build();
    activeWorkspaces.forDailyRun.mockRejectedValueOnce(new Error('no roster'));
    jest.spyOn(Logger.prototype, 'error').mockImplementation();

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(actions.generateForWorkspace).not.toHaveBeenCalled();
    expect(completions(dailyRunner)).toBe(1);
  });

  it('finishes the day without a workspace that ended an earlier attempt', async () => {
    const { worker, actions, alertsQueue, dailyRunner, marks, tracking } =
      build();
    jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    marks.set.mockImplementation((mark: string) =>
      Promise.resolve(mark.endsWith(':ws_one') ? 'an earlier process' : null),
    );

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(actions.generateForWorkspace).toHaveBeenCalledTimes(1);
    expect(tracking.capture).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'InterruptedActionRunError' }),
    );
    expect(alertsQueue.add).toHaveBeenCalledWith(
      JOBS.FLUSH_ALERTS,
      expect.anything(),
      expect.anything(),
    );
    expect(completions(dailyRunner)).toBe(1);
  });

  it('never skips a run a person asked for', async () => {
    const { worker, actions, marks } = build();
    marks.set.mockResolvedValue('an earlier process');

    await worker.process(job(JOBS.ACTIONS, { workspaceId: 'ws_one' }));

    expect(actions.generateForWorkspace).toHaveBeenCalledTimes(1);
    expect(marks.set).not.toHaveBeenCalled();
  });

  it('generates actions before the flush so new ones ride the same report', async () => {
    const { worker, actions, alertsQueue } = build();

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(
      actions.generateForWorkspace.mock.invocationCallOrder[0],
    ).toBeLessThan(alertsQueue.add.mock.invocationCallOrder[0]);
  });

  it('generates the actions before it marks the day complete', async () => {
    const { worker, actions, dailyRunner } = build();

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(
      Math.max(...actions.generateForWorkspace.mock.invocationCallOrder),
    ).toBeLessThan(dailyRunner.complete.mock.invocationCallOrder[0]);
  });

  it('never lets a failing generator hold alert delivery hostage', async () => {
    const { worker, actions, alertsQueue, dailyRunner } = build();
    actions.generateForWorkspace.mockRejectedValueOnce(
      new Error('detector exploded'),
    );

    await expect(
      worker.process(job(JOBS.DAILY_COMPLETE, payload)),
    ).resolves.toBeUndefined();

    expect(alertsQueue.add).toHaveBeenCalledTimes(1);
    expect(completions(dailyRunner)).toBe(1);
  });

  it('never lets a failing budget estimate hold alert delivery hostage', async () => {
    const { worker, pipeline, actions, alertsQueue } = build();
    pipeline.estimateDailyBudget.mockRejectedValue(new Error('no redis'));

    await expect(
      worker.process(job(JOBS.DAILY_COMPLETE, payload)),
    ).resolves.toBeUndefined();

    expect(actions.generateForWorkspace).not.toHaveBeenCalled();
    expect(alertsQueue.add).toHaveBeenCalledTimes(1);
  });

  it('keeps generating for later workspaces after one of them fails', async () => {
    const { worker, actions, alertsQueue } = build();
    actions.generateForWorkspace.mockRejectedValueOnce(
      new Error('detector exploded'),
    );

    await expect(
      worker.process(job(JOBS.DAILY_COMPLETE, payload)),
    ).resolves.toBeUndefined();

    expect(actions.generateForWorkspace).toHaveBeenCalledTimes(
      WORKSPACES.length,
    );
    expect(alertsQueue.add).toHaveBeenCalledTimes(1);
  });

  it('reports the generation counts in the completion log line', async () => {
    const { worker } = build();
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('"actionsOpened":4'),
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('"actionsResolved":6'),
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('"actionsSuppressed":8'),
    );
    log.mockRestore();
  });

  it('reports null counts when generation failed', async () => {
    const { worker, actions } = build();
    actions.generateForWorkspace.mockRejectedValueOnce(new Error('boom'));
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('"actionsOpened":null'),
    );
  });

  it.each([
    [
      'action generation failed',
      'workspace ws_one failed to generate its actions: statement stopped',
      ({ actions }: ReturnType<typeof build>) =>
        actions.generateForWorkspace.mockRejectedValueOnce(
          new Error('statement stopped'),
        ),
    ],
    [
      'workspace ws_one failed',
      'statement stopped',
      ({ actions }: ReturnType<typeof build>) =>
        actions.generateForWorkspace.mockRejectedValueOnce(
          new Error('statement stopped'),
        ),
    ],
    [
      'default alerts failed',
      'statement stopped',
      ({ defaultAlerts }: ReturnType<typeof build>) =>
        defaultAlerts.run.mockRejectedValueOnce(new Error('statement stopped')),
    ],
  ])('logs %s with its error', async (line, message, breakStep) => {
    const built = build();
    breakStep(built);
    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();

    await built.worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(error).toHaveBeenCalledWith(
      line,
      expect.objectContaining({ message }),
    );
  });

  describe('recording the action run in redis', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('completes the run when redis refuses the run keys', async () => {
      const { worker, client, dailyRunner } = build();
      client.set.mockRejectedValue(new Error('redis down'));
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      await expect(
        worker.process(job(JOBS.DAILY_COMPLETE, payload)),
      ).resolves.toBeUndefined();

      for (const workspaceId of WORKSPACES) {
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining(workspaceId),
          expect.any(Error),
        );
      }
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('"actionsOpened":4'),
      );
      expect(completions(dailyRunner)).toBe(1);
    });

    it('finishes an action run when the redis client cannot be reached', async () => {
      const { worker, pipelineQueue } = build();
      pipelineQueue.getBackend = () => ({
        client: Promise.reject(new Error('redis down')),
      });
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await expect(
        worker.process(job(JOBS.ACTIONS, { workspaceId: 'ws_two' })),
      ).resolves.toBeUndefined();
    });
  });

  it('rejects an unknown pipeline job', async () => {
    const { worker } = build();

    await expect(worker.process(job('unknown'))).rejects.toThrow(
      'Unknown pipeline job unknown',
    );
  });

  it('only warns when the hold of a daily run expires', async () => {
    const { worker, activeWorkspaces, alertsQueue, dailyRunner } = build();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    spyOnHeapLog();

    await worker.process(job(JOBS.DAILY_HOLD, {}, 'daily-hold~2026-07-27'));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'daily-hold~2026-07-27 expired, so the day completes with the jobs that were queued',
    );
    expect(activeWorkspaces.forDailyRun).not.toHaveBeenCalled();
    expect(alertsQueue.add).not.toHaveBeenCalled();
    expect(dailyRunner.complete).not.toHaveBeenCalled();
  });

  it('turns the essential alerts on before the flush', async () => {
    const { worker, alertsQueue, defaultAlerts } = build();

    await worker.process(job(JOBS.DAILY_COMPLETE, payload));

    expect(defaultAlerts.run).toHaveBeenCalledWith(payload.date);
    expect(defaultAlerts.run.mock.invocationCallOrder[0]).toBeLessThan(
      alertsQueue.add.mock.invocationCallOrder[0],
    );
  });

  it('logs a failure of the essential alerts and still flushes', async () => {
    const { worker, alertsQueue, defaultAlerts } = build();
    defaultAlerts.run.mockRejectedValue(new Error('defaults down'));

    await expect(
      worker.process(job(JOBS.DAILY_COMPLETE, payload)),
    ).resolves.toBeUndefined();
    expect(alertsQueue.add).toHaveBeenCalledTimes(1);
  });
});
