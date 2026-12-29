import type { ActionRule } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import type { ActionContextApp } from './action-context';
import { actionFingerprint, FingerprintInput } from './action-fingerprint';
import { daysBetween } from './rules/drop-onset';
import { REGRESSION_MIN_VISIBILITY_DROP } from './rules/rank-investigate-drop';

export const ANCHOR_MAX_DAYS = 42;
export const RANK_ANCHOR_MAX_DAYS = 27;
export const KEYWORD_ANCHOR_MAX_DAYS = 14;

export const ANCHORED_RULES = [
  'rank.investigate_unexplained_drop',
  'conversion.investigate_drop',
  'reviews.investigate_rating_decline',
] as const satisfies readonly ActionRule[];

export type AnchoredRule = (typeof ANCHORED_RULES)[number];

export const ANCHOR_MAX_DAYS_BY_RULE: Readonly<Record<AnchoredRule, number>> = {
  'rank.investigate_unexplained_drop': RANK_ANCHOR_MAX_DAYS,
  'conversion.investigate_drop': ANCHOR_MAX_DAYS,
  'reviews.investigate_rating_decline': ANCHOR_MAX_DAYS,
};

export interface ActionAnchor {
  since: string;
  evidence: unknown;
}

export type AnchorsByFingerprint = ReadonlyMap<string, ActionAnchor>;

export const utcDayOf = (date: Date): string => date.toISOString().slice(0, 10);

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function sinceOf(evidence: unknown): string | null {
  if (typeof evidence !== 'object' || evidence === null) return null;
  const since = (evidence as Record<string, unknown>).since;
  return typeof since === 'string' && DAY_PATTERN.test(since) ? since : null;
}

export function isSmallRankFall(evidence: unknown): boolean {
  return (
    typeof evidence === 'object' &&
    evidence !== null &&
    'visibilityDelta' in evidence &&
    typeof evidence.visibilityDelta === 'number' &&
    evidence.visibilityDelta > 0 &&
    evidence.visibilityDelta < REGRESSION_MIN_VISIBILITY_DROP
  );
}

export const isAnchoredRule = (rule: string): rule is AnchoredRule =>
  (ANCHORED_RULES as readonly string[]).includes(rule);

export async function loadAnchors(
  prisma: PrismaService,
  appIds: readonly string[],
): Promise<Map<string, AnchorsByFingerprint>> {
  const rows = await prisma.actionItem.findMany({
    where: {
      appId: { in: [...appIds] },
      rule: { in: [...ANCHORED_RULES] },
      OR: [
        { status: { in: ['OPEN', 'SNOOZED'] } },
        { status: 'DONE', verifiedAt: null },
      ],
    },
    select: {
      appId: true,
      fingerprint: true,
      firstSeenAt: true,
      evidence: true,
    },
  });
  const byApp = new Map<string, Map<string, ActionAnchor>>();
  for (const row of rows) {
    const anchors = byApp.get(row.appId) ?? new Map<string, ActionAnchor>();
    anchors.set(row.fingerprint, {
      since: sinceOf(row.evidence) ?? utcDayOf(row.firstSeenAt),
      evidence: row.evidence,
    });
    byApp.set(row.appId, anchors);
  }
  return byApp;
}

export const anchorExpired = (
  anchor: ActionAnchor,
  now: Date,
  maxDays: number,
): boolean => daysBetween(anchor.since, utcDayOf(now)) > maxDays;

export const smallRankFallRanOut = (anchor: ActionAnchor, now: Date): boolean =>
  isSmallRankFall(anchor.evidence) &&
  anchorExpired(anchor, now, KEYWORD_ANCHOR_MAX_DAYS);

export function anchorOf(
  app: ActionContextApp,
  subject: FingerprintInput,
  now: Date,
  maxDays: number,
): ActionAnchor | null {
  const anchor = app.anchors.get(actionFingerprint(subject));
  return anchor === undefined || anchorExpired(anchor, now, maxDays)
    ? null
    : anchor;
}
