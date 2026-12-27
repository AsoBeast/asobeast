import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import { loadSerpDays } from './keyword-serp-days';

interface DayRow {
  keywordId: string;
  day: string;
  apps: string[];
}

const fakePrisma = (latest: Date | null, days: DayRow[] = []) => ({
  $queryRaw: jest
    .fn<Promise<unknown[]>, unknown[]>()
    .mockResolvedValueOnce([{ date: latest }])
    .mockResolvedValueOnce(days),
  serpEntry: { findMany: jest.fn().mockResolvedValue([]) },
});

const load = (prisma: ReturnType<typeof fakePrisma>, keywordIds: string[]) =>
  loadSerpDays(prisma as unknown as PrismaService, keywordIds);

describe('loadSerpDays', () => {
  it('answers an empty map without a query when no keyword is asked for', async () => {
    const prisma = fakePrisma(new Date('2026-10-28'));

    expect(await load(prisma, [])).toEqual(new Map());
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('answers an empty map without reading days when no snapshot exists', async () => {
    const prisma = fakePrisma(null);

    expect(await load(prisma, ['k1'])).toEqual(new Map());
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('reads one row per keyword and day, never one per listed app', async () => {
    const prisma = fakePrisma(new Date('2026-10-28'), [
      { keywordId: 'k1', day: '2026-10-27', apps: ['a', 'b'] },
      { keywordId: 'k1', day: '2026-10-28', apps: ['c'] },
      { keywordId: 'k2', day: '2026-10-28', apps: ['a'] },
    ]);

    const days = await load(prisma, ['k1', 'k2']);

    expect(days).toEqual(
      new Map([
        [
          'k1',
          new Map([
            ['2026-10-27', ['a', 'b']],
            ['2026-10-28', ['c']],
          ]),
        ],
        ['k2', new Map([['2026-10-28', ['a']]])],
      ]),
    );
    expect(prisma.serpEntry.findMany).not.toHaveBeenCalled();
  });

  it('reads the top 10 from eight days before the newest snapshot', async () => {
    const prisma = fakePrisma(new Date('2026-10-28T00:00:00.000Z'));

    await load(prisma, ['k1']);

    expect(prisma.$queryRaw.mock.calls[0].slice(1)).toEqual([['k1']]);
    expect(sentSql(prisma.$queryRaw.mock.calls[1]).values).toEqual([
      ['k1'],
      '2026-10-20',
      10,
    ]);
  });
});
