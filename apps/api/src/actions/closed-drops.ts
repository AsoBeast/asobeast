import { Prisma } from '@prisma/client';
import { DAY_MS } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { utcDayOf } from './action-anchors';
import { eventFactsOf } from './action-event-facts';
import { ACTION_REOPEN_AFTER_DAYS } from './action-lifecycle';
import { REGRESSION_WINDOW_DAYS } from './rules/rank-investigate-drop';

export type ClosedDrops = ReadonlyMap<string, string>;

const CLOSED_DROP_SELECT = {
  appId: true,
  fingerprint: true,
  status: true,
  closedAt: true,
  firstSeenAt: true,
  evidence: true,
  events: {
    where: { type: 'snoozed' },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: { occurredAt: true },
  },
} satisfies Prisma.ActionItemSelect;

type ClosedDrop = Prisma.ActionItemGetPayload<{
  select: typeof CLOSED_DROP_SELECT;
}>;

function returnsInTime({ status, closedAt, evidence }: ClosedDrop): boolean {
  const { changedAt } = eventFactsOf(evidence);
  if (status !== 'DONE' || closedAt === null || changedAt === null) {
    return false;
  }
  const lastJudgedDay =
    Date.parse(`${changedAt}T00:00:00.000Z`) +
    (REGRESSION_WINDOW_DAYS - 1) * DAY_MS;
  return (
    closedAt.getTime() + ACTION_REOPEN_AFTER_DAYS * DAY_MS <= lastJudgedDay
  );
}

function setAsideAt(row: ClosedDrop): Date | null {
  if (row.status === 'SNOOZED') {
    return row.events[0]?.occurredAt ?? row.firstSeenAt;
  }
  return returnsInTime(row) ? null : row.closedAt;
}

export async function loadClosedDrops(
  prisma: PrismaService,
  appIds: readonly string[],
): Promise<Map<string, ClosedDrops>> {
  const rows = await prisma.actionItem.findMany({
    where: {
      appId: { in: [...appIds] },
      rule: 'rank.investigate_drop',
      OR: [
        { status: { in: ['DISMISSED', 'SNOOZED'] } },
        { status: 'DONE', verifiedAt: null },
      ],
    },
    select: CLOSED_DROP_SELECT,
  });
  const byApp = new Map<string, Map<string, string>>();
  for (const row of rows) {
    const at = setAsideAt(row);
    if (at === null) continue;
    const drops = byApp.get(row.appId) ?? new Map<string, string>();
    drops.set(row.fingerprint, utcDayOf(at));
    byApp.set(row.appId, drops);
  }
  return byApp;
}
