import { Prisma } from '@prisma/client';
import {
  ACTION_FORMULA_VERSION,
  ACTION_RULE_CATEGORY,
  ActionEventType,
  ActionPriority,
  ActionStatus,
} from '@asobeast/shared';
import { ActionEventInput } from './action-events';
import { firedLifecycle, missedOnEarlierDay } from './action-damping';
import type { EventFacts } from './action-event-facts';
import { ExistingAction, nextLifecycle } from './action-lifecycle';
import { DetectedAction } from './action-rule';
import { priorityOf } from './actions.mapper';
import { withBrandDoubtOf } from './rules/keyword-defend';
import { explainsWait, waitKeyOf } from './rules/placement-advice';

export interface ScoredDetection extends DetectedAction {
  fingerprint: string;
  impact: number;
  priority: ActionPriority;
}

export type ExistingRow = ExistingAction & {
  id: string;
  fingerprint: string;
  rule: string;
  appId: string;
  country: string;
  priority: ActionPriority;
  impact: number;
  resolvedAt: Date | null;
  missedSince: Date | null;
  keywordId: string | null;
  evidence: unknown;
  waitKey: string | null;
  lintProblem: string | null;
  lintField: string | null;
  facts: EventFacts;
};

const CLEARED_EXPLANATION = {
  aiExplanation: null,
  aiModel: null,
  aiGeneratedAt: null,
} as const;

const explanationAfter = (
  row: ExistingRow,
  detection: ScoredDetection,
): Prisma.ActionItemUpdateManyMutationInput =>
  row.waitKey === waitKeyOf(detection.evidence) ? {} : CLEARED_EXPLANATION;

export type ActionWrite = (
  tx: Prisma.TransactionClient,
  events: ActionEventInput[],
) => Promise<boolean>;

type LifecycleCounter = 'opened' | 'reopened' | 'refreshed' | 'touched';

export interface PlannedWrite {
  write: ActionWrite;
  counter: LifecycleCounter;
}

interface SystemEvent {
  actionId: string;
  appId: string;
  type: ActionEventType;
  status: ActionStatus;
  priority: ActionPriority;
  impact: number;
}

function unchangedSinceRead(row: ExistingRow): Prisma.ActionItemWhereInput {
  return {
    id: row.id,
    status: row.status,
    reopenCount: row.reopenCount,
    snoozedUntil: row.snoozedUntil,
    closedAt: row.closedAt,
    verifiedAt: row.verifiedAt,
    missedSince: row.missedSince,
  };
}

const clearMissed = (
  row: ExistingRow,
): Prisma.ActionItemUpdateManyMutationInput =>
  row.missedSince === null ? {} : { missedSince: null };

async function updateIfUnchanged(
  tx: Prisma.TransactionClient,
  row: ExistingRow,
  data: Prisma.ActionItemUpdateManyMutationInput,
): Promise<boolean> {
  const { count } = await tx.actionItem.updateMany({
    where: unchangedSinceRead(row),
    data,
  });
  return count === 1;
}

export function lifecycleWrite(
  workspaceId: string,
  row: ExistingRow | null,
  detection: ScoredDetection,
  now: Date,
): PlannedWrite | null {
  const outcome = row
    ? firedLifecycle(row, now)
    : nextLifecycle(null, true, now);
  const event = (actionId: string, type: ActionEventType): ActionEventInput =>
    systemEvent(
      workspaceId,
      {
        actionId,
        appId: detection.appId,
        type,
        status: 'OPEN',
        priority: detection.priority,
        impact: detection.impact,
      },
      now,
    );

  if (outcome.kind === 'create') {
    return {
      counter: 'opened',
      write: async (tx, events) => {
        const created = await createWrite(tx, workspaceId, detection, now);
        if (!created) return false;
        events.push(event(created.id, 'opened'));
        return true;
      },
    };
  }
  if (!row) return null;

  if (outcome.kind === 'reopen') {
    return {
      counter: 'reopened',
      write: async (tx, events) => {
        const applied = await updateWrite(tx, row, detection, now, {
          status: 'OPEN',
          reopenCount: outcome.reopenCount,
          closedAt: null,
          verifiedAt: null,
          resolvedAt: null,
          snoozedUntil: null,
          ...CLEARED_EXPLANATION,
        });
        if (applied) events.push(event(row.id, 'reopened'));
        return applied;
      },
    };
  }
  if (outcome.kind === 'refresh') {
    const woke = row.status === 'SNOOZED' && outcome.status === 'OPEN';
    return {
      counter: 'refreshed',
      write: async (tx, events) => {
        const applied = await updateWrite(tx, row, detection, now, {
          status: outcome.status,
          resolvedAt: null,
          ...(outcome.status === 'OPEN' ? { snoozedUntil: null } : {}),
          ...explanationAfter(row, detection),
        });
        if (applied && woke) events.push(event(row.id, 'woke'));
        return applied;
      },
    };
  }
  if (outcome.kind === 'touch') return touchWrite(row, now);
  return null;
}

export const touchWrite = (row: ExistingRow, now: Date): PlannedWrite => ({
  counter: 'touched',
  write: (tx) =>
    updateIfUnchanged(tx, row, { lastSeenAt: now, ...clearMissed(row) }),
});

export const WAITING_STATUSES: ReadonlySet<ActionStatus> = new Set([
  'OPEN',
  'SNOOZED',
]);

const orNull = (
  data: Prisma.ActionItemUpdateManyMutationInput,
): Prisma.ActionItemUpdateManyMutationInput | null =>
  Object.keys(data).length > 0 ? data : null;

const touchedWhileHeld = (row: ExistingRow): boolean =>
  row.status === 'DISMISSED' ||
  (row.status === 'DONE' && row.verifiedAt === null);

