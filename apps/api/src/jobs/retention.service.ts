import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { aiCallCutoff } from '../ai/ai-period';
import { ListingTextBackfillService } from '../changes/listing-text-backfill.service';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { weekStartOf } from '../keyword-discovery/discovery-schedule';
import { PrismaService } from '../prisma/prisma.service';
import { PLAY_SHORT_DESCRIPTION_MAX_AGE_DAYS } from '../rankings/play-short-descriptions';
import { utcCutoff } from './retention/cutoff';
import { pruneRankings, pruneSnapshots } from './retention/history-retention';
import { pruneSerpEntries, serpWindows } from './retention/serp-retention';

const SUGGEST_PROBE_DAYS = 7;
const KEYWORD_DISCOVERY_DAYS = 60;
const SCREENSHOT_TEXT_DAYS = 90;
const ABANDONED_RESERVATION_MS = 60 * 60 * 1000;
const BACKFILL_DEPENDENTS = new Set(['changeEvent', 'appSnapshot']);

type SkipHistoryReason = 'failed' | 'incomplete';

@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
    private readonly listingTextBackfill: ListingTextBackfillService,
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
      [
        'listingText',
        () =>
          this.backfillListingText(now, () => {
            skipHistoryReason = 'incomplete';
          }),
      ],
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

    const deleted: Record<string, number> = {};
    let succeeded = 0;
    let skipHistoryReason: SkipHistoryReason | null = null;
    let warnedSkipHistory = false;
    for (const [table, run] of rules) {
      if (skipHistoryReason !== null && BACKFILL_DEPENDENTS.has(table)) {
        if (!warnedSkipHistory) {
          warnedSkipHistory = true;
          this.warnSkippedHistory(skipHistoryReason);
        }
        continue;
      }
      try {
        deleted[table] = await run();
        succeeded += 1;
      } catch (error) {
        if (table === 'listingText') {
          skipHistoryReason = 'failed';
        }
        this.logger.error(`retention ${table} failed`, error);
      }
    }

    if (succeeded === 0) {
      throw new Error('data retention failed for every table');
    }

    this.logger.log(`retention ${JSON.stringify(deleted)}`);
    return deleted;
  }

  private async backfillListingText(
    now: Date,
    onIncomplete: () => void,
  ): Promise<number> {
    const { count, complete } = await this.listingTextBackfill.backfill(now);
    if (!complete) {
      onIncomplete();
    }
    return count;
  }

  private warnSkippedHistory(reason: SkipHistoryReason): void {
    const why =
      reason === 'failed'
        ? 'the listing text backfill failed'
        : 'the listing text backfill did not finish';
    this.logger.warn(
      `retention skipped changeEvent and appSnapshot because ${why}`,
    );
  }

  private cutoff(days: number, now: Date): Date {
    return utcCutoff(days, now);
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
    return pruneRankings(this.prisma, cutoff);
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

  private pruneSerp(now: Date): Promise<number> {
    const windows = serpWindows(
      this.config.get('RETENTION_SERP_DAYS', { infer: true }),
      this.config.get('RETENTION_SERP_DEEP_DAYS', { infer: true }),
      now,
    );
    return pruneSerpEntries(this.prisma, windows);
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
    return pruneSnapshots(this.prisma, this.cutoff(days, now));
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
