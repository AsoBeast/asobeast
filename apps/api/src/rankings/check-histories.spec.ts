import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import { checkHistories } from './check-histories';

const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

const build = (rows: unknown[] = []) => {
  const $queryRaw = jest
    .fn<Promise<unknown[]>, unknown[]>()
    .mockResolvedValue(rows);
  return { $queryRaw, prisma: { $queryRaw } as unknown as PrismaService };
};

describe('checkHistories', () => {
  it('reads a whole list in one query between the two days', async () => {
    const { $queryRaw, prisma } = build();

    await checkHistories(prisma, 'app', ['a', 'b', 'a'], {
      from: day('2026-11-01'),
      to: day('2026-11-30'),
    });

    expect($queryRaw).toHaveBeenCalledTimes(1);
    expect(sentSql($queryRaw.mock.calls[0]).values).toEqual([
      'app',
      ['a', 'b'],
      '2026-11-01',
      '2026-11-30',
    ]);
  });

  it('reads only the named days', async () => {
    const { $queryRaw, prisma } = build();

    await checkHistories(prisma, 'app', ['a'], {
      in: [day('2026-11-30'), day('2026-11-23')],
    });

    expect(sentSql($queryRaw.mock.calls[0]).values).toEqual([
      'app',
      ['a'],
      ['2026-11-30', '2026-11-23'],
    ]);
  });

  it('asks nothing for an empty list', async () => {
    const { $queryRaw, prisma } = build();

    const histories = await checkHistories(prisma, 'app', [], {
      from: day('2026-11-01'),
    });

    expect(histories.size).toBe(0);
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it('keeps a missed check and an empty search apart', async () => {
    const { prisma } = build([
      {
        keywordId: 'a',
        checks: {
          days: [20_788, 20_787],
          positions: [null, 3],
          depths: [30, 200],
          resultCounts: [0, null],
        },
      },
    ]);

    const histories = await checkHistories(prisma, 'app', ['a'], {
      from: day('2026-11-01'),
    });

    expect(histories.get('a')).toEqual([
      { date: day('2026-12-01'), position: null, depth: 30, resultCount: 0 },
      { date: day('2026-11-30'), position: 3, depth: 200, resultCount: null },
    ]);
  });
});
