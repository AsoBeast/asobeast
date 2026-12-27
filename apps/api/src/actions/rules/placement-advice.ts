import {
  ActionEvidence,
  ActionPlacement,
  MetadataField,
  PlacementBlock,
  POSSIBLE_BRAND_BLOCK,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { KeywordPlacement } from '../../metadata/keyword-placements';
import { actionFingerprint } from '../action-fingerprint';
import { scoreImpact } from '../action-impact';
import type { DetectedAction } from '../action-rule';
import {
  MarketPlan,
  PLANNED_WORDS_BLOCK,
  planPlacements,
  PlannedKeyword,
  roomFirst,
} from '../placement-plan';
import type { MarketGrouping } from './plan-groups';

export const MOVE_UNRELEASED_BLOCK: PlacementBlock = 'move-unreleased';

export type PlacementAdvice =
  { placements: ActionPlacement[] } | { blockedBy: PlacementBlock[] };

export const isClean = (placement: KeywordPlacement): boolean =>
  placement.blockedBy.length === 0;

export const inFields =
  (fields: readonly MetadataField[]) =>
  (placement: KeywordPlacement): boolean =>
    fields.includes(placement.field);

export const isBlocked = (
  advice: PlacementAdvice,
): advice is { blockedBy: PlacementBlock[] } => 'blockedBy' in advice;

export const askedFirst = (
  keyword: Pick<TrackedKeywordItem, 'possibleBrand'>,
  advice: PlacementAdvice,
): PlacementAdvice =>
  keyword.possibleBrand && !isBlocked(advice)
    ? { blockedBy: [POSSIBLE_BRAND_BLOCK] }
    : advice;

export const waits = (advice: PlacementAdvice): boolean =>
  isBlocked(advice) && !advice.blockedBy.includes(POSSIBLE_BRAND_BLOCK);

export function waitKeyOf(evidence: unknown): string | null {
  if (typeof evidence !== 'object' || evidence === null) return null;
  const { blockedBy, heldBy } = evidence as {
    blockedBy?: unknown;
    heldBy?: unknown;
  };
  if (blockedBy === undefined && heldBy === undefined) return null;
  return JSON.stringify({
    blockedBy: blockedBy ?? null,
    heldBy: heldBy ?? null,
  });
}

export const explainsWait = (evidence: ActionEvidence): boolean =>
  waitKeyOf(evidence) !== null;

const toActionPlacement = ({
  field,
  words,
  needs,
  free,
  room,
  removes,
  forms,
  keeps,
  otherScript,
}: KeywordPlacement): ActionPlacement => ({
  field,
  words,
  needs,
  free,
  room,
  ...(removes ? { removes } : {}),
  ...(forms ? { forms } : {}),
  ...(keeps ? { keeps } : {}),
  ...(otherScript ? { otherScript } : {}),
});

export function adviceFrom(
  considered: readonly KeywordPlacement[],
  chosen: readonly KeywordPlacement[],
): PlacementAdvice {
  if (chosen.length === 0) {
    return {
      blockedBy: [
        ...new Set(considered.flatMap((placement) => placement.blockedBy)),
      ].sort(),
    };
  }
  return { placements: roomFirst(chosen).map(toActionPlacement) };
}

const placementsOf = (
  detection: DetectedAction,
): readonly ActionPlacement[] | undefined =>
  (detection.evidence as { placements?: ActionPlacement[] }).placements;

function blockedByPlan(
  detection: DetectedAction,
  block: PlacementBlock,
): DetectedAction {
  const evidence = Object.fromEntries(
    Object.entries(detection.evidence).filter(([key]) => key !== 'placements'),
  );
  return {
    ...detection,
    withheld: true,
    evidence: {
      ...evidence,
      blockedBy: [block],
    } as unknown as ActionEvidence,
  };
}

interface PlannedDetections {
  detections: DetectedAction[];
  left: ReadonlyMap<string, MarketPlan>;
}

const plannedKeyword =
  (home: string) =>
  (detection: DetectedAction): PlannedKeyword[] => {
    const placements = placementsOf(detection);
    return !detection.withheld && placements && detection.keywordId
      ? [
          {
            keywordId: detection.keywordId,
            impact: scoreImpact(detection.rule, detection.terms).impact,
            marketOrder: detection.country === home ? '' : detection.country,
            placements,
          },
        ]
      : [];
  };

export function planDetections(
  detections: readonly DetectedAction[],
  startFor: (group: string) => MarketPlan,
  declined: ReadonlySet<string>,
  grouping: MarketGrouping,
): PlannedDetections {
  const plannable = detections.filter(
    (detection) => !declined.has(actionFingerprint(detection)),
  );
  const planned = new Map<string, ActionPlacement[]>();
  const waits = new Map<string, PlacementBlock>();
  const left = new Map<string, MarketPlan>();
  const groupOf = (detection: DetectedAction) =>
    grouping.groupOf(detection.country);
  for (const group of new Set(plannable.map(groupOf))) {
    const plan = planPlacements(
      plannable
        .filter((detection) => groupOf(detection) === group)
        .flatMap(plannedKeyword(grouping.home)),
      startFor(group),
    );
    plan.planned.forEach((placements, keywordId) =>
      planned.set(keywordId, placements),
    );
    plan.waits.forEach((block, keywordId) => waits.set(keywordId, block));
    left.set(group, plan.left);
  }
  return {
    detections: detections.map((detection) => {
      const placements = planned.get(detection.keywordId ?? '');
      if (!placements || detection.withheld) return detection;
      return placements.length > 0
        ? {
            ...detection,
            evidence: { ...detection.evidence, placements } as ActionEvidence,
          }
        : blockedByPlan(
            detection,
            waits.get(detection.keywordId ?? '') ?? PLANNED_WORDS_BLOCK,
          );
    }),
    left,
  };
}
