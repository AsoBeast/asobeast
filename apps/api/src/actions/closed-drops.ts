import { Prisma } from '@prisma/client';
import { addDays } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { utcDayOf } from './action-anchors';
import { REGRESSION_WINDOW_DAYS } from './rules/rank-investigate-drop';
import { UNEXPLAINED_WINDOW_DAYS } from './rules/unexplained-drop-market';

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

interface FinishedRun {
  date: Date;
  completedAt: Date | null;
}

const closedAtOf = (row: ClosedDrop): Date | null =>
  row.status === 'SNOOZED'
    ? (row.events[0]?.occurredAt ?? row.firstSeenAt)
    : row.closedAt;

function lastShownDay(closedAt: Date, runs: readonly FinishedRun[]): string {
  const seen = runs.filter(
    ({ completedAt }) => completedAt !== null && completedAt <= closedAt,
  );
  return utcDayOf(seen.at(-1)?.date ?? addDays(closedAt, -1));
}

const finishedRuns = (
  prisma: PrismaService,
  now: Date,
): Promise<FinishedRun[]> =>
  prisma.dailyRun.findMany({
    where: {
      completedAt: { not: null },
      date: {
        gte: addDays(now, -(REGRESSION_WINDOW_DAYS + UNEXPLAINED_WINDOW_DAYS)),
      },
    },
    select: { date: true, completedAt: true },
    orderBy: { date: 'asc' },
  });

export async function loadClosedDrops(
  prisma: PrismaService,
  appIds: readonly string[],
  now: Date,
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
  if (rows.length === 0) return byApp;
  const runs = await finishedRuns(prisma, now);
  for (const row of rows) {
    const closedAt = closedAtOf(row);
    if (closedAt === null) continue;
    const drops = byApp.get(row.appId) ?? new Map<string, string>();
    drops.set(row.fingerprint, lastShownDay(closedAt, runs));
    byApp.set(row.appId, drops);
  }
  return byApp;
}
