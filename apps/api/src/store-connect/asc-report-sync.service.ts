import { Injectable, Logger } from '@nestjs/common';
import type { StoreReportRequest } from '@prisma/client';
import { toDateKey } from '../analytics/analytics.support';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import type { DiscoveryVariant } from './asc-analytics-api';
import {
  AscRateLimitedError,
  AscRejectedKeyError,
  AscSegmentSizeError,
  isNotFound,
  isSkippableError,
} from './asc-errors';
import { DiscoveryHeaderError, DiscoveryLineError } from './discovery-report';
import { refusalOf } from './asc-http-errors';
import { AscKeywordFieldSync } from './asc-keyword-field-sync.service';
import { AscFeaturingSync } from './asc-featuring-sync.service';
import { AscReviewReplySync } from './asc-review-reply-sync.service';
import {
  StoreConnectionService,
  type OpenedConnection,
} from './store-connection.service';
import {
  StoreReportApplier,
  type PendingInstance,
} from './store-report-applier';
import { repivotDays, type RepivotDay } from './store-funnel-rows';
import {
  type RequestOutcome,
  StoreReportRequester,
} from './store-report-requester';
import {
  StoreConnectionRejectedError,
  emptySummary,
  retriesFailures,
  type SyncSummary,
} from './store-sync-summary';

const STORE = 'APP_STORE';

export const MAX_INSTANCES_PER_RUN = 200;
export const REPIVOT_DAYS_PER_RUN = 100;
export const PARTIAL_SYNC =
  'Apple answered an error for some apps or reports, or sent a report AsoBeast could not read. They are tried again on the next sync.';
export const ADMIN_KEY_NEEDED =
  'This key can download reports but not request them. Connect an Admin key once; a Sales and Reports key can take over afterwards.';
export const REPORTS_ROLE_NEEDED =
  'This key cannot read reports, so the store funnel stays empty. Connect a key with the Admin role to fill it.';

const isLaneFailure = (error: unknown, variant: DiscoveryVariant): boolean =>
  (variant === 'detailed' && !(error instanceof AscRateLimitedError)) ||
  error instanceof AscSegmentSizeError ||
  error instanceof DiscoveryHeaderError ||
  error instanceof DiscoveryLineError ||
  isSkippableError(error);

const listingWait = (error: unknown): string =>
  isNotFound(error)
    ? 'is gone at Apple and is requested again on the next try'
    : 'waits for the next try';

function lastErrorOf(
  { forbidden, reportsRefused }: RequestOutcome,
  failed: number,
): string | null {
  if (reportsRefused) return REPORTS_ROLE_NEEDED;
  if (forbidden) return ADMIN_KEY_NEEDED;
  return failed > 0 ? PARTIAL_SYNC : null;
}

const VARIANT_COLUMNS = {
  standard: { report: 'reportId', processed: 'lastProcessingDate' },
  detailed: {
    report: 'detailedReportId',
    processed: 'detailedLastProcessingDate',
  },
} as const satisfies Record<DiscoveryVariant, object>;

type RequestRow = Pick<
  StoreReportRequest,
  | 'id'
  | 'appId'
  | 'remoteId'
  | 'reportId'
  | 'lastProcessingDate'
  | 'detailedReportId'
  | 'detailedLastProcessingDate'
>;

