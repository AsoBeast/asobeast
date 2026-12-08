import type { ActionRule, ActionStatus } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';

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
}

async function fingerprintsByApp(
  prisma: PrismaService,
  appIds: readonly string[],
  held: HeldActions,
): Promise<Map<string, Set<string>>> {
  const rows = await prisma.actionItem.findMany({
    where: { appId: { in: [...appIds] }, ...held },
    select: { appId: true, fingerprint: true },
  });
  const byApp = new Map<string, Set<string>>();
  for (const row of rows) {
    const fingerprints = byApp.get(row.appId) ?? new Set<string>();
    fingerprints.add(row.fingerprint);
    byApp.set(row.appId, fingerprints);
  }
  return byApp;
}

export async function loadHeldFingerprints(
  prisma: PrismaService,
  appIds: readonly string[],
): Promise<HeldFingerprints> {
  const [lint, capped, declined] = await Promise.all([
    fingerprintsByApp(prisma, appIds, LIVE_LINT_ACTIONS),
    fingerprintsByApp(prisma, appIds, SLOT_HOLDING_ACTIONS),
    fingerprintsByApp(prisma, appIds, DECLINED_KEYWORD_ACTIONS),
  ]);
  return { lint, capped, declined };
}
