import { PrismaService } from '../prisma/prisma.service';
import {
  groupChecks,
  newestChecks,
  recentChecks,
} from './competitor-recent-checks';

const fakePrisma = (
  rows: {
    appId: string;
    keywordId: string;
    date: Date;
    position: number | null;
    depth: number;
    resultCount: number | null;
  }[] = [],
) => ({ keywordRanking: { findMany: jest.fn().mockResolvedValue(rows) } });

const load = (
  prisma: ReturnType<typeof fakePrisma>,
  appIds: string[],
  keywordIds: string[],
) =>
  recentChecks(
    prisma as unknown as PrismaService,
    appIds,
    keywordIds,
    '2026-10-26',
  );

describe('recentChecks', () => {
  it('reads the checks of every app since the first day in one query', async () => {
    const prisma = fakePrisma();

    await load(prisma, ['you', 'rival'], ['k1', 'k2']);

    expect(prisma.keywordRanking.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.keywordRanking.findMany).toHaveBeenCalledWith({
      where: {
        appId: { in: ['you', 'rival'] },
        keywordId: { in: ['k1', 'k2'] },
        date: { gte: new Date('2026-10-26T00:00:00.000Z') },
      },
      orderBy: { date: 'desc' },
      select: {
        appId: true,
        keywordId: true,
        date: true,
        position: true,
        depth: true,
        resultCount: true,
      },
    });
  });

  it('groups the checks by keyword and app, newest first', async () => {
    const prisma = fakePrisma([
      {
        appId: 'you',
        keywordId: 'k1',
        date: new Date('2026-11-03'),
        position: 4,
        depth: 200,
        resultCount: 180,
      },
      {
        appId: 'rival',
        keywordId: 'k1',
        date: new Date('2026-11-03'),
        position: null,
        depth: 200,
        resultCount: 0,
      },
      {
        appId: 'you',
        keywordId: 'k1',
        date: new Date('2026-11-02'),
        position: 6,
        depth: 200,
        resultCount: 180,
      },
      {
        appId: 'you',
        keywordId: 'k2',
        date: new Date('2026-11-02'),
        position: 9,
        depth: 150,
        resultCount: 150,
      },
    ]);

    expect(await load(prisma, ['you', 'rival'], ['k1', 'k2'])).toEqual(
      new Map([
        [
          'k1',
          new Map([
            [
              'you',
              [
                {
                  date: '2026-11-03',
                  position: 4,
                  depth: 200,
                  resultCount: 180,
                },
                {
                  date: '2026-11-02',
                  position: 6,
                  depth: 200,
                  resultCount: 180,
                },
              ],
            ],
            [
              'rival',
              [
                {
                  date: '2026-11-03',
                  position: null,
                  depth: 200,
                  resultCount: 0,
                },
              ],
            ],
          ]),
        ],
        [
          'k2',
          new Map([
            [
              'you',
              [
                {
                  date: '2026-11-02',
                  position: 9,
                  depth: 150,
                  resultCount: 150,
                },
              ],
            ],
          ]),
        ],
      ]),
    );
  });

  it('asks nothing without a keyword', async () => {
    const prisma = fakePrisma();

    expect(await load(prisma, ['you', 'rival'], [])).toEqual(new Map());
    expect(prisma.keywordRanking.findMany).not.toHaveBeenCalled();
  });

  it('asks nothing without a competitor', async () => {
    const prisma = fakePrisma();

    expect(await load(prisma, ['you'], ['k1'])).toEqual(new Map());
    expect(prisma.keywordRanking.findMany).not.toHaveBeenCalled();
  });
});

