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
  ActionsGenerator,
  emptyActionRun,
  mergeActionRuns,
} from '../actions/actions.generator';
import { messageOf } from '../actions/action-context';
import { ActionsNotifier } from '../actions/actions.notifier';
import { AlertFlushService } from '../alerts/alert-flush.service';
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
import { DailyBudgetService } from './daily-budget.service';
import { AlertDeadline } from './alert-deadline';
import { DailyRunner } from './daily-runner';
import {
  DefaultAlertsRun,
  type DefaultAlertsTally,
} from './default-alerts-run';
import { DigestDispatcher } from './digest.dispatcher';
import { reportJobFailure } from './job-failure';
import { requireJobScope } from './job-workspace';
import {
  actionsGeneratedKey,
  actionsSuppressedKey,
  DailyCompletePayload,
  JOBS,
  QUEUES,
} from './jobs.types';
import { PipelineSchedules } from './pipeline-schedules';
import { PipelineService } from './pipeline.service';
import { reportQueueError } from './queue-error-reporter';
import { registerInBackground } from './schedule-registration';
import { AccountDeletionService } from '../account/account-deletion.service';
import { KeywordDiscoverySweep } from './keyword-discovery-sweep.service';
import { LocalizationSweep } from './localization-sweep.service';
import { RetentionService } from './retention.service';
import { StoreReportFanOut } from './store-report-fanout';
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
    private readonly pipeline: PipelineService,
    private readonly budget: DailyBudgetService,
    private readonly retention: RetentionService,
    private readonly deletion: AccountDeletionService,
    private readonly digest: DigestDispatcher,
    private readonly audit: AuditService,
    private readonly alertFlush: AlertFlushService,
    private readonly actions: ActionsGenerator,
    private readonly actionsNotifier: ActionsNotifier,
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
    private readonly alertDeadline: AlertDeadline,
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
  }

  async recheckSchedules(): Promise<void> {
    await this.schedules.restore();
    await this.dailyRunner.catchUp();
  }

  async process(job: Job): Promise<void> {
    await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      'the scheduled pipeline spans every workspace before scoping to each',
      () => this.dispatch(job),
    );
  }

  private async dispatch(job: Job): Promise<void> {
    if (job.name === JOBS.DAILY) {
      await this.dailyRunner.run(job.id ?? job.name);
      return;
    }
    if (job.name === JOBS.ACTIONS) {
      await this.workspace.runScope(requireJobScope(job), () =>
        this.runActionsForWorkspace(),
      );
      return;
    }
    if (job.name === JOBS.DAILY_COMPLETE) {
      const targets = job.data as DailyCompletePayload;
      const actions = await this.generateActions();
      const defaults = await this.createDefaultAlerts(targets.date);
      const result = await this.alertFlush.flushEveryWorkspace();
      await this.dailyRunner.complete(targets.date, job);
      this.logger.log(
        `daily pipeline complete ${JSON.stringify({
          date: targets.date,
          apps: targets.apps,
          keywords: targets.keywords,
          categories: targets.categories,
          reviews: targets.reviews,
          flushed: result.flushed,
          channels: result.channels,
          notifications: result.notifications,
          actionsOpened: actions?.opened ?? null,
          actionsResolved: actions?.resolved ?? null,
          actionsVerified: actions?.verified ?? null,
          actionsSuppressed: actions?.suppressedByCap ?? null,
          defaultAlerts: defaults,
        })}`,
      );
      return;
    }
    if (job.name === JOBS.ALERT_DEADLINE) {
      await this.alertDeadline.enforce(job);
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

  private async runActions(): Promise<ActionGenerationResult> {
    const { results, failures } = await this.fanOut.eachOf(
      await this.activeWorkspaces.forDailyRun(),
      () => this.runActionsForWorkspace(),
    );
    const merged = results.reduce(mergeActionRuns, emptyActionRun());
    const failure = workspaceFailure(
      failures,
      'failed to generate its actions',
    );
    if (failure) throw failure;
    return merged;
  }

  private async runActionsForWorkspace(): Promise<ActionGenerationResult> {
    const workspaceId = this.workspace.require('an action run');
    const budget = await this.budget.estimate();
    const result = await this.actions.generateForWorkspace(budget);
    try {
      await this.actionsNotifier.notify(result.openedActions);
    } finally {
      await this.recordActionRun(workspaceId, result);
    }
    return result;
  }

  private async recordActionRun(
    workspaceId: string,
    result: ActionGenerationResult,
  ): Promise<void> {
    try {
      const client = await this.pipelineQueue.getBackend().client;
      await client.set(
        actionsSuppressedKey(workspaceId),
        String(result.suppressedByCap),
      );
      await client.set(
        actionsGeneratedKey(workspaceId),
        new Date().toISOString(),
      );
    } catch (error) {
      this.logger.warn(
        `could not record the action run of ${workspaceId}: ${messageOf(error)}`,
      );
    }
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

  private async generateActions(): Promise<ActionGenerationResult | null> {
    try {
      return await this.runActions();
    } catch (error) {
      this.logger.error('action generation failed', error);
      return null;
    }
  }
}
