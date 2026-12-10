import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ActionPriority,
  ActionRule,
  ActionStatus,
  DailyBudget,
  isActionRule,
} from '@asobeast/shared';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { ActionContext, ActionContextLoader } from './action-context';
import { ActionEventInput, ActionEventRecorder } from './action-events';
import { lockActions } from './action-locks';
import { ExistingAction } from './action-lifecycle';
import {
  ActionWrite,
  ExistingRow,
  heldWrite,
  touchWrite,
  wakeWrite,
  lifecycleWrite,
  missedWrite,
  MissedWrite,
  PlannedWrite,
  ScoredDetection,
  WAITING_STATUSES,
} from './action-writes';
import { firedLifecycle } from './action-damping';
import { priorityOf } from './actions.mapper';
import {
  dedupeByFingerprint,
  runDetectors,
  scoreDetection,
} from './detections';
import {
  EVENT_FACT_RULES,
  eventFactsOf,
  NO_EVENT_FACTS,
} from './action-event-facts';
import { cannotConfirm, cannotJudge } from './action-scope';
import { waitKeyOf } from './rules/placement-advice';

interface StoredStatus {
  id: string;
  rule: string;
  status: string;
}

const keepsEventFacts = (row: StoredStatus): boolean =>
  row.status === 'DONE' &&
  (EVENT_FACT_RULES as readonly string[]).includes(row.rule);

const readsStoredEvidence = (row: StoredStatus): boolean =>
  WAITING_STATUSES.has(row.status as ActionStatus) || keepsEventFacts(row);

export interface OpenedAction {
  id: string;
  workspaceId: string;
  fingerprint: string;
  appId: string;
  keywordId: string | null;
  rule: ActionRule;
  priority: ActionPriority;
  impact: number;
  firstSeenAt: Date;
  reopened: boolean;
}

interface SurfacedDetection {
  detection: ScoredDetection;
  reopened: boolean;
}

interface PlannedStep {
  appId: string;
  actionId: string | null;
  write: ActionWrite;
  counter: PlannedWrite['counter'] | MissedWrite['counter'];
  surfaced: SurfacedDetection | null;
}

export interface ActionGenerationResult {
  opened: number;
  refreshed: number;
  reopened: number;
  resolved: number;
  verified: number;
  touched: number;
  suppressedByCap: number;
  durationMs: number;
  openedActions: OpenedAction[];
}

const EMPTY_RESULT = (durationMs: number): ActionGenerationResult => ({
  opened: 0,
  refreshed: 0,
  reopened: 0,
  resolved: 0,
  verified: 0,
  touched: 0,
  suppressedByCap: 0,
  durationMs,
  openedActions: [],
});

export const emptyActionRun = (): ActionGenerationResult => EMPTY_RESULT(0);

function heldSteps(
  scored: readonly ScoredDetection[],
  existing: ReadonlyMap<string, ExistingRow>,
  now: Date,
): PlannedStep[] {
  return scored.flatMap((detection) => {
    const row = existing.get(detection.fingerprint);
    const planned =
      row && detection.withheld ? heldWrite(row, detection, now) : null;
    return row && planned
      ? [{ ...planned, appId: row.appId, actionId: row.id, surfaced: null }]
      : [];
  });
}

function stepsByApp(steps: readonly PlannedStep[]): Map<string, PlannedStep[]> {
  const groups = new Map<string, PlannedStep[]>();
  for (const step of steps) {
    groups.set(step.appId, [...(groups.get(step.appId) ?? []), step]);
  }
  return groups;
}

function cappedSteps(
  live: readonly ScoredDetection[],
  kept: readonly ScoredDetection[],
  existing: ReadonlyMap<string, ExistingRow>,
  now: Date,
): PlannedStep[] {
  const passed = new Set(kept.map((detection) => detection.fingerprint));
  return live.flatMap((detection) => {
    const row = existing.get(detection.fingerprint);
    return row && !passed.has(detection.fingerprint)
      ? [
          {
            ...touchWrite(row, now),
            appId: row.appId,
            actionId: row.id,
            surfaced: null,
          },
        ]
      : [];
  });
}

@Injectable()
export class ActionsGenerator {
  private readonly logger = new Logger(ActionsGenerator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly loader: ActionContextLoader,
    private readonly recorder: ActionEventRecorder,
  ) {}