function heldData(
  row: ExistingRow,
  detection: ScoredDetection,
  now: Date,
): Prisma.ActionItemUpdateManyMutationInput | null {
  const cleared = clearMissed(row);
  if (WAITING_STATUSES.has(row.status)) {
    if (explainsWait(detection.evidence)) {
      return {
        evidence: detection.evidence as unknown as Prisma.InputJsonValue,
        ...explanationAfter(row, detection),
        ...cleared,
      };
    }
    const evidence = withBrandDoubtOf(row.evidence, detection.evidence);
    return orNull({
      ...(evidence
        ? { evidence: evidence as unknown as Prisma.InputJsonValue }
        : {}),
      ...cleared,
    });
  }
  return touchedWhileHeld(row) ? { lastSeenAt: now, ...cleared } : null;
}

export function heldWrite(
  row: ExistingRow,
  detection: ScoredDetection,
  now: Date,
): PlannedWrite | null {
  const data = heldData(row, detection, now);
  return data
    ? { counter: 'touched', write: (tx) => updateIfUnchanged(tx, row, data) }
    : null;
}

export function clearMissedWrite(row: ExistingRow): PlannedWrite | null {
  if (row.missedSince === null) return null;
  return {
    counter: 'touched',
    write: (tx) => updateIfUnchanged(tx, row, clearMissed(row)),
  };
}

export interface WakingRow {
  id: string;
  workspaceId: string;
  appId: string;
  priority: string;
  impact: number;
  snoozedUntil: Date;
}

export function wakeWrite(row: WakingRow, now: Date): PlannedWrite {
  return {
    counter: 'touched',
    write: async (tx, events) => {
      const { count } = await tx.actionItem.updateMany({
        where: {
          id: row.id,
          status: 'SNOOZED',
          snoozedUntil: row.snoozedUntil,
        },
        data: { status: 'OPEN', snoozedUntil: null, missedSince: null },
      });
      if (count !== 1) return false;
      events.push(
        systemEvent(
          row.workspaceId,
          {
            actionId: row.id,
            appId: row.appId,
            type: 'woke',
            status: 'OPEN',
            priority: priorityOf(row.priority),
            impact: row.impact,
          },
          now,
        ),
      );
      return true;
    },
  };
}

const MISSED_WRITES = {
  resolve: {
    counter: 'resolved',
    type: 'resolved',
    status: 'RESOLVED',
    data: (now: Date) => ({
      status: 'RESOLVED',
      resolvedAt: now,
      snoozedUntil: null,
      missedSince: null,
    }),
  },
  verify: {
    counter: 'verified',
    type: 'verified',
    status: 'DONE',
    data: (now: Date) => ({ verifiedAt: now, missedSince: null }),
  },
} as const;

export interface MissedWrite {
  write: ActionWrite;
  counter: 'resolved' | 'verified';
}

function closeWrite(
  workspaceId: string,
  row: ExistingRow,
  planned: (typeof MISSED_WRITES)[keyof typeof MISSED_WRITES],
  now: Date,
): ActionWrite {
  return async (tx, events) => {
    const applied = await updateIfUnchanged(tx, row, planned.data(now));
    if (applied) {
      events.push(
        systemEvent(
          workspaceId,
          {
            actionId: row.id,
            appId: row.appId,
            type: planned.type,
            status: planned.status,
            priority: row.priority,
            impact: row.impact,
          },
          now,
        ),
      );
    }
    return applied;
  };
}

export function missedWrite(
  workspaceId: string,
  row: ExistingRow,
  now: Date,
): PlannedWrite | MissedWrite | null {
  const outcome = nextLifecycle(row, false, now);
  if (outcome.kind !== 'resolve' && outcome.kind !== 'verify') return null;
  if (row.missedSince === null) {
    return {
      counter: 'touched',
      write: (tx) => updateIfUnchanged(tx, row, { missedSince: now }),
    };
  }
  if (!missedOnEarlierDay(row, now)) return null;
  const planned = MISSED_WRITES[outcome.kind];
  return {
    counter: planned.counter,
    write: closeWrite(workspaceId, row, planned, now),
  };
}

async function createWrite(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  detection: ScoredDetection,
  now: Date,
): Promise<{ id: string } | undefined> {
  const [created] = await tx.actionItem.createManyAndReturn({
    data: [
      {
        workspaceId,
        appId: detection.appId,
        keywordId: detection.keywordId,
        rule: detection.rule,
        category: ACTION_RULE_CATEGORY[detection.rule],
        store: detection.store,
        country: detection.country,
        fingerprint: detection.fingerprint,
        status: 'OPEN',
        priority: detection.priority,
        impact: detection.impact,
        formulaVersion: ACTION_FORMULA_VERSION,
        evidence: detection.evidence as unknown as Prisma.InputJsonValue,
        firstSeenAt: now,
        lastSeenAt: now,
      },
    ],
    skipDuplicates: true,
    select: { id: true },
  });
  return created;
}

function updateWrite(
  tx: Prisma.TransactionClient,
  row: ExistingRow,
  detection: ScoredDetection,
  now: Date,
  extra: Prisma.ActionItemUpdateManyMutationInput,
): Promise<boolean> {
  return updateIfUnchanged(tx, row, {
    priority: detection.priority,
    impact: detection.impact,
    formulaVersion: ACTION_FORMULA_VERSION,
    evidence: detection.evidence as unknown as Prisma.InputJsonValue,
    lastSeenAt: now,
    ...clearMissed(row),
    ...extra,
  });
}

function systemEvent(
  workspaceId: string,
  event: SystemEvent,
  now: Date,
): ActionEventInput {
  return {
    workspaceId,
    ...event,
    actor: 'system',
    userId: null,
    snoozedUntil: null,
    reason: null,
    occurredAt: now,
  };
}