describe('newestChecks', () => {
  const check = (appId: string, date: string, keywordId = 'k1') => ({
    appId,
    keywordId,
    date: new Date(date),
    position: 8,
    depth: 200,
    resultCount: 180,
  });

  const series = (appId: string, days: number, keywordId = 'k1') =>
    ['2026-11-03', '2026-11-02', '2026-11-01', '2026-10-31']
      .slice(0, days)
      .map((date) => check(appId, date, keywordId));

  const build = (
    recent: ReturnType<typeof check>[],
    older: ReturnType<typeof check>[] = [],
  ) => ({
    keywordRanking: { findMany: jest.fn().mockResolvedValue(recent) },
    $queryRaw: jest.fn().mockResolvedValue(older),
  });

  const loadNewest = (
    prisma: ReturnType<typeof build>,
    rivalIds: string[],
    keywordIds: string[],
  ) =>
    newestChecks(prisma as unknown as PrismaService, {
      appId: 'you',
      rivalIds,
      keywordIds,
      since: '2026-11-02',
      through: '2026-11-03',
      earlier: 2,
    });

  const gapsOf = (prisma: ReturnType<typeof build>) =>
    (prisma.$queryRaw.mock.calls as unknown[][]).map(
      ([, appIds, keywordIds]) => ({
        appIds,
        keywordIds,
      }),
    );

  const daysOf = (
    checks: Awaited<ReturnType<typeof newestChecks>>,
    appId: string,
  ) =>
    checks
      .get('k1')
      ?.get(appId)
      ?.map(({ date }) => date);

  it('reads one bounded window when every moving series is full', async () => {
    const prisma = build([...series('you', 4), ...series('rival', 4)]);

    const checks = await loadNewest(prisma, ['rival'], ['k1', 'k2']);

    expect(prisma.keywordRanking.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.keywordRanking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: { in: ['you', 'rival'] },
          keywordId: { in: ['k1', 'k2'] },
          date: {
            gte: new Date('2026-10-30T00:00:00.000Z'),
            lte: new Date('2026-11-03T00:00:00.000Z'),
          },
        },
      }),
    );
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(daysOf(checks, 'rival')).toHaveLength(4);
  });

  it('reads further back for every app when the own series is short', async () => {
    const prisma = build(
      [...series('you', 1), ...series('rival', 4)],
      [check('you', '2026-09-01'), check('rival', '2026-09-01')],
    );

    const checks = await loadNewest(prisma, ['rival'], ['k1']);

    expect(gapsOf(prisma)).toEqual([
      { appIds: ['you', 'rival'], keywordIds: ['k1'] },
    ]);
    expect(daysOf(checks, 'you')).toEqual(['2026-11-03', '2026-09-01']);
    expect(daysOf(checks, 'rival')?.at(-1)).toBe('2026-09-01');
  });

  it('reads further back for a short rival alone when the own series is full', async () => {
    const prisma = build([
      ...series('you', 4),
      ...series('steady', 4),
      ...series('newcomer', 1),
      ...series('you', 2, 'k2'),
    ]);

    await loadNewest(prisma, ['steady', 'newcomer'], ['k1', 'k2']);

    expect(gapsOf(prisma)).toEqual([
      { appIds: ['you', 'steady', 'newcomer'], keywordIds: ['k2'] },
      { appIds: ['newcomer'], keywordIds: ['k1'] },
    ]);
  });

  it('reads further back for a series with one check before the day', async () => {
    const prisma = build([...series('you', 4), ...series('rival', 3)]);

    await loadNewest(prisma, ['rival'], ['k1']);

    expect(gapsOf(prisma)).toEqual([{ appIds: ['rival'], keywordIds: ['k1'] }]);
  });

  it('leaves a short series without a check since the day as it is', async () => {
    const prisma = build([...series('you', 4), check('rival', '2026-11-01')]);

    await loadNewest(prisma, ['rival'], ['k1']);

    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('asks nothing without a keyword or a competitor', async () => {
    const prisma = build([]);

    expect(await loadNewest(prisma, ['rival'], [])).toEqual(new Map());
    expect(await loadNewest(prisma, [], ['k1'])).toEqual(new Map());
    expect(prisma.keywordRanking.findMany).not.toHaveBeenCalled();
  });
});

describe('groupChecks', () => {
  it('answers an empty map for no rows', () => {
    expect(groupChecks([])).toEqual(new Map());
  });
});
