import { addDays, toDateKey, utcToday } from '../analytics/days';
import type { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import {
  askedDays,
  dayRowsOf,
  readsDays,
} from '../rankings/day-checks.fixture';
import { type LatestCheck, latestChecks } from './latest-checks';

type Stored = [
  appId: string,
  keywordId: string,
  daysAgo: number,
  position: number | null,
];

const dayAgo = (days: number) => toDateKey(addDays(utcToday(), -days));

const build = (stored: Stored[]) => {
  const checks = stored.map(([appId, keywordId, daysAgo, position]) => ({
    appId,
    keywordId,
    date: addDays(utcToday(), -daysAgo),
    position,
  }));
  const client = {
    $queryRaw: jest.fn((...sent: unknown[]) =>
      Promise.resolve(readsDays(sent) ? dayRowsOf(checks, sent).reverse() : []),
    ),
    $executeRaw: jest.fn().mockResolvedValue(0),
  };
  const prisma = {
    ...client,
    withTransaction: (run: (tx: typeof client) => unknown) => run(client),
  };
  const read = (appIds: string[], keywordIds: string[]) =>
    latestChecks(prisma as unknown as PrismaService, appIds, keywordIds);
  const askedByApp = () =>
    prisma.$queryRaw.mock.calls
      .filter((sent) => !readsDays(sent))
      .map((sent) => sentSql(sent).values.slice(0, 2));
  return { prisma, read, askedByApp };
};

describe('latestChecks', () => {
  it('stops at the first day that answers every keyword of every app', async () => {
    const { prisma, read, askedByApp } = build([
      ['you', 'a', 0, 4],
      ['you', 'a', 1, 9],
      ['rival', 'a', 0, null],
    ]);

    const latest = await read(['you', 'rival'], ['a']);

    expect(latest).toEqual(
      new Map<string, Map<string, LatestCheck>>([
        ['you', new Map([['a', { day: dayAgo(0), position: 4 }]])],
        ['rival', new Map([['a', { day: dayAgo(0), position: null }]])],
      ]),
    );
    expect(askedDays(prisma.$queryRaw)).toEqual([
      { appIds: ['you', 'rival'], days: [dayAgo(-1), dayAgo(0)] },
    ]);
    expect(askedByApp()).toEqual([]);
  });

  it('asks an earlier day only for what the later ones left out', async () => {
    const { prisma, read } = build([
      ['you', 'a', 0, 4],
      ['you', 'b', 0, 5],
      ['rival', 'a', 0, 6],
      ['rival', 'b', 1, 7],
    ]);

    const latest = await read(['you', 'rival'], ['a', 'b']);

    const [, yesterday] = prisma.$queryRaw.mock.calls;
    expect(sentSql(yesterday).values).toEqual([[dayAgo(1)], ['rival'], ['b']]);
    expect(latest.get('rival')?.get('b')).toEqual({
      day: dayAgo(1),
      position: 7,
    });
  });

  it('passes over the days without a check', async () => {
    const { read, askedByApp } = build([['you', 'a', 9, 4]]);

    const latest = await read(['you'], ['a']);

    expect(latest.get('you')?.get('a')).toEqual({
      day: dayAgo(9),
      position: 4,
    });
    expect(askedByApp()).toEqual([]);
  });

  it('goes on app by app after three days with checks', async () => {
    const { prisma, read, askedByApp } = build([
      ['you', 'a', 0, 1],
      ['you', 'b', 1, 2],
      ['you', 'c', 2, 3],
      ['you', 'd', 3, 4],
      ['rival', 'a', 0, 5],
      ['rival', 'b', 0, 6],
      ['rival', 'c', 0, 7],
      ['rival', 'd', 0, 8],
    ]);

    await read(['you', 'rival'], ['a', 'b', 'c', 'd']);

    expect(askedDays(prisma.$queryRaw).map(({ days }) => days)).toEqual([
      [dayAgo(-1), dayAgo(0)],
      [dayAgo(1)],
      [dayAgo(2)],
    ]);
    expect(askedByApp()).toEqual([
      ['you', ['d']],
      ['you', ['d']],
    ]);
  });

  it('passes over a check dated two days ahead when today has one', async () => {
    const { read } = build([
      ['you', 'a', 0, 12],
      ['you', 'a', -2, 3],
    ]);

    const latest = await read(['you'], ['a']);

    expect(latest.get('you')?.get('a')).toEqual({
      day: dayAgo(0),
      position: 12,
    });
  });

  it.each([1, 20, 40])(
    'prefers a check of tomorrow to one of today beside %s competitors',
    async (rivals) => {
      const { read } = build([
        ['you', 'a', 0, 12],
        ['you', 'a', -1, 3],
      ]);
      const others = Array.from({ length: rivals }, (_, index) => `r-${index}`);

      const latest = await read(['you', ...others], ['a']);

      expect(latest.get('you')?.get('a')).toEqual({
        day: dayAgo(-1),
        position: 3,
      });
    },
  );

  it('keeps an app without a check, with nothing in it', async () => {
    const { read } = build([['you', 'a', 0, 4]]);

    const latest = await read(['you', 'newcomer'], ['a']);

    expect(latest.get('newcomer')).toEqual(new Map());
  });

  it('asks nothing without a keyword', async () => {
    const { prisma, read } = build([]);

    expect(await read(['you'], [])).toEqual(new Map([['you', new Map()]]));
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
