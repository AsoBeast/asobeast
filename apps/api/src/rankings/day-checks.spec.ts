import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import { dayChecks } from './day-checks';

const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

const build = (rows: unknown[] = []) => {
  const $queryRaw = jest
    .fn<Promise<unknown[]>, unknown[]>()
    .mockResolvedValue(rows);
  return { $queryRaw, prisma: { $queryRaw } as unknown as PrismaService };
};

describe('dayChecks', () => {
  it('reads every app and day in one query', async () => {
    const { $queryRaw, prisma } = build();

    await dayChecks(prisma, {
      appIds: ['one', 'two'],
      keywordIds: ['a', 'b'],
      days: [day('2026-11-30'), day('2026-11-23')],
    });

    expect($queryRaw).toHaveBeenCalledTimes(1);
    expect(sentSql($queryRaw.mock.calls[0]).values).toEqual([
      ['2026-11-30', '2026-11-23'],
      ['one', 'two'],
      ['a', 'b'],
    ]);
  });

  it('answers the checks of one app and day in one row', async () => {
    const { prisma } = build([
      {
        date: day('2026-11-30'),
        appId: 'one',
        checks: { keywordIds: ['a', 'b'], positions: [null, 3] },
      },
    ]);

    expect(
      await dayChecks(prisma, {
        appIds: ['one'],
        keywordIds: ['a', 'b'],
        days: [day('2026-11-30')],
      }),
    ).toEqual([
      {
        date: day('2026-11-30'),
        appId: 'one',
        keywordIds: ['a', 'b'],
        positions: [null, 3],
      },
    ]);
  });

  it.each([
    ['app', { appIds: [] }],
    ['keyword', { keywordIds: [] }],
    ['day', { days: [] }],
  ])('asks nothing without one %s', async (_, missing) => {
    const { $queryRaw, prisma } = build();

    expect(
      await dayChecks(prisma, {
        appIds: ['one'],
        keywordIds: ['a'],
        days: [day('2026-11-30')],
        ...missing,
      }),
    ).toEqual([]);
    expect($queryRaw).not.toHaveBeenCalled();
  });
});
