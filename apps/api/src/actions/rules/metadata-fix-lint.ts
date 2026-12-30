import {
  LintSeverity,
  MetadataField,
  MetadataFieldAudit,
  MetadataFixLintEvidence,
} from '@asobeast/shared';
import type { ActionContext, ActionContextApp } from '../action-context';
import { clampUnit } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { actionFingerprint } from '../action-fingerprint';
import { appListings } from '../action-market-metadata';
import { listingLost } from '../listing-loss';

export const LINT_ACTION_SEVERITY: LintSeverity = 'error';
export const LINT_FIELD_REACH: Record<MetadataField, number> = {
  title: 0.8,
  subtitle: 0.6,
  shortDescription: 0.6,
  keywordField: 0.5,
  description: 0.3,
  promotionalText: 0.2,
  whatsNew: 0.2,
};
export const LINT_BASE_SEVERITY = 0.6;
export const LINT_SEVERITY_STEP = 0.2;

function actionIssues(
  audit: MetadataFieldAudit,
): MetadataFixLintEvidence['issues'] {
  return audit.issues
    .filter((issue) => issue.severity === LINT_ACTION_SEVERITY)
    .map((issue) => ({
      rule: issue.rule,
      message: issue.message,
      offendingText: issue.offendingText ?? null,
    }));
}

function detectField(
  app: ActionContextApp,
  country: string,
  audit: MetadataFieldAudit,
): DetectedAction | null {
  const issues = actionIssues(audit);
  if (issues.length === 0) return null;

  const evidence: MetadataFixLintEvidence = {
    rule: 'metadata.fix_lint',
    field: audit.field,
    chars: audit.chars,
    limit: audit.limit,
    issues,
  };
  return {
    rule: 'metadata.fix_lint',
    appId: app.id,
    store: app.store,
    country,
    keywordId: null,
    discriminator: audit.field,
    terms: {
      reach: LINT_FIELD_REACH[audit.field],
      severity: clampUnit(
        LINT_BASE_SEVERITY + LINT_SEVERITY_STEP * (issues.length - 1),
      ),
      confidence: 1,
    },
    evidence,
  };
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : '';

const issueKey = (issue: unknown): string | null =>
  isRecord(issue) && textOf(issue.offendingText) !== ''
    ? `${textOf(issue.rule)}~${textOf(issue.offendingText)}`
    : null;

export const lintFieldOf = (evidence: unknown): string | null =>
  isRecord(evidence) &&
  evidence.rule === 'metadata.fix_lint' &&
  typeof evidence.field === 'string'
    ? evidence.field
    : null;

export function lintProblemOf(evidence: unknown): string | null {
  const field = lintFieldOf(evidence);
  if (
    field === null ||
    !isRecord(evidence) ||
    !Array.isArray(evidence.issues)
  ) {
    return null;
  }
  const issues = evidence.issues.map(issueKey);
  if (issues.some((issue) => issue === null)) return null;
  return [field, ...issues].join('~');
}

function problemKey(audit: MetadataFieldAudit): string {
  const issues = actionIssues(audit).map(
    (issue) => `${issue.rule}~${issue.offendingText ?? ''}`,
  );
  return [audit.field, audit.value ?? '', ...issues].join('~');
}

function reportingMarket(
  app: ActionContextApp,
  shown: readonly DetectedAction[],
): DetectedAction {
  const listed = shown.filter(
    (detection) => !listingLost(app, detection.rule, detection.country),
  );
  const candidates = listed.length > 0 ? listed : shown;
  return (
    candidates.find((detection) =>
      app.heldLintFingerprints.has(actionFingerprint(detection)),
    ) ?? candidates[0]
  );
}

function detectForApp(app: ActionContextApp): DetectedAction[] {
  const shownByProblem = new Map<string, DetectedAction[]>();
  for (const { country, fields } of appListings(app)) {
    for (const audit of fields) {
      const detection = detectField(app, country, audit);
      if (detection === null) continue;
      const key = problemKey(audit);
      shownByProblem.set(key, [...(shownByProblem.get(key) ?? []), detection]);
    }
  }
  return [...shownByProblem.values()].map((shown) =>
    reportingMarket(app, shown),
  );
}

export function detectMetadataFixLint(
  context: ActionContext,
): DetectedAction[] {
  return context.apps.flatMap(detectForApp);
}

export const metadataFixLintDetector: ActionDetector = {
  rule: 'metadata.fix_lint',
  detect: detectMetadataFixLint,
};
