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
import { addDays, toDateKey, TrackedRow } from './analytics.support';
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

const fakePrisma = (checks: readonly StoredCheck[] = CHECKS) => ({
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
  const daysTo = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      toDateKey(addDays(D0, index + 1 - count)),
    );
  const rowOf = (keywordId: string, traffic = 5): TrackedRow => ({
    ...ROW,
    keywordId,
    keyword: {
      ...ROW.keyword,
      metrics: [{ traffic, difficulty: 3, date: addDays(D0, -90) }],
    },
  });
  const largeList = () => [
    rowOf('k1'),
    ...Array.from({ length: 199_999 }, (_, index) => rowOf(`k-${index}`, 0)),
  ];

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

  it('reads every day of a short list at once', async () => {
    const prisma = fakePrisma([
      checkOf('app', -7, 3),
      checkOf('app', -60, 3),
      ...CHECKS,
    ]);

    const { shareOfVoice } = await sharesOf(prisma).history(
      SCOPE,
      lastDays(180),
    );

    expect(askedDays(prisma.$queryRaw)).toEqual([
      { appIds: ['app', 'rival'], days: daysTo(180) },
    ]);
    expect(shareOfVoice).toEqual([
      { date: '2026-09-04', share: 50, competitors: 1 },
      { date: '2026-10-27', share: 100, competitors: 1 },
      { date: '2026-11-03', share: 50, competitors: 1 },
    ]);
  });

  it('reads the next day of a large list only after the one before', async () => {
    const prisma = fakePrisma([
      checkOf('app', -1, 3),
      checkOf('rival', -1, 1),
      ...CHECKS,
    ]);
    prisma.trackedKeyword.findMany.mockResolvedValue(largeList());
    const answer = prisma.$queryRaw.getMockImplementation();
    const events: string[] = [];
    prisma.$queryRaw.mockImplementation(async (...sent) => {
      if (!readsDays(sent)) return answer?.(...sent) ?? [];
      const [{ days }] = askedDays(prisma.$queryRaw).slice(-1);
      events.push(`asks ${days.join()}`);
      await new Promise(setImmediate);
      events.push(`reads ${days.join()}`);
      return answer?.(...sent) ?? [];
    });

    const { shareOfVoice } = await sharesOf(prisma).history(SCOPE, lastDays(2));

    expect(events).toEqual([
      'asks 2026-11-02',
      'reads 2026-11-02',
      'asks 2026-11-03',
      'reads 2026-11-03',
    ]);
    expect(shareOfVoice).toEqual([
      { date: '2026-11-02', share: 33.3, competitors: 1 },
      { date: '2026-11-03', share: 50, competitors: 1 },
    ]);
  });

  it('reads no further once the client left', async () => {
    const prisma = fakePrisma();
    prisma.trackedKeyword.findMany.mockResolvedValue(largeList());
    const answer = prisma.$queryRaw.getMockImplementation();
    const client = new AbortController();
    prisma.$queryRaw.mockImplementation((...sent) => {
      if (readsDays(sent)) client.abort();
      return answer?.(...sent) ?? Promise.resolve([]);
    });

    await expect(
      sharesOf(prisma).history(SCOPE, lastDays(5), client.signal),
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
      lastDays(30),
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
