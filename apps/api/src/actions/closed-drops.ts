import { DAY_MS } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { utcDayOf } from './action-anchors';
import { eventFactsOf } from './action-event-facts';
import { ACTION_REOPEN_AFTER_DAYS } from './action-lifecycle';
import { REGRESSION_WINDOW_DAYS } from './rules/rank-investigate-drop';

export type ClosedDrops = ReadonlyMap<string, string>;

interface ClosedDrop {
  status: string;
  closedAt: Date;
  evidence: unknown;
}

function returnsInTime({ status, closedAt, evidence }: ClosedDrop): boolean {
  const { changedAt } = eventFactsOf(evidence);
  if (status !== 'DONE' || changedAt === null) return false;
  const lastJudgedDay =
    Date.parse(`${changedAt}T00:00:00.000Z`) +
    (REGRESSION_WINDOW_DAYS - 1) * DAY_MS;
  return (
    closedAt.getTime() + ACTION_REOPEN_AFTER_DAYS * DAY_MS <= lastJudgedDay
  );
}

export async function loadClosedDrops(
  prisma: PrismaService,
  appIds: readonly string[],
): Promise<Map<string, ClosedDrops>> {
  const rows = await prisma.actionItem.findMany({
    where: {
      appId: { in: [...appIds] },
      rule: 'rank.investigate_drop',
      OR: [{ status: 'DISMISSED' }, { status: 'DONE', verifiedAt: null }],
    },
    select: {
      appId: true,
      fingerprint: true,
      status: true,
      closedAt: true,
      evidence: true,
    },
  });
  const byApp = new Map<string, Map<string, string>>();
  for (const { appId, fingerprint, status, closedAt, evidence } of rows) {
    if (closedAt === null || returnsInTime({ status, closedAt, evidence })) {
      continue;
    }
    const drops = byApp.get(appId) ?? new Map<string, string>();
    drops.set(fingerprint, utcDayOf(closedAt));
    byApp.set(appId, drops);
  }
  return byApp;
}
