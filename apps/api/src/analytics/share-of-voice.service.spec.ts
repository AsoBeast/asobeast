import { RANK_DEPTH } from '@asobeast/shared';
import { KeywordLoadBusyError } from '../keyword-load/keyword-load.errors';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  historyRowsOf,
  historyWindows,
} from '../rankings/check-histories.fixture';
import {
  askedDays,
  dayRowsOf,
  readsDays,
} from '../rankings/day-checks.fixture';
import { addDays, TrackedRow } from './analytics.support';
import { AnalyticsService } from './analytics.service';
import { BrandKeywords } from './brand-keywords';
import { ShareOfVoiceService } from './share-of-voice.service';

const D0 = new Date('2026-11-03T00:00:00Z');

const ROW: TrackedRow = {
  keywordId: 'k1',
  source: 'MANUAL',
  relevance: null,
  keyword: {
    text: 'habit tracker',
    country: 'us',
    metrics: [{ traffic: 5, difficulty: 3, date: D0 }],
    rankings: [{ date: D0, position: 3, depth: RANK_DEPTH }],
  },
};

interface StoredCheck {
  appId: string;
  keywordId: string;
  date: Date;
  position: number | null;
}

const checkOf = (
  appId: string,
  day: number,
  position: number | null,
  keywordId = 'k1',
): StoredCheck => ({ appId, keywordId, date: addDays(D0, day), position });

const CHECKS = [
  checkOf('app', 0, 3),
  checkOf('rival', 0, 3),
  checkOf('rival', -7, null),
  checkOf('rival', -60, 3),
  checkOf('second', 0, 1),
];

const fakePrisma = (checks: readonly StoredCheck[] = CHECKS) => {
  const prisma = fakeTables(checks);
  return {
    ...prisma,
    withTransaction: jest.fn((run: (tx: typeof prisma) => unknown) =>
      run(prisma),
    ),
  };
};

const fakeTables = (checks: readonly StoredCheck[]) => ({
  $executeRaw: jest.fn().mockResolvedValue(0),
  app: {
    findFirst: jest.fn().mockResolvedValue({ id: 'app' }),
    findMany: jest.fn().mockResolvedValue([{ id: 'rival' }]),
  },
  trackedKeyword: { findMany: jest.fn().mockResolvedValue([ROW]) },
  $queryRaw: jest.fn((...sent: unknown[]) =>
    Promise.resolve<unknown[]>(
      readsDays(sent) ? dayRowsOf(checks, sent) : historyRowsOf(checks, sent),
    ),
  ),
  keywordRanking: {
    findFirst: jest.fn().mockResolvedValue({ date: D0 }),
  },
});

const asPrisma = (prisma: ReturnType<typeof fakePrisma>) =>
  prisma as unknown as PrismaService;

const SCOPE = { appId: 'app', country: undefined };

const fakeBrands = (excluded: ReadonlySet<string> | null = null) => ({
  excluded: jest.fn().mockResolvedValue(excluded),
});

const sharesOf = (
  prisma: ReturnType<typeof fakePrisma>,
  brands = fakeBrands(),
) =>
  new ShareOfVoiceService(asPrisma(prisma), brands as unknown as BrandKeywords);

describe('ShareOfVoiceService.summary', () => {
  it('reads the competitor rankings of the reference day and a week before', async () => {
    const prisma = fakePrisma();
    const shares = sharesOf(prisma);

    await shares.summary(
      { competitorIds: ['rival'], excluded: null },
      { rows: [ROW], referenceDate: D0 },
    );

    expect(askedDays(prisma.$queryRaw)).toEqual([
      { appIds: ['rival'], days: ['2026-11-03', '2026-10-27'] },
    ]);
  });

  it('reads nothing before the app was ever checked', async () => {
    const prisma = fakePrisma();
    const shares = sharesOf(prisma);

    const { shareOfVoice } = await shares.summary(
      { competitorIds: ['rival'], excluded: null },
      {
        rows: [ROW],
        referenceDate: null,
      },
    );

    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(shareOfVoice?.reason).toBe('notChecked');
  });

  it('reads nothing without a competitor', async () => {
    const prisma = fakePrisma();
    const shares = sharesOf(prisma);

    const { shareOfVoice } = await shares.summary(
      { competitorIds: [], excluded: null },
      {
        rows: [ROW],
        referenceDate: D0,
      },
    );

    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(shareOfVoice?.reason).toBe('noCompetitors');
  });
});