@Injectable()
export class AscReportSync {
  private readonly logger = new Logger(AscReportSync.name);
  private readonly repivotAfter = new Map<string, RepivotDay | null>();
  maxInstancesPerRun = MAX_INSTANCES_PER_RUN;
  repivotDaysPerRun = REPIVOT_DAYS_PER_RUN;

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: StoreConnectionService,
    private readonly requester: StoreReportRequester,
    private readonly applier: StoreReportApplier,
    private readonly keywordFields: AscKeywordFieldSync,
    private readonly featuring: AscFeaturingSync,
    private readonly reviewReplies: AscReviewReplySync,
    private readonly workspace: WorkspaceContext,
  ) {}

  async run(finalAttempt = true): Promise<SyncSummary | null> {
    const connection = await this.connections.openAppStore();
    if (!connection || connection.status === 'rejected') return null;
    const summary = emptySummary();
    try {
      await this.repivotStored();
      const outcome = await this.requester.ensure(connection, STORE);
      summary.apps = outcome.apps;
      summary.failed = outcome.failed;
      try {
        if (!outcome.reportsRefused) await this.download(connection, summary);
      } catch (error) {
        if (
          error instanceof AscRateLimitedError ||
          error instanceof AscRejectedKeyError
        ) {
          throw error;
        }
        await this.readBesideReports(summary, outcome.visible);
        throw error;
      }
      await this.readBesideReports(summary, outcome.visible);
      await this.connections.markSynced(
        STORE,
        outcome.reportAccess,
        retriesFailures(summary, finalAttempt) &&
          !outcome.forbidden &&
          !outcome.reportsRefused
          ? connection.lastError
          : lastErrorOf(outcome, summary.failed),
      );
    } catch (error) {
      if (error instanceof AscRejectedKeyError) {
        const reason = refusalOf(error);
        await this.connections.markRejected(STORE, reason);
        throw new StoreConnectionRejectedError(reason);
      }
      if (!(error instanceof AscRateLimitedError)) throw error;
      summary.rateLimited = true;
      await this.connections.markSynced(
        STORE,
        connection.reportAccess,
        connection.lastError,
      );
    }
    return summary;
  }

  private async repivotStored(): Promise<void> {
    const limit = this.repivotDaysPerRun;
    if (limit <= 0) return;
    const workspaceId = this.workspace.require('the stored reports re-pivot');
    let days: RepivotDay[];
    try {
      days = await this.prisma.$queryRaw<RepivotDay[]>(
        repivotDays(limit, this.repivotAfter.get(workspaceId) ?? null),
      );
    } catch (error) {
      this.logger.warn(
        'reading stored detailed reports for re-pivot waits for the next sync',
        error,
      );
      return;
    }
    this.repivotAfter.set(
      workspaceId,
      days.length === limit ? (days[days.length - 1] ?? null) : null,
    );
    let repivoted = 0;
    for (const { appId, processingDate } of days) {
      try {
        const stored = await this.prisma.storeReportInstance.findMany({
          where: {
            appId,
            processingDate: new Date(`${processingDate}T00:00:00.000Z`),
            granularity: 'DAILY',
          },
          orderBy: [{ fetchedAt: 'asc' }, { id: 'asc' }],
          select: { id: true, raw: true },
        });
        let split = false;
        for (const instance of stored) {
          const applied = await this.applier.repivot({
            appId,
            processingDate,
            raw: Buffer.from(instance.raw),
          });
          if (applied.rows > 0) split = true;
        }
        if (split) repivoted += 1;
      } catch (error) {
        this.logger.warn(
          `report day ${appId} ${processingDate} waits for the next sync`,
          error,
        );
      }
    }
    if (repivoted > 0) {
      this.logger.log(
        `re-pivoted ${repivoted} stored report day${repivoted > 1 ? 's' : ''}`,
      );
    }
  }

  private async readBesideReports(
    summary: SyncSummary,
    visible: ReadonlySet<string>,
  ): Promise<void> {
    await this.importKeywordFields(summary);
    await this.importFeaturingReads(summary);
    await this.importReviewReplies(summary, visible);
  }

  private async importKeywordFields(summary: SyncSummary): Promise<void> {
    try {
      const fields = await this.keywordFields.run();
      summary.fields = fields.fields;
      summary.fieldsChanged = fields.changed;
    } catch (error) {
      if (error instanceof AscRateLimitedError) {
        summary.rateLimited = true;
        return;
      }
      this.logger.warn(
        'the keyword field import waits for the next sync',
        error,
      );
    }
  }

  private importFeaturingReads(summary: SyncSummary): Promise<void> {
    return this.unlessRateLimited(summary, 'the featuring reads', async () => {
      const reads = await this.featuring.run();
      summary.nominations = reads.nominations;
      summary.promoText = reads.promoText;
      summary.events = reads.events;
    });
  }

  private importReviewReplies(
    summary: SyncSummary,
    visible: ReadonlySet<string>,
  ): Promise<void> {
    return this.unlessRateLimited(summary, 'the review replies', async () => {
      const replies = await this.reviewReplies.run(visible);
      summary.replies = replies.changed;
      summary.repliesCleared = replies.cleared;
    });
  }

  private async unlessRateLimited(
    summary: SyncSummary,
    subject: string,
    read: () => Promise<void>,
  ): Promise<void> {
    if (summary.rateLimited) return;
    try {
      await read();
    } catch (error) {
      if (error instanceof AscRejectedKeyError) throw error;
      if (error instanceof AscRateLimitedError) {
        summary.rateLimited = true;
        return;
      }
      this.logger.warn(`${subject} wait for the next sync`, error);
    }
  }

  private async download(
    connection: OpenedConnection,
    summary: SyncSummary,
  ): Promise<void> {
    const pending = await this.pendingInstances(connection, summary);
    const blocked = new Set<string>();
    const unresolved = new Set<string>();
    for (const item of pending.slice(0, this.maxInstancesPerRun)) {
      const lane = `${item.requestId}|${item.variant}`;
      if (blocked.has(lane)) continue;
      try {
        const applied = await this.applier.apply(connection.api, item);
        summary.instances += 1;
        summary.rows += applied.rows;
        applied.unresolved.forEach((territory) => unresolved.add(territory));
      } catch (error) {
        if (!isLaneFailure(error, item.variant)) throw error;
        blocked.add(lane);
        if (!(error instanceof AscSegmentSizeError)) summary.failed += 1;
        this.logger.warn(
          `report instance ${item.instance.id} waits for the next try`,
          error,
        );
      }
    }
    summary.unresolved = [...unresolved].sort();
  }

  private async pendingInstances(
    connection: OpenedConnection,
    summary: SyncSummary,
  ): Promise<PendingInstance[]> {
    const requests = await this.prisma.storeReportRequest.findMany({
      where: { connectionId: connection.id, state: 'requested' },
      orderBy: { accessType: 'desc' },
    });
    const pending: PendingInstance[] = [];
    for (const request of requests) {
      if (!request.remoteId) continue;
      pending.push(
        ...(await this.requestInstances(connection, request, summary)),
      );
    }
    return pending.sort((a, b) =>
      a.instance.processingDate.localeCompare(b.instance.processingDate),
    );
  }

  private async requestInstances(
    connection: OpenedConnection,
    request: RequestRow,
    summary: SyncSummary,
  ): Promise<PendingInstance[]> {
    let standard: PendingInstance[];
    try {
      standard = await this.instancesOf(connection, request, 'standard');
    } catch (error) {
      if (!isLaneFailure(error, 'standard')) throw error;
      summary.failed += 1;
      if (isNotFound(error)) await this.requester.retire(request.id);
      this.logger.warn(
        `report request ${request.id} ${listingWait(error)}`,
        error,
      );
      return [];
    }
    return [
      ...standard,
      ...(await this.detailedInstancesOf(connection, request)),
    ];
  }

  private async detailedInstancesOf(
    connection: OpenedConnection,
    request: RequestRow,
  ): Promise<PendingInstance[]> {
    try {
      return await this.instancesOf(connection, request, 'detailed');
    } catch (error) {
      if (error instanceof AscRateLimitedError) throw error;
      this.logger.warn(
        `the detailed report of request ${request.id} is skipped this run`,
        error,
      );
      return [];
    }
  }

  private async instancesOf(
    connection: OpenedConnection,
    request: RequestRow,
    variant: DiscoveryVariant,
  ): Promise<PendingInstance[]> {
    const { report, processed } = VARIANT_COLUMNS[variant];
    const reportId =
      request[report] ?? (await this.findReport(connection, request, variant));
    if (!reportId) return [];
    const last = request[processed];
    const instances = await connection.api.dailyInstances(
      reportId,
      last ? toDateKey(last) : null,
    );
    return instances.map((instance) => ({
      requestId: request.id,
      appId: request.appId,
      variant,
      instance,
    }));
  }

  private async findReport(
    connection: OpenedConnection,
    request: RequestRow,
    variant: DiscoveryVariant,
  ): Promise<string | null> {
    const found = await connection.api.discoveryReport(
      request.remoteId ?? '',
      variant,
    );
    if (!found) return null;
    await this.prisma.storeReportRequest.update({
      where: { id: request.id },
      data: { [VARIANT_COLUMNS[variant].report]: found.id },
    });
    return found.id;
  }
}
