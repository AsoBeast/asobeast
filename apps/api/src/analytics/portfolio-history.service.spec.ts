import { Store } from '@asobeast/shared';
import { KeywordLoadBusyError } from '../keyword-load/keyword-load.errors';
import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import { askedOf, historyRowsOf } from '../rankings/check-histories.fixture';
import { dayRowsOf, readsDays } from '../rankings/day-checks.fixture';
import { addDays, DAY_MS } from './days';
import { HistoryWindow, wholeHistory } from './portfolio-history.fixture';
import { PortfolioHistoryService } from './portfolio-history.service';

const TODAY = new Date('2026-11-03T00:00:00Z');
const MOST_CHECKS_AT_ONCE = 100_000;
const VERY_LONG = 30_000;
const TRAFFIC = 7;

interface StoredApp {
  id: string;
  keywords: number;
  store?: Store;
  checks?: [keyword: number, day: number, position: number | null][];
}

const newestOf = ({ checks = [] }: StoredApp): Date | null =>
  checks.length === 0
    ? null
    : addDays(TODAY, Math.max(...checks.map(([, day]) => day)));

const keywordIdsOf = ({ keywords }: StoredApp): string[] =>
  Array.from({ length: keywords }, (_, index) => `k${index}`);

const checksOf = ({ id, checks = [] }: StoredApp) =>
  checks.map(([keyword, day, position]) => ({
    appId: id,
    keywordId: `k${keyword}`,
    date: addDays(TODAY, day),
    position,
  }));

const trackedOf = (app: StoredApp) =>
  keywordIdsOf(app).map((keywordId) => ({
    keywordId,
    source: 'MANUAL' as const,
    relevance: null,
    keyword: { text: keywordId, country: 'us' },
  }));

const scoreRowsOf = (sent: readonly unknown[]) =>
  (sentSql(sent).values[0] as string[]).map((keywordId) => ({
    keywordId,
    scores: {
      days: [addDays(TODAY, -400).getTime() / DAY_MS],
      traffic: [TRAFFIC],
      difficulty: [null],
    },
  }));

const readsScores = (sent: readonly unknown[]): boolean =>
  sentSql(sent).sql.includes('"KeywordMetric"');

const fakePrisma = (apps: readonly StoredApp[]) => {
  const stored = apps.flatMap(checksOf);
  const appOf = ({ where }: { where: { appId: string } }) =>
    apps.find(({ id }) => id === where.appId) ?? { id: '', keywords: 0 };
  const tables = {
    $executeRaw: jest.fn().mockResolvedValue(0),
    app: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          apps.map(({ id, store = 'APP_STORE' }) => ({ id, store })),
        ),
    },
    changeEvent: { findMany: jest.fn().mockResolvedValue([]) },
    keywordRanking: {
      findFirst: jest.fn((query: { where: { appId: string } }) => {
        const date = newestOf(appOf(query));
        return Promise.resolve(date && { date });
      }),
    },
    trackedKeyword: {
      findMany: jest.fn((query: { where: { appId: string } }) =>
        Promise.resolve(trackedOf(appOf(query))),
      ),
    },
    $queryRaw: jest.fn((...sent: unknown[]): Promise<unknown[]> => {
      if (readsScores(sent)) return Promise.resolve(scoreRowsOf(sent));
      return Promise.resolve(
        readsDays(sent) ? dayRowsOf(stored, sent) : historyRowsOf(stored, sent),
      );
    }),
  };
  return {
    ...tables,
    withTransaction: jest.fn((run: (tx: typeof tables) => unknown) =>
      run(tables),
    ),
  };
};

type FakePrisma = ReturnType<typeof fakePrisma>;

const serviceOn = (prisma: FakePrisma) =>
  new PortfolioHistoryService(prisma as unknown as PrismaService);

const dayStatements = ({ $queryRaw }: FakePrisma) =>
  $queryRaw.mock.calls
    .filter((sent) => readsDays(sent) && !readsScores(sent))
    .map((sent) => {
      const [days, appIds] = sentSql(sent).values as string[][];
      return { days, appIds };
    });

