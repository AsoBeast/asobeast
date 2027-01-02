import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule, type RegisterFlowProducerOptions } from '@nestjs/bullmq';
import type { QueueOptions } from 'bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscoveryModule } from '@nestjs/core';
import { ActionsEngineModule } from '../actions/actions-engine.module';
import { AlertsModule } from '../alerts/alerts.module';
import { AlertsWorker } from '../alerts/alerts.worker';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AccountModule } from '../account/account.module';
import { AppsModule } from '../apps/apps.module';
import { AuditModule } from '../audit/audit.module';
import { ADMIN_QUEUES_ROUTE, requireAdminAccess } from '../auth/admin-access';
import { CategoryRanksModule } from '../category-ranks/category-ranks.module';
import { ChangesModule } from '../changes/changes.module';
import { ChartsModule } from '../charts/charts.module';
import { Env } from '../config/env';
import { redisConnection } from '../redis/redis-connection';
import { KeywordDiscoveryModule } from '../keyword-discovery/keyword-discovery.module';
import { KeywordInspectionsModule } from '../keyword-inspections/keyword-inspections.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { RankingsModule } from '../rankings/rankings.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { ScoringModule } from '../scoring/scoring.module';
import { ProxyPoolModule } from '../store-providers/egress/proxy-pool.module';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { AppStoreWorker } from './app-store.worker';
import { DigestDispatcher } from './digest.dispatcher';
import { GplayWorker } from './gplay.worker';
import { ActiveWorkspaces } from './active-workspaces';
import { CheckedToday } from './checked-today';
import { AlertDeadline } from './alert-deadline';
import { DefaultAlertsRun } from './default-alerts-run';
import { KeywordDiscoverySweep } from './keyword-discovery-sweep.service';
import { LocalizationSweep } from './localization-sweep.service';
import { StatisticsRefresh } from './statistics-refresh.service';
import { StoreReportFanOut } from './store-report-fanout';
import { StoreConnectModule } from '../store-connect/store-connect.module';
import { StoreIndexModule } from '../store-index/store-index.module';
import { JobTargetCountry } from './job-target-country';
import { OverLimitRegistry } from './over-limit.registry';
import {
  BudgetController,
  CapacityController,
  JobsController,
} from './jobs.controller';
import { CapacityService } from './capacity.service';
import { DailyBudgetService } from './daily-budget.service';
import { DailyCategoryBuckets } from './daily-category-buckets.service';
import { DailyCapacity } from './daily-capacity.service';
import { DailyTargetsCollector } from './daily-targets.service';
import { FirstRunStatusService } from './first-run-status.service';
import { AppRunStatusService } from './app-run-status.service';
import { FLOW_PRODUCERS, QUEUES } from './jobs.types';
import { PipelineService } from './pipeline.service';
import { CollectedWorkspaceReports } from './collected-workspace-reports';
import { DailyRunLedger } from './daily-run-ledger';
import { DailyFlow } from './daily-flow';
import { DailyRunner } from './daily-runner';
import { PreLedgerRun } from './pre-ledger-run';
import { PipelineSchedules } from './pipeline-schedules';
import { PipelineWorker } from './pipeline.worker';
import { ScheduledActionRun } from './scheduled-action-run';
import { WorkspaceActionRun } from './workspace-action-run';
import { QueueErrorReporter } from './queue-error-reporter';
import { RetentionService } from './retention.service';
import { RunStatusService } from './run-status.service';
import { RunTrigger } from './run-trigger';
import { QueueShutdown } from './queue-shutdown';
import { HttpDrain } from './http-drain';
import { ScoringController } from './scoring.controller';
import { StoreHealthService } from './store-health.service';
import { StoreJobsHandler } from './store-jobs.handler';
import { JOB_OPTIONS } from './job-options';

const bullBoardModules: DynamicModule[] =
  (process.env.BULL_BOARD_ENABLED ?? 'true') === 'false'
    ? []
    : [
        BullBoardModule.forRoot({
          route: ADMIN_QUEUES_ROUTE,
          adapter: ExpressAdapter,
          middleware: requireAdminAccess,
        }),
        BullBoardModule.forFeature(
          { name: QUEUES.PIPELINE, adapter: BullMQAdapter },
          { name: QUEUES.APP_STORE, adapter: BullMQAdapter },
          { name: QUEUES.GPLAY, adapter: BullMQAdapter },
          { name: QUEUES.ALERTS, adapter: BullMQAdapter },
          { name: QUEUES.BILLING, adapter: BullMQAdapter },
          { name: QUEUES.AI, adapter: BullMQAdapter },
          { name: QUEUES.SCREENSHOTS, adapter: BullMQAdapter },
          { name: QUEUES.STORE_CONNECT, adapter: BullMQAdapter },
        ),
      ];

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (
        config: ConfigService<Env, true>,
      ): QueueOptions &
        Pick<RegisterFlowProducerOptions, 'forceDisconnectOnShutdown'> => ({
        connection: redisConnection(config),
        defaultJobOptions: JOB_OPTIONS,
        forceDisconnectOnShutdown: false,
      }),
    }),
    BullModule.registerQueue(
      { name: QUEUES.PIPELINE },
      { name: QUEUES.APP_STORE },
      { name: QUEUES.GPLAY },
      { name: QUEUES.AI },
      { name: QUEUES.SCREENSHOTS },
    ),
    BullModule.registerFlowProducer({ name: FLOW_PRODUCERS.DAILY_PIPELINE }),
    DiscoveryModule,
    AccountModule,
    AppsModule,
    RankingsModule,
    CategoryRanksModule,
    ChangesModule,
    ChartsModule,
    KeywordsModule,
    KeywordDiscoveryModule,
    KeywordInspectionsModule,
    ScoringModule,
    AlertsModule,
    AnalyticsModule,
    ReviewsModule,
    AuditModule,
    ActionsEngineModule,
    ProxyPoolModule,
    StoreProvidersModule,
    StoreConnectModule,
    StoreIndexModule,
    ...bullBoardModules,
  ],
  controllers: [
    JobsController,
    BudgetController,
    CapacityController,
    ScoringController,
  ],
  providers: [
    AlertDeadline,
    DefaultAlertsRun,
    ActiveWorkspaces,
    CheckedToday,
    LocalizationSweep,
    KeywordDiscoverySweep,
    StoreReportFanOut,
    CapacityService,
    DailyBudgetService,
    DailyCategoryBuckets,
    DailyCapacity,
    DailyTargetsCollector,
    FirstRunStatusService,
    AppRunStatusService,
    JobTargetCountry,
    OverLimitRegistry,
    StoreJobsHandler,
    AppStoreWorker,
    GplayWorker,
    PipelineWorker,
    AlertsWorker,
    PipelineSchedules,
    WorkspaceActionRun,
    ScheduledActionRun,
    CollectedWorkspaceReports,
    DailyRunLedger,
    DailyFlow,
    DailyRunner,
    PreLedgerRun,
    PipelineService,
    QueueErrorReporter,
    QueueShutdown,
    HttpDrain,
    RetentionService,
    RunStatusService,
    RunTrigger,
    StatisticsRefresh,
    StoreHealthService,
    DigestDispatcher,
  ],
  exports: [BullModule, PipelineService, DailyBudgetService],
})
export class JobsModule {}
