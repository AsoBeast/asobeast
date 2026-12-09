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
  const rawPrisma = () => ({
    $queryRaw: jest.fn().mockResolvedValue([
      {
        appId: 'rival',
        keywordId: 'k1',
        date: new Date('2026-11-03'),
        position: 8,
        depth: 200,
        resultCount: 180,
      },
      {
        appId: 'rival',
        keywordId: 'k1',
        date: new Date('2026-10-02'),
        position: 12,
        depth: 200,
        resultCount: 180,
      },
    ]),
  });

  const loadNewest = (
    prisma: ReturnType<typeof rawPrisma>,
    rivalIds: string[],
    keywordIds: string[],
  ) =>
    newestChecks(prisma as unknown as PrismaService, {
      appId: 'you',
      rivalIds,
      keywordIds,
      through: '2026-11-03',
      perSeries: 4,
    });

  it('reads the newest checks of every app and keyword through a day, and the rival checks on the days of the app, in one query', async () => {
    const prisma = rawPrisma();

    const checks = await loadNewest(prisma, ['rival'], ['k1', 'k2']);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect((prisma.$queryRaw.mock.calls[0] as unknown[]).slice(1)).toEqual([
      ['you', 'rival'],
      ['k1', 'k2'],
      '2026-11-03',
      4,
      'you',
      ['rival'],
    ]);
    expect(
      checks
        .get('k1')
        ?.get('rival')
        ?.map(({ date }) => date),
    ).toEqual(['2026-11-03', '2026-10-02']);
  });

  it('asks nothing without a keyword or a competitor', async () => {
    const prisma = rawPrisma();

    expect(await loadNewest(prisma, ['rival'], [])).toEqual(new Map());
    expect(await loadNewest(prisma, [], ['k1'])).toEqual(new Map());
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});

describe('groupChecks', () => {
  it('answers an empty map for no rows', () => {
    expect(groupChecks([])).toEqual(new Map());
  });
});
