import type {
  ActionEvidence,
  KeywordHoldRule,
  RankInvestigateUnexplainedDropEvidence,
} from '@asobeast/shared';
import type { ActionContext } from '../action-context';
import type { DetectedAction } from '../action-rule';
import { searchChangeWithin } from '../search-change-window';
import {
  detectRankInvestigateUnexplainedDrop,
  UNEXPLAINED_WINDOW_DAYS,
} from './rank-investigate-unexplained-drop';
import { isVolatile, VOLATILITY_WINDOW_DAYS } from './serp-volatility';

export type HeldKeywords = ReadonlyMap<string, KeywordHoldRule>;

export const heldKey = (
  appId: string,
  country: string,
  keywordId: string,
): string => `${appId}:${country}:${keywordId}`;

function droppedKeys(context: ActionContext, now: Date): string[] {
  return detectRankInvestigateUnexplainedDrop(context, now)
    .filter(
      (detection) =>
        !detection.withheld &&
        !searchChangeWithin(
          context,
          detection.appId,
          UNEXPLAINED_WINDOW_DAYS,
          now,
        ),
    )
    .flatMap((detection) =>
      (
        detection.evidence as RankInvestigateUnexplainedDropEvidence
      ).droppedKeywords.map((keyword) =>
        heldKey(detection.appId, detection.country, keyword.keywordId),
      ),
    );
}

function volatileKeys(context: ActionContext, now: Date): string[] {
  return context.apps
    .filter(
      (app) =>
        !searchChangeWithin(context, app.id, VOLATILITY_WINDOW_DAYS, now),
    )
    .flatMap((app) =>
      app.trackedKeywords
        .filter((keyword) =>
          isVolatile(app.volatilityByKeyword.get(keyword.keywordId) ?? null),
        )
        .map((keyword) => heldKey(app.id, keyword.country, keyword.keywordId)),
    );
}

export function heldKeywords(context: ActionContext, now: Date): HeldKeywords {
  return new Map<string, KeywordHoldRule>([
    ...droppedKeys(context, now).map(
      (key) => [key, 'rank.investigate_unexplained_drop'] as const,
    ),
    ...volatileKeys(context, now).map(
      (key) => [key, 'serp.hold_volatile'] as const,
    ),
  ]);
}

export function withHold(
  detection: DetectedAction,
  holds: HeldKeywords,
): DetectedAction {
  const heldBy = holds.get(
    heldKey(detection.appId, detection.country, detection.keywordId ?? ''),
  );
  return heldBy
    ? {
        ...detection,
        evidence: { ...detection.evidence, heldBy } as ActionEvidence,
        withheld: true,
      }
    : detection;
}