const checksAskedBy = (sent: unknown[]): number => {
  if (readsScores(sent)) return 0;
  if (readsDays(sent)) {
    const [days, , keywordIds] = sentSql(sent).values as string[][];
    return keywordIds.length * days.length;
  }
  const { keywordIds, from, to } = askedOf(sent);
  const days = (Date.parse(to ?? '') - Date.parse(from)) / DAY_MS + 1;
  return keywordIds.length * days;
};

const windowOf = (app: StoredApp, days: number): HistoryWindow => {
  const referenceDate = newestOf(app);
  const checks = checksOf(app).filter(
    ({ date }) =>
      referenceDate !== null && date >= addDays(referenceDate, -2 * days),
  );
  return {
    appId: app.id,
    store: app.store ?? 'APP_STORE',
    referenceDate,
    rows: trackedOf(app).map((row) => ({
      ...row,
      keyword: {
        ...row.keyword,
        metrics: [
          { traffic: TRAFFIC, difficulty: null, date: addDays(TODAY, -400) },
        ],
        rankings: checks
          .filter(({ keywordId }) => keywordId === row.keywordId)
          .map(({ date, position }) => ({ date, position, depth: 200 })),
      },
    })),
  };
};

describe('PortfolioHistoryService', () => {
  const veryLong: StoredApp = {
    id: 'long',
    keywords: VERY_LONG,
    checks: [
      [0, 0, 3],
      [1, 0, null],
      [2, -1, 40],
      [0, -1, 9],
      [0, -4, 12],
      [1, -29, 5],
      [1, -30, 8],
      [2, -31, 2],
      [0, -58, 11],
      [0, -61, 1],
    ],
  };
  const quiet: StoredApp = {
    id: 'quiet',
    keywords: 3,
    store: 'GOOGLE_PLAY',
    checks: [
      [0, -20, 4],
      [1, -21, 6],
      [0, -50, 30],
      [2, -80, 1],
    ],
  };

  it('never asks for more than a slice of the history of a very long list at once', async () => {
    const prisma = fakePrisma([veryLong]);

    await serviceOn(prisma).history(30);

    expect(
      Math.max(...prisma.$queryRaw.mock.calls.map(checksAskedBy)),
    ).toBeLessThanOrEqual(MOST_CHECKS_AT_ONCE);
  });

  it('answers the same from many small reads as from the whole history', async () => {
    const apps = [veryLong, quiet, { id: 'unchecked', keywords: 2 }];
    const prisma = fakePrisma(apps);

    const history = await serviceOn(prisma).history(30);

    expect(dayStatements(prisma).length).toBeGreaterThan(20);
    expect(history.points.length).toBeGreaterThan(3);
    expect(history).toEqual(
      wholeHistory(
        apps.map((app) => windowOf(app, 30)),
        30,
      ),
    );
  });

  it('reads the days of a short list at once', async () => {
    const prisma = fakePrisma([quiet]);

    await serviceOn(prisma).history(7);

    const [read, ...more] = dayStatements(prisma);
    expect(more).toEqual([]);
    expect(read.appIds).toEqual(['quiet']);
    expect(read.days).toHaveLength(15);
    expect([read.days[0], read.days[14]]).toEqual(['2026-09-30', '2026-10-14']);
  });

  it('asks a day only for the apps whose own range holds it', async () => {
    const prisma = fakePrisma([veryLong, quiet]);

    await serviceOn(prisma).history(7);

    const reads = dayStatements(prisma);
    expect(reads[0].appIds).toEqual(['quiet']);
    expect(reads.at(-1)?.appIds).toEqual(['long']);
  });

  it('reads the scores of each app only over its own range', async () => {
    const prisma = fakePrisma([
      { id: 'fresh', keywords: 5, checks: [[0, 0, 3]] },
      { id: 'stale', keywords: 2, checks: [[0, -700, 3]] },
    ]);

    await serviceOn(prisma).history(7);

    expect(
      prisma.$queryRaw.mock.calls
        .filter(readsScores)
        .map((sent) => sentSql(sent).values)
        .map(([keywordIds, to, from]) => [
          (keywordIds as string[]).length,
          from,
          to,
        ]),
    ).toEqual([
      [5, '2026-10-20', '2026-11-03'],
      [2, '2024-11-19', '2024-12-03'],
    ]);
  });

  it('reads the next days only after the ones before', async () => {
    const prisma = fakePrisma([veryLong]);
    const answer = prisma.$queryRaw.getMockImplementation();
    let reading = 0;
    let mostAtOnce = 0;
    prisma.$queryRaw.mockImplementation(async (...sent) => {
      if (!readsDays(sent)) return answer?.(...sent) ?? [];
      reading += 1;
      mostAtOnce = Math.max(mostAtOnce, reading);
      await new Promise(setImmediate);
      reading -= 1;
      return answer?.(...sent) ?? [];
    });

    await serviceOn(prisma).history(7);

    expect(mostAtOnce).toBe(1);
  });

  describe('once the client left', () => {
    const leavingAt = (phase: (sent: readonly unknown[]) => boolean) => {
      const prisma = fakePrisma([veryLong]);
      const answer = prisma.$queryRaw.getMockImplementation();
      const client = new AbortController();
      prisma.$queryRaw.mockImplementation((...sent) => {
        if (phase(sent)) client.abort();
        return answer?.(...sent) ?? Promise.resolve([]);
      });
      return { prisma, client };
    };

    const readsChecks = (sent: readonly unknown[]) => !readsScores(sent);

    it('reads nothing when it left before the scores', async () => {
      const prisma = fakePrisma([quiet]);

      await expect(
        serviceOn(prisma).history(30, {}, AbortSignal.abort()),
      ).rejects.toThrow(KeywordLoadBusyError);

      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    it('compares nothing when it left during the scores', async () => {
      const { prisma, client } = leavingAt(readsScores);

      await expect(
        serviceOn(prisma).history(30, {}, client.signal),
      ).rejects.toThrow(KeywordLoadBusyError);

      expect(prisma.$queryRaw.mock.calls.filter(readsChecks)).toEqual([]);
    });

    it('reads no further day', async () => {
      const { prisma, client } = leavingAt(
        (sent) => readsDays(sent) && readsChecks(sent),
      );

      await expect(
        serviceOn(prisma).history(30, {}, client.signal),
      ).rejects.toThrow(KeywordLoadBusyError);

      expect(dayStatements(prisma)).toHaveLength(1);
    });

    it('reads no listing change after the last day', async () => {
      const { prisma, client } = leavingAt(
        (sent) =>
          readsDays(sent) &&
          readsChecks(sent) &&
          (sentSql(sent).values[0] as string[]).includes('2026-11-03'),
      );

      await expect(
        serviceOn(prisma).history(7, {}, client.signal),
      ).rejects.toThrow(KeywordLoadBusyError);

      expect(prisma.changeEvent.findMany).not.toHaveBeenCalled();
    });
  });

  it('keeps an app whose keywords are all paused without a point', async () => {
    const paused: StoredApp = {
      id: 'paused',
      keywords: 0,
      checks: [[0, 0, 5]],
    };

    const history = await serviceOn(fakePrisma([paused])).history(30);

    expect(history.points).toEqual([]);
    expect(history.apps?.map(({ appId }) => appId)).toEqual(['paused']);
    expect(history).toEqual(wholeHistory([windowOf(paused, 30)], 30));
  });

  it('answers no history before any app was checked', async () => {
    const prisma = fakePrisma([{ id: 'unchecked', keywords: 2 }]);

    const history = await serviceOn(prisma).history(30);

    expect(history).toEqual(wholeHistory([], 30));
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
