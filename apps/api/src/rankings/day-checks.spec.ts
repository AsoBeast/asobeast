import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import { dayChecks } from './day-checks';

const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

const build = (rows: unknown[] = []) => {
  const $queryRaw = jest
    .fn<Promise<unknown[]>, unknown[]>()
    .mockResolvedValue(rows);
  const $executeRaw = jest
    .fn<Promise<number>, unknown[]>()
    .mockResolvedValue(0);
  const tx = { $queryRaw, $executeRaw };
  const withTransaction = jest.fn((run: (client: typeof tx) => unknown) =>
    run(tx),
  );
  return {
    $queryRaw,
    $executeRaw,
    withTransaction,
    prisma: { withTransaction } as unknown as PrismaService,
  };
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

  it('sorts in memory and compiles nothing, for its own transaction only', async () => {
    const { $executeRaw, $queryRaw, withTransaction, prisma } = build();

    await dayChecks(prisma, {
      appIds: ['one'],
      keywordIds: ['a'],
      days: [day('2026-11-30')],
    });

    const settings = sentSql($executeRaw.mock.calls[0]);
    expect(withTransaction).toHaveBeenCalledTimes(1);
    expect($executeRaw).toHaveBeenCalledTimes(1);
    expect(settings.sql).toContain("set_config('jit', 'off', true)");
    expect(settings.sql).toContain("set_config('work_mem', ");
    expect(settings.values).toEqual(['32MB']);
    expect($executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      $queryRaw.mock.invocationCallOrder[0],
    );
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
    const { withTransaction, prisma } = build();

    expect(
      await dayChecks(prisma, {
        appIds: ['one'],
        keywordIds: ['a'],
        days: [day('2026-11-30')],
        ...missing,
      }),
    ).toEqual([]);
    expect(withTransaction).not.toHaveBeenCalled();
  });
});
