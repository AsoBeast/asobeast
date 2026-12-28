import { RANK_DEPTH } from '@asobeast/shared';
import { KeywordLoadBusyError } from '../keyword-load/keyword-load.errors';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  historiesOf,
  historyRowsOf,
  historyWindows,
} from '../rankings/check-histories.fixture';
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

const RIVAL_CHECKS = [
  { appId: 'rival', keywordId: 'k1', date: D0, position: 3 },
  { appId: 'rival', keywordId: 'k1', date: addDays(D0, -7), position: null },
  { appId: 'rival', keywordId: 'k1', date: addDays(D0, -60), position: 3 },
  { appId: 'second', keywordId: 'k1', date: D0, position: 1 },
];

const fakePrisma = () => {
  const trackedFindMany = jest.fn().mockResolvedValue([ROW]);
  const ownHistories = historiesOf(trackedFindMany);
  return {
    app: {
      findFirst: jest.fn().mockResolvedValue({ id: 'app' }),
      findMany: jest.fn().mockResolvedValue([{ id: 'rival' }]),
    },
    trackedKeyword: { findMany: trackedFindMany },
    $queryRaw: jest.fn(async (...sent: unknown[]) => [
      ...(await ownHistories(...sent)),
      ...historyRowsOf(RIVAL_CHECKS, sent),
    ]),
    keywordRanking: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };
};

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

    expect(historyWindows(prisma.$queryRaw)).toEqual([
      { appId: 'rival', from: ['2026-11-03', '2026-10-27'], to: undefined },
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
  const RANGE = { from: addDays(D0, -30), to: D0 };

  it('reads the next competitor only after the one before', async () => {
    const prisma = fakePrisma();
    prisma.app.findMany.mockResolvedValue([{ id: 'rival' }, { id: 'second' }]);
    const answer = prisma.$queryRaw.getMockImplementation();
    const events: string[] = [];
    prisma.$queryRaw.mockImplementation(async (...sent) => {
      const [{ appId }] = historyWindows(prisma.$queryRaw).slice(-1);
      events.push(`asks ${appId}`);
      await new Promise(setImmediate);
      events.push(`reads ${appId}`);
      return answer?.(...sent) ?? [];
    });

    const { shareOfVoice } = await sharesOf(prisma).history(
      SCOPE,
      [ROW],
      RANGE,
    );

    expect(events).toEqual([
      'asks rival',
      'reads rival',
      'asks second',
      'reads second',
    ]);
    expect(shareOfVoice).toEqual([
      { date: '2026-11-03', share: 25, competitors: 2 },
    ]);
  });

  it('reads no further once the client left', async () => {
    const prisma = fakePrisma();
    prisma.app.findMany.mockResolvedValue([{ id: 'rival' }, { id: 'second' }]);
    const answer = prisma.$queryRaw.getMockImplementation();
    const client = new AbortController();
    prisma.$queryRaw.mockImplementation((...sent) => {
      client.abort();
      return answer?.(...sent) ?? Promise.resolve([]);
    });

    await expect(
      sharesOf(prisma).history(SCOPE, [ROW], RANGE, client.signal),
    ).rejects.toThrow(KeywordLoadBusyError);

    expect(historyWindows(prisma.$queryRaw).map(({ appId }) => appId)).toEqual([
      'rival',
    ]);
  });

  it('reads a long range of a competitor one month at a time', async () => {
    const prisma = fakePrisma();
    const row: TrackedRow = {
      ...ROW,
      keyword: {
        ...ROW.keyword,
        rankings: [0, -7, -60].map((days) => ({
          date: addDays(D0, days),
          position: 3,
          depth: RANK_DEPTH,
        })),
      },
    };

    const { shareOfVoice } = await sharesOf(prisma).history(SCOPE, [row], {
      from: addDays(D0, -65),
      to: D0,
    });

    expect(historyWindows(prisma.$queryRaw)).toEqual([
      { appId: 'rival', from: '2026-08-30', to: '2026-09-29' },
      { appId: 'rival', from: '2026-09-30', to: '2026-10-30' },
      { appId: 'rival', from: '2026-10-31', to: '2026-11-03' },
    ]);
    expect(shareOfVoice).toEqual([
      { date: '2026-09-04', share: 50, competitors: 1 },
      { date: '2026-10-27', share: 100, competitors: 1 },
      { date: '2026-11-03', share: 50, competitors: 1 },
    ]);
  });

  it('reads a range of one day', async () => {
    const prisma = fakePrisma();

    const { shareOfVoice } = await sharesOf(prisma).history(SCOPE, [ROW], {
      from: D0,
      to: D0,
    });

    expect(historyWindows(prisma.$queryRaw)).toEqual([
      { appId: 'rival', from: '2026-11-03', to: '2026-11-03' },
    ]);
    expect(shareOfVoice).toEqual([
      { date: '2026-11-03', share: 50, competitors: 1 },
    ]);
  });

  it('measures both shares from one read of a competitor', async () => {
    const prisma = fakePrisma();
    const brand: TrackedRow = { ...ROW, keywordId: 'k2' };

    const answer = await sharesOf(prisma, fakeBrands(new Set(['k2']))).history(
      SCOPE,
      [ROW, brand],
      RANGE,
    );

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(answer).toEqual({
      shareOfVoice: [{ date: '2026-11-03', share: 66.7, competitors: 1 }],
      nonBrandedShareOfVoice: [
        { date: '2026-11-03', share: 50, competitors: 1 },
      ],
    });
  });

  it('asks nothing without a tracked keyword', async () => {
    const prisma = fakePrisma();

    expect(await sharesOf(prisma).history(SCOPE, [], RANGE)).toEqual({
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

    expect(historyWindows(prisma.$queryRaw)).toEqual([
      { appId: 'app', from: '2026-10-19', to: '2026-11-03' },
      { appId: 'rival', from: '2026-10-20', to: '2026-11-03' },
    ]);
    expect(history.shareOfVoice).toEqual([
      { date: '2026-11-03', share: 50, competitors: 1 },
    ]);
  });
});