describe('ShareOfVoiceService non branded share', () => {
  it('reads no keyword class without a competitor', async () => {
    const prisma = fakePrisma();
    prisma.app.findMany.mockResolvedValue([]);
    const brands = fakeBrands(new Set());

    expect(await sharesOf(prisma, brands).context(SCOPE)).toEqual({
      competitorIds: [],
      excluded: null,
    });
    expect(brands.excluded).not.toHaveBeenCalled();
  });

  it('reads the keyword classes of the market with competitors', async () => {
    const brands = fakeBrands(new Set(['k1']));

    expect(await sharesOf(fakePrisma(), brands).context(SCOPE)).toEqual({
      competitorIds: ['rival'],
      excluded: new Set(['k1']),
    });
    expect(brands.excluded).toHaveBeenCalledWith('app', undefined);
  });

  it('answers no non branded share when no class is known', async () => {
    const answer = await sharesOf(fakePrisma()).summary(
      { competitorIds: ['rival'], excluded: null },
      { rows: [ROW], referenceDate: D0 },
    );

    expect(answer).not.toHaveProperty('nonBrandedShareOfVoice');
  });

  it('measures nothing when every keyword is a brand', async () => {
    const answer = await sharesOf(fakePrisma()).summary(
      { competitorIds: ['rival'], excluded: new Set(['k1']) },
      { rows: [ROW], referenceDate: D0 },
    );

    expect(answer.nonBrandedShareOfVoice).toEqual({
      current: null,
      delta7d: null,
      competitors: 0,
      reason: 'nobodyRanks',
    });
  });
});

