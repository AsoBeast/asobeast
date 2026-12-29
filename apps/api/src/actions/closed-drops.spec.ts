import type { PrismaService } from '../prisma/prisma.service';
import { loadClosedDrops } from './closed-drops';

interface DropRow {
  appId: string;
  fingerprint: string;
  status: 'DISMISSED' | 'DONE';
  closedAt: Date | null;
  evidence: unknown;
}

const drop = (row: Partial<DropRow> = {}): DropRow => ({
  appId: 'app_1',
  fingerprint: 'fp_drop',
  status: 'DISMISSED',
  closedAt: new Date('2026-07-06T09:00:00.000Z'),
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
  it('reads the dismissed and the done, unverified rank drops of the apps', async () => {
    const { findMany } = await load([]);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: { in: ['app_1', 'app_2'] },
          rule: 'rank.investigate_drop',
          OR: [{ status: 'DISMISSED' }, { status: 'DONE', verifiedAt: null }],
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
});
