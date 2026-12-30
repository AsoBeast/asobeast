import type { PrismaService } from '../prisma/prisma.service';
import { loadClosedDrops } from './closed-drops';

interface DropRow {
  appId: string;
  fingerprint: string;
  status: 'DISMISSED' | 'DONE' | 'SNOOZED';
  closedAt: Date | null;
  firstSeenAt: Date;
  events: { occurredAt: Date }[];
}

interface RunRow {
  date: Date;
  completedAt: Date;
}

const NOW = new Date('2026-07-20T03:00:00.000Z');

const ran = (day: string, completedAt = `${day}T03:20:00.000Z`): RunRow => ({
  date: new Date(`${day}T00:00:00.000Z`),
  completedAt: new Date(completedAt),
});

const NIGHTLY = ['2026-07-04', '2026-07-05', '2026-07-06'].map((day) =>
  ran(day),
);

const drop = (row: Partial<DropRow> = {}): DropRow => ({
  appId: 'app_1',
  fingerprint: 'fp_drop',
  status: 'DISMISSED',
  closedAt: new Date('2026-07-06T09:00:00.000Z'),
  firstSeenAt: new Date('2026-07-04T03:00:00.000Z'),
  events: [],
  ...row,
});

const load = async (rows: readonly DropRow[], runs = NIGHTLY) => {
  const findMany = jest.fn(() => Promise.resolve(rows));
  const findRuns = jest.fn(() => Promise.resolve(runs));
  const prisma = {
    actionItem: { findMany },
    dailyRun: { findMany: findRuns },
  } as unknown as PrismaService;
  const closed = await loadClosedDrops(prisma, ['app_1', 'app_2'], NOW);
  return { closed, findMany, findRuns };
};

const toldOn = async (row: DropRow, runs?: RunRow[]) =>
  (await load([row], runs)).closed.get('app_1')?.get('fp_drop');

describe('loadClosedDrops', () => {
  it('reads the dismissed, the snoozed and the done, unverified rank drops of the apps', async () => {
    const { findMany } = await load([]);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: { in: ['app_1', 'app_2'] },
          rule: 'rank.investigate_drop',
          OR: [
            { status: { in: ['DISMISSED', 'SNOOZED'] } },
            { status: 'DONE', verifiedAt: null },
          ],
        },
      }),
    );
  });

  it('reads the finished runs of the days a drop stays in reach, oldest first', async () => {
    const { findRuns } = await load([drop()]);

    expect(findRuns).toHaveBeenCalledWith({
      where: {
        completedAt: { not: null },
        date: { gte: new Date('2026-06-09T03:00:00.000Z') },
      },
      select: { date: true, completedAt: true },
      orderBy: { date: 'asc' },
    });
  });

  it('answers the last day each drop told before it was closed, per app', async () => {
    const { closed } = await load([
      drop(),
      drop({ appId: 'app_2', fingerprint: 'fp_other' }),
    ]);

    expect([...(closed.get('app_1') ?? [])]).toEqual([
      ['fp_drop', '2026-07-06'],
    ]);
    expect([...(closed.get('app_2') ?? [])]).toEqual([
      ['fp_other', '2026-07-06'],
    ]);
  });

  it('counts a drop done early enough to return from its closing day too', async () => {
    expect(await toldOn(drop({ status: 'DONE' }))).toBe('2026-07-06');
  });

  it.each(['DISMISSED', 'DONE'] as const)(
    'counts a drop %s before the run of that day up to the day before',
    async (status) => {
      const closedAt = new Date('2026-07-06T01:00:00.000Z');

      expect(await toldOn(drop({ status, closedAt }))).toBe('2026-07-05');
    },
  );

  it('counts a run that finished after midnight for the day it began', async () => {
    const closedAt = new Date('2026-07-06T02:00:00.000Z');
    const late = [
      ran('2026-07-04', '2026-07-05T01:00:00.000Z'),
      ran('2026-07-05', '2026-07-06T01:00:00.000Z'),
    ];

    expect(await toldOn(drop({ closedAt }), late)).toBe('2026-07-05');
    expect(
      await toldOn(
        drop({ closedAt: new Date('2026-07-06T00:30:00.000Z') }),
        late,
      ),
    ).toBe('2026-07-04');
  });

  it('takes the day before the closing when no finished run is recorded', async () => {
    expect(await toldOn(drop(), [])).toBe('2026-07-05');
  });

  it('leaves out a row without a closing day', async () => {
    const { closed } = await load([drop({ closedAt: null })]);

    expect(closed.size).toBe(0);
  });

  const snoozed = (events: DropRow['events']) =>
    drop({ status: 'SNOOZED', closedAt: null, events });

  it.each([
    { setAt: '2026-07-05T09:00:00.000Z', told: '2026-07-05' },
    { setAt: '2026-07-05T01:00:00.000Z', told: '2026-07-04' },
  ])(
    'takes a drop snoozed at $setAt as last read on $told',
    async ({ setAt, told }) => {
      const row = snoozed([{ occurredAt: new Date(setAt) }]);

      expect(await toldOn(row)).toBe(told);
    },
  );

  it('takes the run before the drop was first seen when nothing recorded the snooze', async () => {
    expect(await toldOn(snoozed([]))).toBe('2026-07-03');
  });
});
