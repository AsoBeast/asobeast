import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SERP_DEPTH } from '@asobeast/shared';
import { aiCallCutoff } from '../ai/ai-period';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { weekStartOf } from '../keyword-discovery/discovery-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { PLAY_SHORT_DESCRIPTION_MAX_AGE_DAYS } from '../rankings/play-short-descriptions';

const SUGGEST_PROBE_DAYS = 7;
const KEYWORD_DISCOVERY_DAYS = 60;
const SCREENSHOT_TEXT_DAYS = 90;
const ABANDONED_RESERVATION_MS = 60 * 60 * 1000;

@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
  ) {}

  prune(): Promise<Record<string, number>> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      'retention prunes every workspace by age',
      () => this.pruneEveryWorkspace(),
    );
  }

  private async pruneEveryWorkspace(): Promise<Record<string, number>> {
    const now = new Date();
    const rules: [string, () => Promise<number>][] = [
      ['keywordRanking', () => this.pruneRankings(now)],
      ['dailyRun', () => this.pruneDailyRuns(now)],
      ['serpEntry', () => this.pruneSerp(now)],
      ['playShortDescription', () => this.prunePlayShortDescriptions(now)],
      ['shelfEntry', () => this.pruneShelfEntries(now)],
      ['categoryRank', () => this.pruneCategoryRanks(now)],
      ['chartCapture', () => this.pruneChartCaptures(now)],
      ['changeEvent', () => this.pruneChangeEvents(now)],
      ['appSnapshot', () => this.pruneSnapshots(now)],
      ['alertDelivery', () => this.pruneDeliveries(now)],
      ['alertEvent', () => this.pruneAlertEvents(now)],
      ['suggestProbe', () => this.pruneSuggestProbes(now)],
      ['keywordDiscovery', () => this.pruneKeywordDiscoveries(now)],
      ['auditScore', () => this.pruneAuditScores(now)],
      ['actionItem', () => this.pruneActions(now)],
      ['billingEvent', () => this.pruneBillingEvents(now)],
      ['keywordInspection', () => this.pruneKeywordInspections(now)],
      ['aiCall', () => this.pruneAiCalls(now)],
      ['aiCallReservation', () => this.releaseAbandonedAiCalls(now)],
      ['storeReportInstance', () => this.pruneStoreReportInstances(now)],
      ['screenshotText', () => this.pruneScreenshotText(now)],
      ['session', () => this.pruneSessions(now)],
    ];

    const settled = await Promise.allSettled(rules.map(([, run]) => run()));

    const deleted: Record<string, number> = {};
    let failures = 0;
    settled.forEach((result, index) => {
      const [table] = rules[index];
      if (result.status === 'fulfilled') {
        deleted[table] = result.value;
        return;
      }
      failures += 1;
      this.logger.error(`retention ${table} failed`, result.reason);
    });

    if (failures === rules.length) {
      throw new Error('data retention failed for every table');
    }

    this.logger.log(`retention ${JSON.stringify(deleted)}`);
    return deleted;
  }

  private cutoff(days: number, now: Date): Date {
    const midnight = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    return new Date(midnight - days * 86_400_000);
  }

  private rankingsCutoff(now: Date): Date | null {
    const days = this.config.get('RETENTION_RANKINGS_DAYS', { infer: true });
    return days === 0 ? null : this.cutoff(days, now);
  }

  private async pruneRankings(now: Date): Promise<number> {
    const cutoff = this.rankingsCutoff(now);
    if (cutoff === null) {
      return 0;
    }
    const { count } = await this.prisma.keywordRanking.deleteMany({
      where: { date: { lt: cutoff } },
    });
    return count;
  }

  private async pruneDailyRuns(now: Date): Promise<number> {
    const cutoff = this.rankingsCutoff(now);
    if (cutoff === null) {
      return 0;
    }
    const newestFinished = await this.prisma.dailyRun.findFirst({
      where: { completedAt: { not: null } },
      orderBy: { completedAt: 'desc' },
      select: { date: true },
    });
    const keepFrom =
      newestFinished && newestFinished.date < cutoff
        ? newestFinished.date
        : cutoff;
    const { count } = await this.prisma.dailyRun.deleteMany({
      where: { date: { lt: keepFrom } },
    });
    return count;
  }

  private async pruneSerp(now: Date): Promise<number> {
    const all = await this.pruneSerpDays(now);
    const deep = await this.pruneSerpBelowTopTen(now);
    return all + deep;
  }

  private async pruneSerpDays(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_SERP_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.serpEntry.deleteMany({
      where: { date: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneSerpBelowTopTen(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_SERP_DEEP_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.serpEntry.deleteMany({
      where: {
        position: { gt: SERP_DEPTH },
        date: { lt: this.cutoff(days, now) },
      },
    });
    return count;
  }

  private async prunePlayShortDescriptions(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_SERP_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.playShortDescription.deleteMany({
      where: {
        day: {
          lt: this.cutoff(days + PLAY_SHORT_DESCRIPTION_MAX_AGE_DAYS, now),
        },
      },
    });
    return count;
  }

  private async pruneShelfEntries(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_SHELF_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const where = { date: { lt: this.cutoff(days, now) } };
    const reads = await this.prisma.shelfRead.deleteMany({ where });
    const entries = await this.prisma.shelfEntry.deleteMany({ where });
    return reads.count + entries.count;
  }

  private async pruneCategoryRanks(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_CATEGORY_RANKS_DAYS', {
      infer: true,
    });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.categoryRank.deleteMany({
      where: { date: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneChartCaptures(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_CHARTS_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.chartCapture.deleteMany({
      where: { date: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneChangeEvents(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_CHANGE_EVENTS_DAYS', {
      infer: true,
    });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.changeEvent.deleteMany({
      where: { capturedAt: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneBillingEvents(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_BILLING_EVENTS_DAYS', {
      infer: true,
    });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.billingEvent.deleteMany({
      where: { receivedAt: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneKeywordInspections(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_KEYWORD_INSPECTIONS_DAYS', {
      infer: true,
    });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.keywordInspection.deleteMany({
      where: { requestedAt: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneDeliveries(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_DELIVERIES_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.alertDelivery.deleteMany({
      where: { createdAt: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneAlertEvents(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_ALERT_EVENTS_DAYS', {
      infer: true,
    });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.alertEvent.deleteMany({
      where: {
        flushedAt: { not: null, lt: this.cutoff(days, now) },
      },
    });
    return count;
  }

  private async pruneSuggestProbes(now: Date): Promise<number> {
    const { count } = await this.prisma.suggestProbe.deleteMany({
      where: { day: { lt: this.cutoff(SUGGEST_PROBE_DAYS, now) } },
    });
    return count;
  }

  private async pruneKeywordDiscoveries(now: Date): Promise<number> {
    const { count } = await this.prisma.keywordDiscovery.deleteMany({
      where: {
        seenAt: { lt: this.cutoff(KEYWORD_DISCOVERY_DAYS, now) },
        dismissedAt: null,
        OR: [{ queuedAt: null }, { queuedAt: { lt: weekStartOf(now) } }],
      },
    });
    return count;
  }

  private async pruneAuditScores(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_AUDIT_SCORES_DAYS', {
      infer: true,
    });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.auditScore.deleteMany({
      where: { date: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneActions(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_ACTIONS_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const cutoff = this.cutoff(days, now);
    const { count } = await this.prisma.actionItem.deleteMany({
      where: {
        status: { in: ['DONE', 'DISMISSED', 'RESOLVED'] },
        lastSeenAt: { lt: cutoff },
        OR: [
          { closedAt: { lt: cutoff } },
          { closedAt: null, resolvedAt: { lt: cutoff } },
        ],
      },
    });
    return count;
  }

  private async pruneStoreReportInstances(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_STORE_REPORTS_DAYS', {
      infer: true,
    });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.storeReportInstance.deleteMany({
      where: { fetchedAt: { lt: this.cutoff(days, now) } },
    });
    return count;
  }

  private async pruneAiCalls(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_AI_CALLS_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const { count } = await this.prisma.aiCall.deleteMany({
      where: { createdAt: { lt: aiCallCutoff(this.cutoff(days, now), now) } },
    });
    return count;
  }

  private async releaseAbandonedAiCalls(now: Date): Promise<number> {
    const { count } = await this.prisma.aiCall.updateMany({
      where: {
        status: 'reserved',
        createdAt: { lt: new Date(now.getTime() - ABANDONED_RESERVATION_MS) },
      },
      data: { status: 'released', settledAt: now },
    });
    return count;
  }

  private async pruneSnapshots(now: Date): Promise<number> {
    const days = this.config.get('RETENTION_SNAPSHOTS_DAYS', { infer: true });
    if (days === 0) {
      return 0;
    }
    const latest = await this.prisma.appSnapshot.findMany({
      distinct: ['appId', 'country', 'localization'],
      orderBy: { capturedAt: 'desc' },
      select: { id: true },
    });
    const keepIds = latest.map((row) => row.id);
    const { count } = await this.prisma.appSnapshot.deleteMany({
      where: {
        capturedAt: { lt: this.cutoff(days, now) },
        id: { notIn: keepIds },
      },
    });
    return count;
  }

  private async pruneScreenshotText(now: Date): Promise<number> {
    const { count } = await this.prisma.screenshotText.deleteMany({
      where: { usedAt: { lt: this.cutoff(SCREENSHOT_TEXT_DAYS, now) } },
    });
    return count;
  }

  private async pruneSessions(now: Date): Promise<number> {
    const { count } = await this.prisma.session.deleteMany({
      where: { expiresAt: { lt: now } },
    });
    return count;
  }
}
