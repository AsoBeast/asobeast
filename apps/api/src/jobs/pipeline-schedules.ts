import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { Env } from '../config/env';
import { ApplePopularitySync } from '../scoring/apple-popularity.sync';
import { PublishedStatusService } from '../store-providers/canary/published-status.service';
import { ProxyPoolMaintenance } from '../store-providers/egress/proxy-pool.maintenance';
import { ensureCronScheduler } from './cron-scheduler';
import { JOBS, QUEUES } from './jobs.types';
import { PipelineService } from './pipeline.service';
import { StoreReportFanOut } from './store-report-fanout';

@Injectable()
export class PipelineSchedules {
  private readonly logger = new Logger(PipelineSchedules.name);

  constructor(
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
    private readonly config: ConfigService<Env, true>,
    private readonly pipeline: PipelineService,
    private readonly proxyPool: ProxyPoolMaintenance,
    private readonly publishedStatus: PublishedStatusService,
    private readonly popularity: ApplePopularitySync,
    private readonly storeReports: StoreReportFanOut,
  ) {}

  async register(): Promise<void> {
    await this.restore();
    await this.rescoreOutdatedKeywords();
  }

  async restore(): Promise<void> {
    await this.schedule(
      'daily',
      this.config.get('CRON_DAILY', { infer: true }),
      JOBS.DAILY,
    );
    await this.schedule(
      'weekly',
      this.config.get('CRON_SCORING', { infer: true }),
      JOBS.SCORING,
    );
    await this.schedule(
      'retention',
      this.config.get('CRON_RETENTION', { infer: true }),
      JOBS.RETENTION,
    );
    await this.schedule(
      'digest',
      this.config.get('CRON_DIGEST', { infer: true }),
      JOBS.DIGEST,
    );
    await this.schedule(
      'audit',
      this.config.get('CRON_AUDIT', { infer: true }),
      JOBS.AUDIT_SNAPSHOT,
    );
    await this.scheduleProxySync();
    await this.scheduleStoreCanary();
    await this.schedulePublishedStatus();
    await this.scheduleApplePopularity();
    await this.scheduleOptional(
      'localization-sweep',
      this.config.get('CRON_LOCALIZATION_SWEEP', { infer: true }),
      JOBS.LOCALIZATION_SWEEP,
    );
    await this.scheduleOptional(
      'keyword-discovery',
      this.config.get('CRON_DISCOVERY', { infer: true }),
      JOBS.KEYWORD_DISCOVERY,
    );
    await this.scheduleOptional(
      'store-index',
      this.config.get('CRON_STORE_INDEX', { infer: true }),
      JOBS.STORE_INDEX,
    );
    await this.scheduleStoreReports();
  }

  private schedule(id: string, pattern: string, name: string): Promise<void> {
    return ensureCronScheduler(this.pipelineQueue, id, pattern, name);
  }

  private async scheduleApplePopularity(): Promise<void> {
    if (!this.popularity.enabled) {
      await this.pipelineQueue.removeJobScheduler('apple-popularity');
      return;
    }
    await this.schedule(
      'apple-popularity',
      this.config.get('CRON_APPLE_POPULARITY', { infer: true }),
      JOBS.APPLE_POPULARITY,
    );
  }

  private async rescoreOutdatedKeywords(): Promise<void> {
    try {
      await this.pipeline.fanOutOutdatedScores();
    } catch (error) {
      this.logger.error('outdated score check failed', error);
    }
  }

  private async scheduleStoreReports(): Promise<void> {
    if (!this.storeReports.enabled) {
      await this.pipelineQueue.removeJobScheduler('store-reports');
      return;
    }
    await this.schedule(
      'store-reports',
      this.config.get('CRON_STORE_REPORTS', { infer: true }),
      JOBS.STORE_REPORTS,
    );
  }

  private async scheduleProxySync(): Promise<void> {
    if (!this.proxyPool.enabled) {
      await this.pipelineQueue.removeJobScheduler('proxy-sync');
      return;
    }
    await this.schedule('proxy-sync', this.proxyPool.cron, JOBS.PROXY_SYNC);
  }

  private async scheduleStoreCanary(): Promise<void> {
    const pattern = this.config.get('CRON_STORE_CANARY', { infer: true });
    if (!pattern) {
      await this.pipelineQueue.removeJobScheduler('store-canary');
      return;
    }
    await this.schedule('store-canary', pattern, JOBS.STORE_CANARY);
  }

  private async scheduleOptional(
    schedulerId: string,
    pattern: string,
    name: string,
  ): Promise<void> {
    if (!pattern) {
      await this.pipelineQueue.removeJobScheduler(schedulerId);
      return;
    }
    await this.schedule(schedulerId, pattern, name);
  }

  private async schedulePublishedStatus(): Promise<void> {
    if (!this.publishedStatus.enabled || !this.publishedStatus.cron) {
      await this.pipelineQueue.removeJobScheduler('store-status');
      return;
    }
    await this.schedule(
      'store-status',
      this.publishedStatus.cron,
      JOBS.STORE_STATUS,
    );
  }
}
