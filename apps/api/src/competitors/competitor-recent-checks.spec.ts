import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import {
  historyRowsOf,
  historyWindows,
} from '../rankings/check-histories.fixture';
import { askedDays, dayRowsOf } from '../rankings/day-checks.fixture';
import { newestChecks, recentChecks } from './competitor-recent-checks';

interface StoredCheck {
  appId: string;
  keywordId: string;
  date: Date;
  position: number | null;
  depth: number;
  resultCount: number | null;
}

const looksBack = (sent: readonly unknown[]): boolean =>
  sentSql(sent).sql.includes('row_number()');

const fakePrisma = (recent: StoredCheck[] = [], older: StoredCheck[] = []) => ({
  $queryRaw: jest.fn((...sent: unknown[]) =>
    Promise.resolve(looksBack(sent) ? older : historyRowsOf(recent, sent)),
  ),
});

const dayPrisma = (
  stored: Omit<StoredCheck, 'depth' | 'resultCount'>[] = [],
) => {
  const client = {
    $queryRaw: jest.fn((...sent: unknown[]) =>
      Promise.resolve(dayRowsOf(stored, sent).reverse()),
    ),
    $executeRaw: jest.fn().mockResolvedValue(0),
  };
  return {
    ...client,
    withTransaction: (run: (tx: typeof client) => unknown) => run(client),
  };
};

const load = (
  prisma: ReturnType<typeof dayPrisma>,
  appIds: string[],
  keywordIds: string[],
) =>
  recentChecks(prisma as unknown as PrismaService, {
    appIds,
    keywordIds,
    since: '2026-11-01',
    today: '2026-11-03',
  });

describe('recentChecks', () => {
  it('reads every app by day, from the day after today back to the first', async () => {
    const prisma = dayPrisma();

    await load(prisma, ['you', 'rival'], ['k1', 'k2']);

    expect(askedDays(prisma.$queryRaw)).toEqual([
      {
        appIds: ['you', 'rival'],
        days: ['2026-11-04', '2026-11-03', '2026-11-02', '2026-11-01'],
      },
    ]);
  });

  it('groups the checks by keyword and app, newest first', async () => {
    const at = (
      appId: string,
      keywordId: string,
      date: string,
      position: number | null,
    ) => ({ appId, keywordId, date: new Date(date), position });
    const prisma = dayPrisma([
      at('you', 'k1', '2026-11-02', 6),
      at('you', 'k1', '2026-11-03', 4),
      at('rival', 'k1', '2026-11-03', null),
      at('you', 'k2', '2026-11-02', 9),
      at('you', 'k2', '2026-10-31', 1),
    ]);

    expect(await load(prisma, ['you', 'rival'], ['k1', 'k2'])).toEqual(
      new Map([
        [
          'k1',
          new Map([
            [
              'you',
              [
                { date: '2026-11-03', position: 4 },
                { date: '2026-11-02', position: 6 },
              ],
            ],
            ['rival', [{ date: '2026-11-03', position: null }]],
          ]),
        ],
        ['k2', new Map([['you', [{ date: '2026-11-02', position: 9 }]]])],
      ]),
    );
  });

  it.each([20, 40])(
    'keeps the newest check first across the reads of %s competitors',
    async (rivals) => {
      const days = ['2026-11-01', '2026-11-03', '2026-11-02'];
      const apps = [
        'you',
        ...Array.from({ length: rivals }, (_, index) => `rival-${index}`),
      ];
      const prisma = dayPrisma(
        apps.flatMap((appId) =>
          days.map((day) => ({
            appId,
            keywordId: 'k1',
            date: new Date(day),
            position: 4,
          })),
        ),
      );

      const checks = (await load(prisma, apps, ['k1'])).get('k1');

      expect(
        apps.map((appId) => checks?.get(appId)?.map(({ date }) => date)),
      ).toEqual(apps.map(() => ['2026-11-03', '2026-11-02', '2026-11-01']));
    },
  );

  it('asks nothing without a keyword', async () => {
    const prisma = dayPrisma();

    expect(await load(prisma, ['you', 'rival'], [])).toEqual(new Map());
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('asks nothing without a competitor', async () => {
    const prisma = dayPrisma();

    expect(await load(prisma, ['you'], ['k1'])).toEqual(new Map());
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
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

  const loadNewest = (
    prisma: ReturnType<typeof fakePrisma>,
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

  const gapsOf = (prisma: ReturnType<typeof fakePrisma>) =>
    prisma.$queryRaw.mock.calls
      .filter(looksBack)
      .map(([, appIds, keywordIds]) => ({ appIds, keywordIds }));

  const daysOf = (
    checks: Awaited<ReturnType<typeof newestChecks>>,
    appId: string,
  ) =>
    checks
      .get('k1')
      ?.get(appId)
      ?.map(({ date }) => date);

  it('reads one bounded window when every moving series is full', async () => {
    const prisma = fakePrisma([...series('you', 4), ...series('rival', 4)]);

    const checks = await loadNewest(prisma, ['rival'], ['k1', 'k2']);

    expect(historyWindows(prisma.$queryRaw)).toEqual([
      { appId: 'you', from: '2026-10-30', to: '2026-11-03' },
      { appId: 'rival', from: '2026-10-30', to: '2026-11-03' },
    ]);
    expect(daysOf(checks, 'rival')).toHaveLength(4);
  });

  it('reads further back for every app when the own series is short', async () => {
    const prisma = fakePrisma(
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
    const prisma = fakePrisma([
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
    const prisma = fakePrisma([...series('you', 4), ...series('rival', 3)]);

    await loadNewest(prisma, ['rival'], ['k1']);

    expect(gapsOf(prisma)).toEqual([{ appIds: ['rival'], keywordIds: ['k1'] }]);
  });

  it('leaves a short series without a check since the day as it is', async () => {
    const prisma = fakePrisma([
      ...series('you', 4),
      check('rival', '2026-11-01'),
    ]);

    await loadNewest(prisma, ['rival'], ['k1']);

    expect(gapsOf(prisma)).toEqual([]);
  });

  it('leaves out a competitor last checked before the window', async () => {
    const prisma = fakePrisma([
      ...series('you', 4),
      check('rival', '2026-09-01'),
    ]);

    const checks = await loadNewest(prisma, ['rival'], ['k1']);

    expect(daysOf(checks, 'you')).toHaveLength(4);
    expect(daysOf(checks, 'rival')).toBeUndefined();
    expect(gapsOf(prisma)).toEqual([]);
  });

  it('asks nothing without a keyword or a competitor', async () => {
    const prisma = fakePrisma();

    expect(await loadNewest(prisma, ['rival'], [])).toEqual(new Map());
    expect(await loadNewest(prisma, [], ['k1'])).toEqual(new Map());
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
