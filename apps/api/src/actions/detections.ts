import { setImmediate as letRequestsIn } from 'node:timers/promises';
import { ActionRule } from '@asobeast/shared';
import { ActionContext } from './action-context';
import { actionFingerprint } from './action-fingerprint';
import { NO_TERMS, scoreImpact } from './action-impact';
import { ACTION_DETECTORS, DetectedAction } from './action-rule';
import { ScoredDetection } from './action-writes';
import { listingLostIn } from './listing-loss';
import { searchChangeInWindow } from './search-change-hold';
import { unreadListingIn } from './unread-listing';

const heldWhileUnjudged = (
  context: ActionContext,
  detection: DetectedAction,
  now: Date,
): DetectedAction =>
  listingLostIn(context, detection) ||
  unreadListingIn(context, detection) ||
  searchChangeInWindow(context, detection, now)
    ? { ...detection, withheld: true, terms: NO_TERMS }
    : detection;

export type EvaluatedRules = ReadonlyMap<ActionRule, ReadonlySet<string>>;

export const wasEvaluated = (
  evaluated: EvaluatedRules,
  rule: ActionRule,
  appId: string,
): boolean => evaluated.get(rule)?.has(appId) ?? false;

type OnRuleError = (rule: ActionRule, error: unknown, appId: string) => void;

export interface DetectorRun {
  detections: DetectedAction[];
  evaluated: EvaluatedRules;
}

function* detectorSteps(
  context: ActionContext,
  now: Date,
  onRuleError: OnRuleError,
): Generator<undefined, DetectorRun> {
  const detections: DetectedAction[] = [];
  const evaluated = new Map<ActionRule, Set<string>>();
  const appContexts = context.apps.map((app) => ({ ...context, apps: [app] }));

  for (const detector of ACTION_DETECTORS) {
    const appIds = new Set<string>();
    for (const appContext of appContexts) {
      const [{ id: appId }] = appContext.apps;
      try {
        detections.push(
          ...detector
            .detect(appContext, now)
            .map((detection) => heldWhileUnjudged(context, detection, now)),
        );
        appIds.add(appId);
      } catch (error) {
        onRuleError(detector.rule, error, appId);
      }
      yield;
    }
    evaluated.set(detector.rule, appIds);
  }
  return { detections, evaluated };
}

export function runDetectors(
  context: ActionContext,
  now: Date,
  onRuleError: OnRuleError,
): DetectorRun {
  const steps = detectorSteps(context, now, onRuleError);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export async function runDetectorsInTurns(
  context: ActionContext,
  now: Date,
  onRuleError: OnRuleError,
): Promise<DetectorRun> {
  const steps = detectorSteps(context, now, onRuleError);
  let step = steps.next();
  while (!step.done) {
    await letRequestsIn();
    step = steps.next();
  }
  return step.value;
}

export function scoreDetection(detection: DetectedAction): ScoredDetection {
  const { impact, priority } = scoreImpact(detection.rule, detection.terms);
  return {
    ...detection,
    impact,
    priority,
    fingerprint: actionFingerprint({
      rule: detection.rule,
      appId: detection.appId,
      store: detection.store,
      country: detection.country,
      keywordId: detection.keywordId,
      discriminator: detection.discriminator,
    }),
  };
}

export interface DedupedDetections {
  kept: ScoredDetection[];
  dropped: number;
}

const isLive = (detection: ScoredDetection): boolean =>
  detection.withheld !== true;

const beats = (
  candidate: ScoredDetection,
  current: ScoredDetection,
): boolean =>
  isLive(candidate) !== isLive(current)
    ? isLive(candidate)
    : candidate.impact > current.impact;

export function dedupeByFingerprint(
  scored: readonly ScoredDetection[],
): DedupedDetections {
  const byFingerprint = new Map<string, ScoredDetection>();
  for (const detection of scored) {
    const current = byFingerprint.get(detection.fingerprint);
    if (!current || beats(detection, current)) {
      byFingerprint.set(detection.fingerprint, detection);
    }
  }
  const kept = [...byFingerprint.values()];
  return { kept, dropped: scored.length - kept.length };
}
