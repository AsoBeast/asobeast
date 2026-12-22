import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  ACTION_PRIORITIES,
  ACTION_RULE_CATEGORY,
  ActionOpenedPayload,
  ActionPriority,
} from '@asobeast/shared';
import { AlertOutbox } from '../alerts/alert-outbox';
import { Env } from '../config/env';
import { SurfacedDetection } from './action-steps';
import { parseActionEvidence } from './actions.mapper';

const OPENED_SELECT = {
  id: true,
  fingerprint: true,
  rule: true,
  evidence: true,
  country: true,
  firstSeenAt: true,
  app: {
    select: { id: true, name: true, store: true, country: true, iconUrl: true },
  },
  keyword: { select: { id: true, text: true } },
} satisfies Prisma.ActionItemSelect;

type OpenedRow = Prisma.ActionItemGetPayload<{ select: typeof OPENED_SELECT }>;

export function meetsPriority(
  priority: ActionPriority,
  minimum: ActionPriority,
): boolean {
  return (
    ACTION_PRIORITIES.indexOf(priority) <= ACTION_PRIORITIES.indexOf(minimum)
  );
}

export function actionLink(
  baseUrl: string | undefined,
  actionId: string,
): string | null {
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/+$/, '')}/actions?action=${actionId}`;
}

@Injectable()
export class ActionOpenedAlerts {
  private readonly logger = new Logger(ActionOpenedAlerts.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly outbox: AlertOutbox,
  ) {}

  async record(
    tx: Prisma.TransactionClient,
    surfaced: readonly SurfacedDetection[],
    now: Date,
  ): Promise<void> {
    const minimum = this.config.get('ALERT_ACTIONS_MIN_PRIORITY', {
      infer: true,
    });
    const eligible = surfaced.filter(({ detection }) =>
      meetsPriority(detection.priority, minimum),
    );
    if (eligible.length === 0) return;
    await this.outbox.recordAll(
      tx,
      `the actions opened for app ${eligible[0].detection.appId}`,
      () => this.payloadsOf(tx, eligible, now),
    );
  }

  private async payloadsOf(
    tx: Prisma.TransactionClient,
    surfaced: readonly SurfacedDetection[],
    now: Date,
  ): Promise<ActionOpenedPayload[]> {
    const rows = await tx.actionItem.findMany({
      where: {
        fingerprint: {
          in: surfaced.map(({ detection }) => detection.fingerprint),
        },
      },
      select: OPENED_SELECT,
    });
    const byFingerprint = new Map(rows.map((row) => [row.fingerprint, row]));
    return surfaced.flatMap((opened) => {
      const row = byFingerprint.get(opened.detection.fingerprint);
      const payload = row ? this.payloadOf(row, opened, now) : null;
      return payload ? [payload] : [];
    });
  }

  private payloadOf(
    row: OpenedRow,
    { detection, reopened }: SurfacedDetection,
    now: Date,
  ): ActionOpenedPayload | null {
    const evidence = parseActionEvidence(row.rule, row.evidence);
    if (!evidence) {
      this.logger.warn(
        `action ${row.id} has unreadable evidence, skipping its alert`,
      );
      return null;
    }
    return {
      event: 'action.opened',
      occurredAt: now.toISOString(),
      app: row.app,
      action: {
        id: row.id,
        rule: detection.rule,
        category: ACTION_RULE_CATEGORY[detection.rule],
        priority: detection.priority,
        impact: detection.impact,
        firstSeenAt: row.firstSeenAt.toISOString(),
        reopened,
        country: row.country,
      },
      keyword: row.keyword,
      evidence,
      link: actionLink(
        this.config.get('WEB_PUBLIC_URL', { infer: true }),
        row.id,
      ),
    };
  }
}
