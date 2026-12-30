import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import {
  ActionGenerationResult,
  emptyActionRun,
  mergeActionRuns,
} from '../actions/actions.generator';
import { ALERT_DELIVERY_JOB_OPTIONS } from '../alerts/alert-delivery-flow';
import { AuditService } from '../audit/audit.service';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import {
  WorkspaceFanOut,
  workspaceFailure,
} from '../common/tenancy/workspace-fanout';
import { ErrorTracking } from '../observability/error-tracking.service';
import { PublishedStatusService } from '../store-providers/canary/published-status.service';
import { StoreCanaryService } from '../store-providers/canary/store-canary.service';
import { RedisOutageLog } from '../redis/redis-outage-log';
import { ApplePopularitySync } from '../scoring/apple-popularity.sync';
import { ProxyPoolMaintenance } from '../store-providers/egress/proxy-pool.maintenance';
import { ActiveWorkspaces } from './active-workspaces';
import { DailyRunner } from './daily-runner';
import {
  DefaultAlertsRun,
  type DefaultAlertsTally,
} from './default-alerts-run';
import { DigestDispatcher } from './digest.dispatcher';
import { heapNow, heapReport } from './heap-use';
import { reportJobFailure } from './job-failure';
import { requireJobScope } from './job-workspace';
import { DailyCompletePayload, JOBS, QUEUES } from './jobs.types';
import { PipelineSchedules } from './pipeline-schedules';
import { PipelineService } from './pipeline.service';
import { reportQueueError } from './queue-error-reporter';
import { registerInBackground } from './schedule-registration';
import { AccountDeletionService } from '../account/account-deletion.service';
import { KeywordDiscoverySweep } from './keyword-discovery-sweep.service';
import { LocalizationSweep } from './localization-sweep.service';
import { RetentionService } from './retention.service';
import { ScheduledActionRun } from './scheduled-action-run';
import { StatisticsRefresh } from './statistics-refresh.service';
import { StoreReportFanOut } from './store-report-fanout';
import { WorkspaceActionRun } from './workspace-action-run';
import { StoreIndexService } from '../store-index/store-index.service';