describe('ShareOfVoiceService.history', () => {
  const lastDays = (count: number) => ({
    from: addDays(D0, 1 - count),
    to: D0,
  });
  const rowOf = (keywordId: string): TrackedRow => ({
    ...ROW,
    keywordId,
    keyword: {
      ...ROW.keyword,
      metrics: [{ traffic: 5, difficulty: 3, date: addDays(D0, -90) }],
    },
  });
  const rivalsOf = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `rival-${index + 1}` }));
  const readSizes = (prisma: ReturnType<typeof fakePrisma>) =>
    askedDays(prisma.$queryRaw).map(({ appIds, days }) => [
      appIds.length,
      days.length,
    ]);

  it('reads the app and every competitor of a day at once', async () => {
    const prisma = fakePrisma();
    prisma.app.findMany.mockResolvedValue([{ id: 'rival' }, { id: 'second' }]);

    const history = await sharesOf(prisma).history(SCOPE, lastDays(2));

    expect(askedDays(prisma.$queryRaw)).toEqual([
      {
        appIds: ['app', 'rival', 'second'],
        days: ['2026-11-02', '2026-11-03'],
      },
    ]);
    expect(history).toEqual({
      points: [{ date: '2026-11-03', visibility: 50 }],
      shareOfVoice: [{ date: '2026-11-03', share: 25, competitors: 2 }],
    });
  });

  it.each([
    [
      1,
      31,
      [
        [2, 15],
        [2, 15],
        [2, 1],
      ],
    ],
    [
      10,
      5,
      [
        [11, 2],
        [11, 2],
        [11, 1],
      ],
    ],
    [
      25,
      2,
      [
        [26, 1],
        [26, 1],
      ],
    ],
    [
      40,
      2,
      [
        [31, 1],
        [10, 1],
        [31, 1],
        [10, 1],
      ],
    ],
  ])(
    'reads at most 31 checks of a keyword at once with %i competitors over %i days',
    async (competitors, days, expected) => {
      const prisma = fakePrisma();
      prisma.app.findMany.mockResolvedValue(rivalsOf(competitors));

      await sharesOf(prisma).history(SCOPE, lastDays(days));

      expect(readSizes(prisma)).toEqual(expected);
    },
  );

  it('joins the days and competitors of several reads', async () => {
    const prisma = fakePrisma([
      checkOf('app', -20, 3),
      checkOf('app', 0, 3),
      checkOf('rival-1', -20, 1),
      checkOf('rival-1', 0, 3),
      checkOf('rival-40', 0, 1),
    ]);
    prisma.app.findMany.mockResolvedValue(rivalsOf(40));

    const { points, shareOfVoice } = await sharesOf(prisma).history(
      SCOPE,
      lastDays(30),
    );

    expect(points).toEqual([
      { date: '2026-10-14', visibility: 50 },
      { date: '2026-11-03', visibility: 50 },
    ]);
    expect(shareOfVoice).toEqual([
      { date: '2026-10-14', share: 33.3, competitors: 1 },
      { date: '2026-11-03', share: 25, competitors: 2 },
    ]);
  });

  it('reads the next days only after the ones before', async () => {
    const prisma = fakePrisma();
    const answer = prisma.$queryRaw.getMockImplementation();
    const events: string[] = [];
    prisma.$queryRaw.mockImplementation(async (...sent) => {
      if (!readsDays(sent)) return answer?.(...sent) ?? [];
      const day = askedDays(prisma.$queryRaw).at(-1)?.days[0];
      events.push(`asks ${day}`);
      await new Promise(setImmediate);
      events.push(`reads ${day}`);
      return answer?.(...sent) ?? [];
    });

    await sharesOf(prisma).history(SCOPE, lastDays(20));

    expect(events).toEqual([
      'asks 2026-10-15',
      'reads 2026-10-15',
      'asks 2026-10-30',
      'reads 2026-10-30',
    ]);
  });

  it('answers no part of a chart when a later read fails', async () => {
    const prisma = fakePrisma();
    const answer = prisma.$queryRaw.getMockImplementation();
    const failure = new Error('statement timeout');
    prisma.$queryRaw.mockImplementation((...sent) =>
      askedDays(prisma.$queryRaw).length > 1
        ? Promise.reject(failure)
        : (answer?.(...sent) ?? Promise.resolve([])),
    );

    await expect(sharesOf(prisma).history(SCOPE, lastDays(60))).rejects.toBe(
      failure,
    );

    expect(askedDays(prisma.$queryRaw)).toHaveLength(2);
  });

  it('reads no further once the client left', async () => {
    const prisma = fakePrisma();
    const answer = prisma.$queryRaw.getMockImplementation();
    const client = new AbortController();
    prisma.$queryRaw.mockImplementation((...sent) => {
      if (readsDays(sent)) client.abort();
      return answer?.(...sent) ?? Promise.resolve([]);
    });

    await expect(
      sharesOf(prisma).history(SCOPE, lastDays(60), client.signal),
    ).rejects.toThrow(KeywordLoadBusyError);

    expect(askedDays(prisma.$queryRaw)).toHaveLength(1);
  });

  it('reads only the latest day and the one before of the app on its own', async () => {
    const prisma = fakePrisma();

    await sharesOf(prisma).history(SCOPE, lastDays(30));

    const [own] = historyWindows(prisma.$queryRaw);
    expect(own).toEqual({ appId: 'app', from: '2026-11-02', to: '2026-11-03' });
  });

  it('keeps the position of the day before for a keyword the latest day has not reached', async () => {
    const prisma = fakePrisma([
      checkOf('app', 0, 3),
      checkOf('app', -1, 1, 'k2'),
      checkOf('rival', 0, 3),
    ]);
    prisma.trackedKeyword.findMany.mockResolvedValue([
      rowOf('k1'),
      rowOf('k2'),
    ]);

    expect(await sharesOf(prisma).history(SCOPE, lastDays(1))).toEqual({
      points: [{ date: '2026-11-03', visibility: 75 }],
      shareOfVoice: [{ date: '2026-11-03', share: 50, competitors: 1 }],
    });
  });

  it('reads an earlier range on its exact days', async () => {
    const prisma = fakePrisma([
      checkOf('app', -7, 3),
      checkOf('app', -8, 1, 'k2'),
      ...CHECKS,
    ]);
    prisma.trackedKeyword.findMany.mockResolvedValue([
      rowOf('k1'),
      rowOf('k2'),
    ]);

    expect(
      await sharesOf(prisma).history(SCOPE, {
        from: addDays(D0, -7),
        to: addDays(D0, -7),
      }),
    ).toEqual({
      points: [{ date: '2026-10-27', visibility: 25 }],
      shareOfVoice: [{ date: '2026-10-27', share: 100, competitors: 1 }],
    });
  });

  it('answers nothing for a range after the latest check', async () => {
    const prisma = fakePrisma();

    expect(
      await sharesOf(prisma).history(SCOPE, {
        from: addDays(D0, 1),
        to: addDays(D0, 5),
      }),
    ).toEqual({ points: [], shareOfVoice: [] });
  });

  it('measures both shares from one read', async () => {
    const prisma = fakePrisma([...CHECKS, checkOf('app', 0, 3, 'k2')]);
    prisma.trackedKeyword.findMany.mockResolvedValue([
      rowOf('k1'),
      rowOf('k2'),
    ]);

    const answer = await sharesOf(prisma, fakeBrands(new Set(['k2']))).history(
      SCOPE,
      lastDays(10),
    );

    expect(askedDays(prisma.$queryRaw)).toHaveLength(1);
    expect(answer).toEqual({
      points: [{ date: '2026-11-03', visibility: 50 }],
      shareOfVoice: [{ date: '2026-11-03', share: 66.7, competitors: 1 }],
      nonBrandedShareOfVoice: [
        { date: '2026-11-03', share: 50, competitors: 1 },
      ],
    });
  });

  it('answers the points of an app without a competitor', async () => {
    const prisma = fakePrisma();
    prisma.app.findMany.mockResolvedValue([]);

    expect(await sharesOf(prisma).history(SCOPE, lastDays(30))).toEqual({
      points: [{ date: '2026-11-03', visibility: 50 }],
      shareOfVoice: [],
    });
  });

  it('answers nothing for an app that was never checked', async () => {
    const prisma = fakePrisma([]);
    prisma.keywordRanking.findFirst.mockResolvedValue(null);

    expect(await sharesOf(prisma).history(SCOPE, lastDays(30))).toEqual({
      points: [],
      shareOfVoice: [],
    });
  });

  it('asks nothing without a tracked keyword', async () => {
    const prisma = fakePrisma();
    prisma.trackedKeyword.findMany.mockResolvedValue([]);

    expect(await sharesOf(prisma).history(SCOPE, lastDays(30))).toEqual({
      points: [],
      shareOfVoice: [],
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});

describe('AnalyticsService.history', () => {
  const build = () => {
    const prisma = fakePrisma();
    return {
      prisma,
      analytics: new AnalyticsService(
        asPrisma(prisma),
        sharesOf(prisma),
        {} as KeywordsService,
      ),
    };
  };

  it('reads no competitor without a comparison', async () => {
    const { prisma, analytics } = build();

    const history = await analytics.history('app', {
      from: '2026-10-20',
      to: '2026-11-03',
    });

    expect(history).toEqual({
      points: [{ date: '2026-11-03', visibility: 50 }],
    });
    expect(prisma.app.findMany).not.toHaveBeenCalled();
    expect(historyWindows(prisma.$queryRaw)).toEqual([
      { appId: 'app', from: '2026-10-19', to: '2026-11-03' },
    ]);
  });

  it('reads the competitor rankings of the range when compared', async () => {
    const { prisma, analytics } = build();

    const history = await analytics.history('app', {
      from: '2026-10-20',
      to: '2026-11-03',
      compare: 'competitors',
    });

    expect(askedDays(prisma.$queryRaw)).toEqual([
      expect.objectContaining({ appIds: ['app', 'rival'] }),
    ]);
    expect(history.shareOfVoice).toEqual([
      { date: '2026-11-03', share: 50, competitors: 1 },
    ]);
  });
});
