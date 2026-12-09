import { ActionRule } from '@asobeast/shared';
import { ActionContext } from './action-context';
import { actionFingerprint } from './action-fingerprint';
import { NO_TERMS, scoreImpact } from './action-impact';
import { ACTION_DETECTORS, DetectedAction } from './action-rule';
import { ScoredDetection } from './action-writes';
import { listingLostIn } from './listing-loss';

const heldWhileListingLost = (
  context: ActionContext,
  detection: DetectedAction,
): DetectedAction =>
  listingLostIn(context, detection)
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
          .map((detection) => heldWhileListingLost(context, detection)),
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
