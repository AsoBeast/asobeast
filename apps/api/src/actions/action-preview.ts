import { ActionEvidence, ActionRule } from '@asobeast/shared';
import { ActionContext, ActionContextApp } from './action-context';
import { ActionMarketMetadata } from './action-market-metadata';
import { ScoredDetection } from './action-writes';
import {
  dedupeByFingerprint,
  runDetectors,
  scoreDetection,
} from './detections';
import { cannotJudge } from './action-scope';

export interface PreviewedAction {
  rule: ActionRule;
  fingerprint: string;
  appId: string;
  country: string;
  keywordId: string | null;
  discriminator: string | null;
  withheld: boolean;
  evidence: ActionEvidence;
}

export interface ActionPreview {
  resolves: PreviewedAction[];
  opens: PreviewedAction[];
  held: PreviewedAction[];
}

export class RuleFailedError extends Error {
  constructor(rule: ActionRule, cause: unknown) {
    super(
      `rule ${rule} failed: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
}

const throwRuleError = (rule: ActionRule, error: unknown): never => {
  throw new RuleFailedError(rule, error);
};

export const previewedAction = (
  detection: ScoredDetection,
): PreviewedAction => ({
  rule: detection.rule,
  fingerprint: detection.fingerprint,
  appId: detection.appId,
  country: detection.country,
  keywordId: detection.keywordId,
  discriminator: detection.discriminator,
  withheld: detection.withheld === true,
  evidence: detection.evidence,
});

const byRuleThenFingerprint = (
  left: PreviewedAction,
  right: PreviewedAction,
): number =>
  left.rule.localeCompare(right.rule) ||
  left.fingerprint.localeCompare(right.fingerprint);

export function detectActions(
  context: ActionContext,
  now: Date,
): PreviewedAction[] {
  return dedupeByFingerprint(
    runDetectors(context, now, throwRuleError).detections.map(scoreDetection),
  )
    .kept.map(previewedAction)
    .sort(byRuleThenFingerprint);
}

function draftedApp(
  app: ActionContextApp,
  market: ActionMarketMetadata,
): ActionContextApp {
  if (market.country === app.country) {
    return {
      ...app,
      coverage: market.coverage,
      metadataFields: market.fields,
      placements: market.placements,
      subtitleUnread: market.subtitleUnread,
    };
  }
  return {
    ...app,
    marketMetadata: app.marketMetadata.map((entry) =>
      entry.country === market.country ? market : entry,
    ),
  };
}

export function withDraftedMarket(
  context: ActionContext,
  appId: string,
  market: ActionMarketMetadata,
): ActionContext {
  return {
    ...context,
    apps: context.apps.map((app) =>
      app.id === appId ? draftedApp(app, market) : app,
    ),
  };
}

export function previewActions(
  baseline: ActionContext,
  drafted: ActionContext,
  now: Date,
  waiting: readonly PreviewedAction[] = [],
): ActionPreview {
  const before = new Map(
    detectActions(baseline, now).map((action) => [action.fingerprint, action]),
  );
  const after = detectActions(drafted, now);
  const afterByFingerprint = new Map(
    after.map((action) => [action.fingerprint, action]),
  );
  const liveBefore = [...before.values()].filter((action) => !action.withheld);
  const liveFingerprints = new Set(
    liveBefore.map((action) => action.fingerprint),
  );
  const heldBefore = waiting.filter(
    (action) =>
      !before.has(action.fingerprint) && cannotJudge(baseline, action, now),
  );
  return {
    resolves: [...before.values(), ...heldBefore].filter(
      (action) =>
        !afterByFingerprint.has(action.fingerprint) &&
        !cannotJudge(drafted, action, now),
    ),
    opens: after.filter(
      (action) => !action.withheld && !liveFingerprints.has(action.fingerprint),
    ),
    held: liveBefore.flatMap((action) => {
      const next = afterByFingerprint.get(action.fingerprint);
      return next?.withheld ? [next] : [];
    }),
  };
}
