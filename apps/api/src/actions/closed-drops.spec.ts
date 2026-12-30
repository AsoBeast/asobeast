import type { PrismaService } from '../prisma/prisma.service';
import { loadClosedDrops } from './closed-drops';

interface DropRow {
  appId: string;
  fingerprint: string;
  status: 'DISMISSED' | 'DONE' | 'SNOOZED';
  closedAt: Date | null;
  firstSeenAt: Date;
  events: { occurredAt: Date }[];
  evidence: unknown;
}

const drop = (row: Partial<DropRow> = {}): DropRow => ({
  appId: 'app_1',
  fingerprint: 'fp_drop',
  status: 'DISMISSED',
  closedAt: new Date('2026-07-06T09:00:00.000Z'),
  firstSeenAt: new Date('2026-07-04T03:00:00.000Z'),
  events: [],
  evidence: { rule: 'rank.investigate_drop', changedAt: '2026-06-30' },
  ...row,
});

const load = async (rows: readonly DropRow[]) => {
  const findMany = jest.fn(() => Promise.resolve(rows));
  const prisma = { actionItem: { findMany } } as unknown as PrismaService;
  const closed = await loadClosedDrops(prisma, ['app_1', 'app_2']);
  return { closed, findMany };
};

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

  it('answers the day each drop was closed, per app', async () => {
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

  it.each([
    { closedAt: '2026-07-06T09:00:00.000Z', keeps: false },
    { closedAt: '2026-07-12T00:00:00.000Z', keeps: false },
    { closedAt: '2026-07-12T09:00:00.000Z', keeps: true },
    { closedAt: '2026-07-20T09:00:00.000Z', keeps: true },
  ])(
    'counts a drop done on $closedAt as closed for good: $keeps',
    async ({ closedAt, keeps }) => {
      const { closed } = await load([
        drop({ status: 'DONE', closedAt: new Date(closedAt) }),
      ]);

      expect(closed.has('app_1')).toBe(keeps);
    },
  );

  it('leaves out a row without a closing day', async () => {
    const { closed } = await load([drop({ closedAt: null })]);

    expect(closed.size).toBe(0);
  });

  const snoozed = (events: DropRow['events']) =>
    drop({ status: 'SNOOZED', closedAt: null, events });

  it('takes a sleeping drop as last read on the day the snooze was set', async () => {
    const { closed } = await load([
      snoozed([{ occurredAt: new Date('2026-07-05T09:00:00.000Z') }]),
    ]);

    expect(closed.get('app_1')?.get('fp_drop')).toBe('2026-07-05');
  });

  it('takes the day the drop was first seen when nothing recorded the snooze', async () => {
    const { closed } = await load([snoozed([])]);

    expect(closed.get('app_1')?.get('fp_drop')).toBe('2026-07-04');
  });
});