@Processor(QUEUES.PIPELINE)
export class PipelineWorker
  extends WorkerHost
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PipelineWorker.name);
  private readonly recheck = new AbortController();
  private registration: Promise<void> = Promise.resolve();

  constructor(
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
    @InjectQueue(QUEUES.ALERTS) private readonly alertsQueue: Queue,
    private readonly pipeline: PipelineService,
    private readonly retention: RetentionService,
    private readonly deletion: AccountDeletionService,
    private readonly digest: DigestDispatcher,
    private readonly audit: AuditService,
    private readonly actionRun: WorkspaceActionRun,
    private readonly scheduledActions: ScheduledActionRun,
    private readonly crossTenant: CrossTenantAccess,
    private readonly workspace: WorkspaceContext,
    private readonly fanOut: WorkspaceFanOut,
    private readonly activeWorkspaces: ActiveWorkspaces,
    private readonly proxyPool: ProxyPoolMaintenance,
    private readonly storeCanary: StoreCanaryService,
    private readonly publishedStatus: PublishedStatusService,
    private readonly tracking: ErrorTracking,
    private readonly popularity: ApplePopularitySync,
    private readonly outage: RedisOutageLog,
    private readonly sweep: LocalizationSweep,
    private readonly storeReports: StoreReportFanOut,
    private readonly defaultAlerts: DefaultAlertsRun,
    private readonly discoverySweep: KeywordDiscoverySweep,
    private readonly schedules: PipelineSchedules,
    private readonly storeIndex: StoreIndexService,
    private readonly dailyRunner: DailyRunner,
    private readonly statistics: StatisticsRefresh,
  ) {
    super();
  }

  onModuleInit(): void {
    this.registration = registerInBackground(
      this.pipelineQueue,
      () => this.registerSchedules(),
      (error) => reportQueueError(error, this.outage, this.logger),
      { run: () => this.recheckSchedules(), signal: this.recheck.signal },
    );
  }

  onModuleDestroy(): void {
    this.recheck.abort();
  }

  schedulesRegistered(): Promise<void> {
    return this.registration;
  }

  async registerSchedules(): Promise<void> {
    await this.schedules.register();
    await this.dailyRunner.catchUp();
    await this.statistics.refresh();
  }

  async recheckSchedules(): Promise<void> {
    await this.schedules.restore();
    await this.dailyRunner.catchUp();
    await this.statistics.refresh();
  }

  async process(job: Job): Promise<void> {
    const startedAt = Date.now();
    try {
      await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        'the scheduled pipeline spans every workspace before scoping to each',
        () => this.dispatch(job),
      );
    } finally {
      const { level, message } = heapReport(
        job,
        Date.now() - startedAt,
        heapNow(),
      );
      this.logger[level](message);
    }
  }

  private async dispatch(job: Job): Promise<void> {
    if (job.name === JOBS.DAILY) {
      await this.dailyRunner.run(job.id ?? job.name);
      return;
    }
    if (job.name === JOBS.ACTIONS) {
      await this.workspace.runScope(requireJobScope(job), () =>
        this.actionRun.run(),
      );
      return;
    }
    if (job.name === JOBS.DAILY_COMPLETE) {
      const targets = job.data as DailyCompletePayload;
      const actions = await this.generateActions(targets.date);
      const defaults = await this.createDefaultAlerts(targets.date);
      await this.alertsQueue.add(
        JOBS.FLUSH_ALERTS,
        {},
        ALERT_DELIVERY_JOB_OPTIONS,
      );
      await this.dailyRunner.complete(targets.date, job);
      this.logger.log(
        `daily pipeline complete ${JSON.stringify({
          date: targets.date,
          apps: targets.apps,
          keywords: targets.keywords,
          categories: targets.categories,
          reviews: targets.reviews,
          actionsOpened: actions?.opened ?? null,
          actionsResolved: actions?.resolved ?? null,
          actionsVerified: actions?.verified ?? null,
          actionsSuppressed: actions?.suppressedByCap ?? null,
          defaultAlerts: defaults,
        })}`,
      );
      return;
    }
    if (job.name === JOBS.DAILY_HOLD) {
      this.logger.warn(
        `${job.id} expired, so the day completes with the jobs that were queued`,
      );
      return;
    }
    if (job.name === JOBS.SCORING) {
      await this.pipeline.fanOutScoring();
      return;
    }
    if (job.name === JOBS.APPLE_POPULARITY) {
      const synced = await this.popularity.run(new Date());
      this.logger.log(`apple search popularity ${JSON.stringify(synced)}`);
      return;
    }
    if (job.name === JOBS.RETENTION) {
      await this.deletion.eraseDue();
      await this.retention.prune();
      return;
    }
    if (job.name === JOBS.DIGEST) {
      await this.digest.run();
      return;
    }
    if (job.name === JOBS.AUDIT_SNAPSHOT) {
      await this.audit.snapshotAll();
      return;
    }
    if (job.name === JOBS.PROXY_SYNC) {
      await this.proxyPool.run();
      return;
    }
    if (job.name === JOBS.STORE_CANARY) {
      await this.storeCanary.run();
      return;
    }
    if (job.name === JOBS.STORE_STATUS) {
      await this.publishedStatus.run();
      return;
    }
    if (job.name === JOBS.STORE_REPORTS) {
      const queued = await this.storeReports.run();
      this.logger.log(`store report sync ${JSON.stringify({ queued })}`);
      return;
    }
    if (job.name === JOBS.LOCALIZATION_SWEEP) {
      const queued = await this.sweep.run();
      this.logger.log(`localization sweep ${JSON.stringify({ queued })}`);
      return;
    }
    if (job.name === JOBS.KEYWORD_DISCOVERY) {
      const queued = await this.discoverySweep.run();
      this.logger.log(`keyword discovery ${JSON.stringify({ queued })}`);
      return;
    }
    if (job.name === JOBS.STORE_INDEX) {
      const recorded = await this.storeIndex.recordClosedDays(new Date());
      this.logger.log(`store index ${JSON.stringify(recorded)}`);
      return;
    }
    throw new Error(`Unknown pipeline job ${job.name}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    reportJobFailure(this.tracking, job, error);
  }

  private async runActions(date: string): Promise<ActionGenerationResult> {
    const { results, failures } = await this.fanOut.eachOf(
      await this.activeWorkspaces.forDailyRun(),
      () => this.scheduledActions.run(date),
    );
    const merged = results.reduce(mergeActionRuns, emptyActionRun());
    const failure = workspaceFailure(
      failures,
      'failed to generate its actions',
    );
    if (failure) throw failure;
    return merged;
  }

  private async createDefaultAlerts(
    date: string,
  ): Promise<DefaultAlertsTally | null> {
    try {
      return await this.defaultAlerts.run(date);
    } catch (error) {
      this.logger.error('default alerts failed', error);
      return null;
    }
  }

  private async generateActions(
    date: string,
  ): Promise<ActionGenerationResult | null> {
    try {
      return await this.runActions(date);
    } catch (error) {
      this.logger.error('action generation failed', error);
      return null;
    }
  }
}
