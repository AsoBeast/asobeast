import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { utcDayOf } from './action-anchors';

export type ClosedDrops = ReadonlyMap<string, string>;

const CLOSED_DROP_SELECT = {
  appId: true,
  fingerprint: true,
  status: true,
  closedAt: true,
  firstSeenAt: true,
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

const setAsideAt = (row: ClosedDrop): Date | null =>
  row.status === 'SNOOZED'
    ? (row.events[0]?.occurredAt ?? row.firstSeenAt)
    : row.closedAt;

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
