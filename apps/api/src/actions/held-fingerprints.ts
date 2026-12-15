import type {
  ActionRule,
  ActionStatus,
  KeywordPushToTop10Evidence,
  ReviewsInvestigateThemeEvidence,
} from '@asobeast/shared';
import { DAY_MS } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { keywordActionFingerprint } from './action-fingerprint';
import { ACTION_REOPEN_AFTER_DAYS } from './action-lifecycle';
import { themeKey } from './rules/reviews-investigate-theme';

interface HeldActions {
  rule: ActionRule | { in: ActionRule[] };
  status: { not: ActionStatus } | { in: ActionStatus[] };
}

const LIVE_LINT_ACTIONS: HeldActions = {
  rule: 'metadata.fix_lint',
  status: { not: 'RESOLVED' },
};

const SLOT_HOLDING_ACTIONS: HeldActions = {
  rule: {
    in: ['keyword.push_to_top10', 'keyword.prune', 'reviews.investigate_theme'],
  },
  status: { in: ['OPEN', 'SNOOZED'] },
};

const DECLINED_KEYWORD_ACTIONS: HeldActions = {
  rule: { in: ['keyword.add_uncovered', 'keyword.push_to_top10'] },
  status: { in: ['DISMISSED'] },
};

export interface HeldFingerprints {
  lint: Map<string, Set<string>>;
  capped: Map<string, Set<string>>;
  declined: Map<string, Set<string>>;
  moved: Map<string, Set<string>>;
  themes: Map<string, Set<string>>;
}

const groupByApp = (
  rows: readonly { appId: string; key: string }[],
): Map<string, Set<string>> => {
  const byApp = new Map<string, Set<string>>();
  for (const row of rows) {
    const keys = byApp.get(row.appId) ?? new Set<string>();
    keys.add(row.key);
    byApp.set(row.appId, keys);
  }
  return byApp;
};

async function fingerprintsByApp(
  prisma: PrismaService,
  appIds: readonly string[],
  held: HeldActions,
): Promise<Map<string, Set<string>>> {
  const rows = await prisma.actionItem.findMany({
    where: { appId: { in: [...appIds] }, ...held },
    select: { appId: true, fingerprint: true },
  });
  return groupByApp(
    rows.map(({ appId, fingerprint }) => ({ appId, key: fingerprint })),
  );
}

function storedThemeOf(evidence: unknown): string | null {
  const { theme, version } = (evidence ??
    {}) as Partial<ReviewsInvestigateThemeEvidence>;
  return typeof theme === 'string' && typeof version === 'string'
    ? themeKey(theme, version)
    : null;
}

async function storedThemes(
  prisma: PrismaService,
  appIds: readonly string[],
): Promise<Map<string, Set<string>>> {
  const rows = await prisma.actionItem.findMany({
    where: { appId: { in: [...appIds] }, rule: 'reviews.investigate_theme' },
    select: { appId: true, evidence: true },
  });
  return groupByApp(
    rows.flatMap(({ appId, evidence }) => {
      const key = storedThemeOf(evidence);
      return key === null ? [] : [{ appId, key }];
    }),
  );
}

const movesWords = (evidence: unknown): boolean =>
  (evidence as Partial<KeywordPushToTop10Evidence> | null)?.placements?.some(
    (placement) => placement.removes !== undefined,
  ) ?? false;

async function movedFingerprints(
  prisma: PrismaService,
  appIds: readonly string[],
  now: Date,
): Promise<Map<string, Set<string>>> {
  const rows = await prisma.actionItem.findMany({
    where: {
      appId: { in: [...appIds] },
      rule: 'keyword.push_to_top10',
      status: { not: 'DISMISSED' },
      keywordId: { not: null },
      lastSeenAt: {
        gte: new Date(now.getTime() - ACTION_REOPEN_AFTER_DAYS * DAY_MS),
      },
    },
    select: {
      appId: true,
      store: true,
      country: true,
      keywordId: true,
      evidence: true,
    },
  });
  return groupByApp(
    rows.flatMap(({ appId, store, country, keywordId, evidence }) =>
      keywordId !== null && movesWords(evidence)
        ? [
            {
              appId,
              key: keywordActionFingerprint('keyword.add_uncovered', {
                appId,
                store,
                country,
                keywordId,
              }),
            },
          ]
        : [],
    ),
  );
}

export async function loadHeldFingerprints(
  prisma: PrismaService,
  appIds: readonly string[],
  now: Date,
): Promise<HeldFingerprints> {
  const [lint, capped, declined, moved, themes] = await Promise.all([
    fingerprintsByApp(prisma, appIds, LIVE_LINT_ACTIONS),
    fingerprintsByApp(prisma, appIds, SLOT_HOLDING_ACTIONS),
    fingerprintsByApp(prisma, appIds, DECLINED_KEYWORD_ACTIONS),
    movedFingerprints(prisma, appIds, now),
    storedThemes(prisma, appIds),
  ]);
  return { lint, capped, declined, moved, themes };
}
