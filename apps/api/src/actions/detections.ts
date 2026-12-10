import { ActionRule } from '@asobeast/shared';
import { ActionContext } from './action-context';
import { actionFingerprint } from './action-fingerprint';
import { NO_TERMS, scoreImpact } from './action-impact';
import { ACTION_DETECTORS, DetectedAction } from './action-rule';
import { ScoredDetection } from './action-writes';
import { listingLostIn } from './listing-loss';
import { searchChangeInWindow } from './search-change-hold';

const heldWhileUnjudged = (
  context: ActionContext,
  detection: DetectedAction,
  now: Date,
): DetectedAction =>
  listingLostIn(context, detection) ||
  searchChangeInWindow(context, detection, now)
    ? { ...detection, withheld: true, terms: NO_TERMS }
    : detection;

export function runDetectors(
  context: ActionContext,
  now: Date,
  onRuleError: (rule: ActionRule, error: unknown) => void,
): { detections: DetectedAction[]; evaluated: Set<ActionRule> } {
  const detections: DetectedAction[] = [];
  const evaluated = new Set<ActionRule>();

  for (const detector of ACTION_DETECTORS) {
    try {
      detections.push(
        ...detector
          .detect(context, now)
          .map((detection) => heldWhileUnjudged(context, detection, now)),
      );
      evaluated.add(detector.rule);
    } catch (error) {
      onRuleError(detector.rule, error);
    }
  }
  return { detections, evaluated };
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