  async generateForWorkspace(
    budget: DailyBudget,
    now = new Date(),
  ): Promise<ActionGenerationResult> {
    const started = Date.now();
    const woken = await this.wakeExpiredSnoozes(now);
    const context = await this.loader.load(budget, now);

    const { detections, evaluated } = runDetectors(
      context,
      now,
      (rule, error) => this.logger.error(`actions rule ${rule} failed`, error),
    );
    const { kept: scored, dropped } = dedupeByFingerprint(
      detections.map(scoreDetection),
    );
    if (dropped > 0) {
      this.logger.warn(
        `actions run dropped ${dropped} duplicate detection${dropped === 1 ? '' : 's'}`,
      );
    }
    const existing = await this.loadExisting(context.workspaceId);

    const result = await this.reconcile(
      context,
      scored,
      existing,
      evaluated,
      now,
    );
    result.touched += woken;
    result.durationMs = Date.now() - started;

    this.logger.log(
      `actions run ${JSON.stringify({
        opened: result.opened,
        refreshed: result.refreshed,
        reopened: result.reopened,
        resolved: result.resolved,
        verified: result.verified,
        touched: result.touched,
        suppressedByCap: result.suppressedByCap,
        durationMs: result.durationMs,
      })}`,
    );
    return result;
  }

  private async wakeExpiredSnoozes(now: Date): Promise<number> {
    const rows = await this.prisma.actionItem.findMany({
      where: { status: 'SNOOZED', snoozedUntil: { lte: now } },
      select: {
        id: true,
        workspaceId: true,
        appId: true,
        priority: true,
        impact: true,
        snoozedUntil: true,
      },
    });
    const steps = rows.flatMap(({ snoozedUntil, ...row }) =>
      snoozedUntil
        ? [
            {
              ...wakeWrite({ ...row, snoozedUntil }, now),
              appId: row.appId,
              actionId: row.id,
              surfaced: null,
            },
          ]
        : [],
    );
    const applied = await this.applySteps(steps);
    return applied.length;
  }

  private async loadExisting(
    workspaceId: string,
  ): Promise<Map<string, ExistingRow>> {
    const rows = await this.prisma.actionItem.findMany({
      where: { workspaceId },
      select: {
        id: true,
        fingerprint: true,
        rule: true,
        appId: true,
        country: true,
        status: true,
        priority: true,
        impact: true,
        lastSeenAt: true,
        closedAt: true,
        verifiedAt: true,
        snoozedUntil: true,
        reopenCount: true,
        resolvedAt: true,
        missedSince: true,
        keywordId: true,
      },
    });
    const evidence = await this.loadStoredEvidence(rows);
    return new Map(
      rows.map((row) => [
        row.fingerprint,
        {
          id: row.id,
          fingerprint: row.fingerprint,
          rule: row.rule,
          appId: row.appId,
          country: row.country,
          priority: priorityOf(row.priority),
          impact: row.impact,
          status: row.status as ExistingAction['status'],
          lastSeenAt: row.lastSeenAt,
          closedAt: row.closedAt,
          verifiedAt: row.verifiedAt,
          snoozedUntil: row.snoozedUntil,
          reopenCount: row.reopenCount,
          resolvedAt: row.resolvedAt,
          missedSince: row.missedSince,
          keywordId: row.keywordId,
          waitKey: waitKeyOf(evidence.get(row.fingerprint)),
          facts: keepsEventFacts(row)
            ? eventFactsOf(evidence.get(row.fingerprint))
            : NO_EVENT_FACTS,
        },
      ]),
    );
  }

  private async loadStoredEvidence(
    stored: readonly StoredStatus[],
  ): Promise<Map<string, unknown>> {
    const ids = stored.filter(readsStoredEvidence).map((row) => row.id);
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.actionItem.findMany({
      where: { id: { in: ids } },
      select: { fingerprint: true, evidence: true },
    });
    return new Map(rows.map((row) => [row.fingerprint, row.evidence]));
  }

  private capNewDetections(
    scored: ScoredDetection[],
    existing: Map<string, ExistingRow>,
    now: Date,
  ): { kept: ScoredDetection[]; suppressedByCap: number } {
    const cap = this.config.get('ACTIONS_MAX_OPEN_PER_APP', { infer: true });
    const openedPerApp = new Map<string, number>();
    const kept: ScoredDetection[] = [];
    let suppressedByCap = 0;

    const ordered = [...scored].sort(
      (left, right) =>
        right.impact - left.impact ||
        left.fingerprint.localeCompare(right.fingerprint),
    );

    for (const detection of ordered) {
      const row = existing.get(detection.fingerprint);
      if (row && firedLifecycle(row, now).kind !== 'reopen') {
        kept.push(detection);
        continue;
      }
      const used = openedPerApp.get(detection.appId) ?? 0;
      if (used >= cap) {
        suppressedByCap += 1;
        continue;
      }
      openedPerApp.set(detection.appId, used + 1);
      kept.push(detection);
    }
    return { kept, suppressedByCap };
  }

  private async reconcile(
    context: ActionContext,
    scored: ScoredDetection[],
    existing: Map<string, ExistingRow>,
    evaluated: Set<ActionRule>,
    now: Date,
  ): Promise<ActionGenerationResult> {
    const result = EMPTY_RESULT(0);
    if (scored.length === 0 && existing.size === 0) {
      return result;
    }

    const live = scored.filter((detection) => !detection.withheld);
    const { kept, suppressedByCap } = this.capNewDetections(
      live,
      existing,
      now,
    );
    result.suppressedByCap = suppressedByCap;

    const detected = new Set(scored.map((detection) => detection.fingerprint));
    const steps: PlannedStep[] = [];

    for (const detection of kept) {
      const row = existing.get(detection.fingerprint) ?? null;
      const planned = lifecycleWrite(context.workspaceId, row, detection, now);
      if (planned) steps.push(detectionStep(planned, row, detection));
    }

    steps.push(...heldSteps(scored, existing, now));
    steps.push(...cappedSteps(live, kept, existing, now));

    const loaded = new Set(context.apps.map((app) => app.id));
    for (const row of existing.values()) {
      if (detected.has(row.fingerprint) || !loaded.has(row.appId)) continue;
      if (cannotJudge(context, row)) continue;
      if (row.status === 'DONE' && cannotConfirm(context, row, now)) continue;
      const rule = row.rule;
      if (!isActionRule(rule) || !evaluated.has(rule)) continue;
      const planned = missedWrite(context.workspaceId, row, now);
      if (!planned) continue;
      steps.push({
        ...planned,
        appId: row.appId,
        actionId: row.id,
        surfaced: null,
      });
    }

    const applied = await this.applySteps(steps);
    for (const step of applied) result[step.counter] += 1;
    result.openedActions = await this.resolveOpened(
      context.workspaceId,
      applied.flatMap((step) => (step.surfaced ? [step.surfaced] : [])),
    );
    return result;
  }

  private async applySteps(steps: PlannedStep[]): Promise<PlannedStep[]> {
    if (steps.length === 0) return [];
    const groups = stepsByApp(steps);
    const applied: PlannedStep[] = [];
    const failures: unknown[] = [];
    for (const [appId, appSteps] of groups) {
      try {
        applied.push(...(await this.applyAppSteps(appSteps)));
      } catch (error) {
        failures.push(error);
        this.logger.error(`actions run could not save app ${appId}`, error);
      }
    }
    if (failures.length === groups.size) throw failures[0];
    return applied;
  }

  private applyAppSteps(steps: PlannedStep[]): Promise<PlannedStep[]> {
    return this.prisma.withTransaction(async (tx) => {
      await lockActions(
        tx,
        steps.flatMap((step) => step.actionId ?? []),
      );
      const events: ActionEventInput[] = [];
      const applied: PlannedStep[] = [];
      for (const step of steps) {
        if (await step.write(tx, events)) applied.push(step);
      }
      await this.recorder.record(tx, events);
      return applied;
    });
  }

  private async resolveOpened(
    workspaceId: string,
    opened: SurfacedDetection[],
  ): Promise<OpenedAction[]> {
    if (opened.length === 0) return [];
    const rows = await this.prisma.actionItem.findMany({
      where: {
        workspaceId,
        fingerprint: {
          in: opened.map(({ detection }) => detection.fingerprint),
        },
      },
      select: { id: true, fingerprint: true, firstSeenAt: true },
    });
    const byFingerprint = new Map(rows.map((row) => [row.fingerprint, row]));

    return opened.flatMap(({ detection, reopened }) => {
      const row = byFingerprint.get(detection.fingerprint);
      if (!row) return [];
      return [
        {
          id: row.id,
          workspaceId,
          fingerprint: detection.fingerprint,
          appId: detection.appId,
          keywordId: detection.keywordId,
          rule: detection.rule,
          priority: detection.priority,
          impact: detection.impact,
          firstSeenAt: row.firstSeenAt,
          reopened,
        },
      ];
    });
  }
}

function detectionStep(
  planned: PlannedWrite,
  row: ExistingRow | null,
  detection: ScoredDetection,
): PlannedStep {
  const surfaced =
    planned.counter === 'opened' || planned.counter === 'reopened';
  return {
    ...planned,
    appId: detection.appId,
    actionId: row?.id ?? null,
    surfaced: surfaced
      ? { detection, reopened: planned.counter === 'reopened' }
      : null,
  };
}

export function mergeActionRuns(
  total: ActionGenerationResult,
  run: ActionGenerationResult,
): ActionGenerationResult {
  return {
    opened: total.opened + run.opened,
    refreshed: total.refreshed + run.refreshed,
    reopened: total.reopened + run.reopened,
    resolved: total.resolved + run.resolved,
    verified: total.verified + run.verified,
    touched: total.touched + run.touched,
    suppressedByCap: total.suppressedByCap + run.suppressedByCap,
    durationMs: total.durationMs + run.durationMs,
    openedActions: [...total.openedActions, ...run.openedActions],
  };
}
