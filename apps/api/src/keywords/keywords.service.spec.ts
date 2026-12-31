import { Queue } from 'bullmq';
import { utcDayOf } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { QuotaService } from '../auth/quota.service';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import { utcToday } from '../analytics/days';
import { dayRowsOf, readsDays } from '../rankings/day-checks.fixture';
import { FirstPositionChecks } from './first-position-checks';
import { KeywordTracker } from './keyword-tracker';
import * as listingFactsModule from './listing-facts';
import { KeywordsService } from './keywords.service';
import { MarketListingRequests } from './market-listing.requests';

jest.mock('./ranking-history', () =>
  jest.requireActual<typeof import('./ranking-history.fixture')>(
    './ranking-history.fixture',
  ),
);

interface SerpDayRow {
  keywordId: string;
  day: string;
  apps: string[];
}

const rawReads = ({
  firstPlace = null,
  serpDays = [],
  metrics = [],
}: {
  firstPlace?: Date | null;
  serpDays?: SerpDayRow[];
  metrics?: object[];
} = {}) =>
  jest.fn((...call: unknown[]): Promise<object[]> => {
    const { sql } = sentSql(call);
    if (!sql.includes('"SerpEntry"')) return Promise.resolve(metrics);
    if (sql.includes('leader')) return Promise.resolve([{ date: firstPlace }]);
    return Promise.resolve(sql.includes('array_agg') ? serpDays : []);
  });

const quotaOff = (prisma: PrismaService) =>
  new QuotaService(prisma, new WorkspaceContext(), {
    get: (key: string) => (key === 'BILLING_ENABLED' ? false : null),
  } as unknown as ConfigService<Env, true>);

describe('KeywordsService.trackFromSnapshot', () => {
  const buildQueue = () => ({ add: jest.fn() });

  const buildService = (
    prisma: unknown,
    queue: { add: jest.Mock },
    schedule: jest.Mock = jest.fn(),
  ) =>
    new KeywordsService(
      prisma as PrismaService,
      new KeywordTracker(
        prisma as PrismaService,
        queue as unknown as Queue,
        queue as unknown as Queue,
        new WorkspaceContext(),
      ),
      quotaOff(prisma as PrismaService),
      { request: jest.fn() } as unknown as MarketListingRequests,
      { schedule } as unknown as FirstPositionChecks,
    );

  const buildPrisma = () => {
    const created: { text: string }[] = [];
    return {
      keywordMetric: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      app: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'app1',
          store: Store.APP_STORE,
          country: 'us',
          isCompetitor: false,
        }),
      },
      appSnapshot: {
        findFirst: jest.fn().mockResolvedValue({
          title: 'Zombie Castle Defense',
          subtitle: 'Tower strategy game',
          summary: 'markdown editor notes',
        }),
      },
      keyword: {
        createMany: jest
          .fn<Promise<{ count: number }>, [{ data: { text: string }[] }]>()
          .mockImplementation(({ data }) => {
            created.push(...data);
            return Promise.resolve({ count: data.length });
          }),
        findMany: jest.fn().mockImplementation(() =>
          Promise.resolve(
            created.map((keyword, index) => ({
              id: `kw${index + 1}`,
              text: keyword.text,
            })),
          ),
        ),
      },
      trackedKeyword: {
        createMany: jest.fn<
          Promise<{ count: number }>,
          [
            {
              data: { keywordId: string; source: string; active: boolean }[];
              skipDuplicates: boolean;
            },
          ]
        >(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
  };

  it('tracks phrases of the native localization first, then the default, in turn', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.APP_STORE,
      country: 'pl',
      isCompetitor: false,
    });
    prisma.appSnapshot.findFirst.mockImplementation(
      ({ where }: { where: { localization: string | null } }) =>
        Promise.resolve(
          where.localization === 'pl'
            ? {
                title: 'Quiz Geograficzny',
                subtitle: 'Mapa Świata',
                summary: null,
              }
            : {
                title: 'GeoGuess Map Quiz',
                subtitle: 'Geography Trivia',
                summary: null,
              },
        ),
    );
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    const texts = data.map((row) => row.text);
    expect(texts).toContain('quiz geograficzny');
    expect(texts).toContain('geoguess map quiz');
    expect(texts.length).toBeLessThanOrEqual(15);
    expect(prisma.appSnapshot.findFirst).toHaveBeenCalledTimes(2);
  });

  it('skips the function words of a spanish google play listing', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.GOOGLE_PLAY,
      country: 'ar',
      isCompetitor: false,
    });
    prisma.appSnapshot.findFirst.mockResolvedValue({
      title: 'Preguntados: Juegos de Trivia',
      subtitle: null,
      summary:
        'Juegos para aumentar tu iq: quiz de preguntas gratis para amigos y familia',
    });
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    const texts = data.map((row) => row.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        'preguntados',
        'juegos',
        'trivia',
        'preguntas gratis',
      ]),
    );
    expect(texts).not.toContain('juegos trivia');
    expect(texts.filter((text) => /(^| )(de|para|tu)( |$)/.test(text))).toEqual(
      [],
    );
  });

  it('reads a google play listing in canada as english', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.GOOGLE_PLAY,
      country: 'ca',
      isCompetitor: false,
    });
    prisma.appSnapshot.findFirst.mockResolvedValue({
      title: 'LA Fitness Mobile',
      subtitle: null,
      summary: null,
    });
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    expect(data.map((row) => row.text)).toContain('la fitness');
  });

  it('skips the function words of the french localization of a canadian listing', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.APP_STORE,
      country: 'ca',
      isCompetitor: false,
    });
    prisma.appSnapshot.findFirst.mockImplementation(
      ({ where }: { where: { localization: string | null } }) =>
        Promise.resolve(
          where.localization === 'fr-CA'
            ? {
                title: 'Crave',
                subtitle: 'Séries, films et plus encore',
                summary: null,
              }
            : {
                title: 'Crave',
                subtitle: 'Shows, movies and more',
                summary: null,
              },
        ),
    );
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    const texts = data.map((row) => row.text);
    expect(texts).toEqual(expect.arrayContaining(['séries', 'films']));
    expect(texts.filter((text) => /(^| )et( |$)/.test(text))).toEqual([]);
  });

  it('reads the english default of a canadian listing that has a french localization as english', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.APP_STORE,
      country: 'ca',
      isCompetitor: false,
    });
    prisma.appSnapshot.findFirst.mockImplementation(
      ({ where }: { where: { localization: string | null } }) =>
        Promise.resolve(
          where.localization === 'fr-CA'
            ? { title: 'LA Fitness', subtitle: 'Gym et cours', summary: null }
            : {
                title: 'LA Fitness',
                subtitle: 'Gym and classes',
                summary: null,
              },
        ),
    );
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    const texts = data.map((row) => row.text);
    expect(texts).toEqual(
      expect.arrayContaining(['la fitness', 'gym', 'cours']),
    );
    expect(texts).not.toContain('gym cours');
    expect(texts.filter((text) => /(^| )et( |$)/.test(text))).toEqual([]);
  });

  it('reads the default of a danish listing without a danish localization as danish', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.APP_STORE,
      country: 'dk',
      isCompetitor: false,
    });
    prisma.appSnapshot.findFirst.mockImplementation(
      ({ where }: { where: { localization: string | null } }) =>
        Promise.resolve(
          where.localization === null
            ? {
                title: 'DRTV',
                subtitle: 'Programmer og kanaler',
                summary: null,
              }
            : null,
        ),
    );
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    const texts = data.map((row) => row.text);
    expect(texts).toEqual(expect.arrayContaining(['programmer', 'kanaler']));
    expect(texts).not.toContain('programmer kanaler');
    expect(texts.filter((text) => /(^| )og( |$)/.test(text))).toEqual([]);
  });

  it('reads only the default listing of a storefront without a native localization', async () => {
    const prisma = buildPrisma();
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    expect(prisma.appSnapshot.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.appSnapshot.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { appId: 'app1', country: null, localization: null },
      }),
    );
  });

  it('tracks only title and subtitle candidates without touching existing rows', async () => {
    const prisma = buildPrisma();
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [tracked] = prisma.trackedKeyword.createMany.mock.calls[0];
    const trackedSources = tracked.data.map((row) => row.source);
    expect(trackedSources).toContain('TITLE');
    expect(trackedSources).toContain('SUBTITLE');
    expect(trackedSources).not.toContain('DESCRIPTION');

    for (const row of tracked.data) {
      expect(row.active).toBe(true);
    }
    expect(tracked.skipDuplicates).toBe(true);
    expect(prisma.keyword.createMany.mock.calls[0][0].skipDuplicates).toBe(
      true,
    );
  });

  it('creates keyword rows in text order whatever order the snapshot yields them', async () => {
    const prisma = buildPrisma();
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    const texts = data.map((row) => row.text);
    expect(texts.length).toBeGreaterThan(1);
    expect(texts).toEqual([...texts].sort());
  });

  it('tracks title and summary candidates for google play, not subtitle', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.GOOGLE_PLAY,
      country: 'us',
      isCompetitor: false,
    });
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [tracked] = prisma.trackedKeyword.createMany.mock.calls[0];
    const trackedSources = tracked.data.map((row) => row.source);
    expect(trackedSources).toContain('TITLE');
    expect(trackedSources).toContain('DESCRIPTION');
    expect(trackedSources).not.toContain('SUBTITLE');
  });

  it('caps auto tracked keywords at 15', async () => {
    const prisma = buildPrisma();
    prisma.appSnapshot.findFirst.mockResolvedValue({
      title: 'alpha bravo charlie delta echo foxtrot golf hotel india juliet',
      subtitle: 'kilo lima mike november oscar papa quebec romeo sierra tango',
      summary: null,
    });
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    expect(prisma.trackedKeyword.createMany.mock.calls[0][0].data).toHaveLength(
      15,
    );
  });

  it('tracks the words of a japanese listing rather than its sentences', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.GOOGLE_PLAY,
      country: 'jp',
      isCompetitor: false,
    });
    prisma.appSnapshot.findFirst.mockResolvedValue({
      title: 'メルカリ - フリマアプリ',
      subtitle: null,
      summary:
        'かんたんスマホ決済のメルペイでお得にショッピングも ふりま あぷり',
    });
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.keyword.createMany.mock.calls[0];
    const texts = data.map((row) => row.text);
    expect(texts).toHaveLength(9);
    expect(texts).toEqual(
      expect.arrayContaining(['メルカリ', 'フリマアプリ', 'スマホ決済']),
    );
    expect(texts.filter((text) => text.length > 10)).toEqual([]);
  });

  it('does nothing for a competitor, whose positions ride the primary search', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'rival',
      store: Store.APP_STORE,
      country: 'us',
      isCompetitor: true,
    });
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('rival');

    expect(prisma.trackedKeyword.createMany).not.toHaveBeenCalled();
    expect(prisma.keyword.createMany).not.toHaveBeenCalled();
  });

  it('does nothing when the app has no snapshot', async () => {
    const prisma = buildPrisma();
    prisma.appSnapshot.findFirst.mockResolvedValue(null);
    const service = buildService(prisma, buildQueue());

    await service.trackFromSnapshot('app1');

    expect(prisma.trackedKeyword.createMany).not.toHaveBeenCalled();
  });

  it('tracks the phrases of an import without queueing a check or a score', async () => {
    const prisma = buildPrisma();
    const queue = buildQueue();
    const schedule = jest.fn();
    const service = buildService(prisma, queue, schedule);

    const tracked = await service.trackFromSnapshot('app1');

    const [{ data }] = prisma.trackedKeyword.createMany.mock.calls[0];
    expect(tracked).toEqual(data.map((row) => row.keywordId));
    expect(tracked.length).toBeGreaterThan(0);
    expect(schedule).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('checks the phrases a later snapshot adds before scoring them', async () => {
    const prisma = buildPrisma();
    prisma.trackedKeyword.findMany.mockResolvedValue([{ keywordId: 'kw1' }]);
    const queue = buildQueue();
    const schedule = jest.fn();
    const service = buildService(prisma, queue, schedule);

    await service.syncFromLaterSnapshot('app1');

    const [{ data }] = prisma.trackedKeyword.createMany.mock.calls[0];
    const added = data
      .map((row) => row.keywordId)
      .filter((keywordId) => keywordId !== 'kw1');
    expect(added.length).toBeGreaterThan(0);
    expect(prisma.trackedKeyword.findMany).toHaveBeenCalledWith({
      where: {
        appId: 'app1',
        keywordId: { in: data.map((row) => row.keywordId) },
      },
      select: { keywordId: true },
    });
    expect(schedule).toHaveBeenCalledWith('app1', added);
    expect(schedule.mock.invocationCallOrder[0]).toBeLessThan(
      queue.add.mock.invocationCallOrder[0],
    );
  });

  it('stops tracking the phrases it added when their checks cannot be queued', async () => {
    const prisma = buildPrisma();
    prisma.trackedKeyword.findMany.mockResolvedValue([{ keywordId: 'kw1' }]);
    const queue = buildQueue();
    const schedule = jest
      .fn()
      .mockRejectedValue(new Error('redis is unreachable'));
    const service = buildService(prisma, queue, schedule);

    await expect(service.syncFromLaterSnapshot('app1')).rejects.toThrow(
      'redis is unreachable',
    );

    const [, added] = schedule.mock.calls[0] as [string, string[]];
    expect(added).not.toContain('kw1');
    expect(prisma.trackedKeyword.deleteMany).toHaveBeenCalledWith({
      where: { appId: 'app1', keywordId: { in: added } },
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('checks nothing when a later snapshot adds no phrase', async () => {
    const prisma = buildPrisma();
    prisma.app.findUnique.mockResolvedValue({
      id: 'app1',
      store: Store.APP_STORE,
      country: 'us',
      isCompetitor: true,
    });
    const schedule = jest.fn();
    const service = buildService(prisma, buildQueue(), schedule);

    await service.syncFromLaterSnapshot('app1');

    expect(schedule).not.toHaveBeenCalled();
  });
});

describe('KeywordsService.compare', () => {
  const buildService = (prisma: unknown) =>
    new KeywordsService(
      prisma as PrismaService,
      new KeywordTracker(
        prisma as PrismaService,
        { add: jest.fn() } as unknown as Queue,
        { add: jest.fn() } as unknown as Queue,
        new WorkspaceContext(),
      ),
      quotaOff(prisma as PrismaService),
      { request: jest.fn() } as unknown as MarketListingRequests,
      { schedule: jest.fn() } as unknown as FirstPositionChecks,
    );

  interface StoredPosition {
    appId: string;
    keywordId: string;
    position: number | null;
  }

  const POSITIONS: StoredPosition[] = [
    { appId: 'app1', keywordId: 'kwGap', position: null },
    { appId: 'rival', keywordId: 'kwGap', position: 3 },
    { appId: 'app1', keywordId: 'kwLead', position: 2 },
    { appId: 'rival', keywordId: 'kwLead', position: 40 },
  ];

  const METRICS = [
    { keywordId: 'kwGap', traffic: 5, difficulty: 3 },
    { keywordId: 'kwLead', traffic: 8, difficulty: 4 },
  ];

  const newestRows =
    (positions: StoredPosition[]) =>
    (...sent: unknown[]): Promise<object[]> => {
      const { sql } = sentSql(sent);
      if (sql.includes('"KeywordMetric"')) return Promise.resolve(METRICS);
      if (!readsDays(sent)) return Promise.resolve([]);
      const today = utcToday();
      return Promise.resolve(
        dayRowsOf(
          positions.map((stored) => ({ ...stored, date: today })),
          sent,
        ),
      );
    };

  const buildPrisma = (positions = POSITIONS) => {
    const client = {
      $queryRaw: jest.fn(newestRows(positions)),
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    return {
      app: {
        findFirst: jest.fn().mockResolvedValue({ id: 'app1' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'rival', name: 'Rival' }]),
      },
      trackedKeyword: {
        findMany: jest.fn().mockResolvedValue([
          {
            keywordId: 'kwGap',
            keyword: {
              text: 'habit tracker',
              country: 'us',
            },
          },
          {
            keywordId: 'kwLead',
            keyword: {
              text: 'daily planner',
              country: 'de',
            },
          },
        ]),
      },
      ...client,
      withTransaction: (run: (tx: typeof client) => unknown) => run(client),
    };
  };

  it('flags a gap when a competitor leads the top 10 and lists competitors', async () => {
    const service = buildService(buildPrisma());

    const result = await service.compare('app1', false);

    expect(result.competitors).toEqual([{ id: 'rival', name: 'Rival' }]);
    const gapRow = result.rows.find((row) => row.keywordId === 'kwGap');
    const leadRow = result.rows.find((row) => row.keywordId === 'kwLead');
    expect(gapRow?.gap).toBe(true);
    expect(gapRow?.you).toBeNull();
    expect(gapRow?.positions.rival).toBe(3);
    expect(leadRow?.gap).toBe(false);
    expect(result.rows[0].keywordId).toBe('kwGap');
  });

  it('filters to gaps only when requested', async () => {
    const service = buildService(buildPrisma());

    const result = await service.compare('app1', true);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].keywordId).toBe('kwGap');
  });

  it('names the market of each row', async () => {
    const service = buildService(buildPrisma());

    const result = await service.compare('app1', false);

    expect(result.rows.find((row) => row.keywordId === 'kwGap')?.country).toBe(
      'us',
    );
    expect(result.rows.find((row) => row.keywordId === 'kwLead')?.country).toBe(
      'de',
    );
  });
  it('tells an app checked and not found from one that was never checked', async () => {
    const prisma = buildPrisma([
      { appId: 'app1', keywordId: 'kwGap', position: null },
      { appId: 'rival', keywordId: 'kwLead', position: null },
    ]);
    const service = buildService(prisma);

    const result = await service.compare('app1', false);

    const gapRow = result.rows.find((row) => row.keywordId === 'kwGap');
    const leadRow = result.rows.find((row) => row.keywordId === 'kwLead');
    expect(gapRow?.positions.rival).toBeNull();
    expect(gapRow?.unchecked).toEqual(['rival']);
    expect(leadRow?.you).toBeNull();
    expect(leadRow?.unchecked).toEqual(['app1']);
  });

  it('answers the newest score of each keyword', async () => {
    const service = buildService(buildPrisma());

    const { rows } = await service.compare('app1', false);

    expect(
      rows.map(({ keywordId, traffic, difficulty }) => ({
        keywordId,
        traffic,
        difficulty,
      })),
    ).toEqual(METRICS);
  });

  it('reads nothing of a score but its two numbers', async () => {
    const prisma = buildPrisma();

    await buildService(prisma).compare('app1', false);

    const [scoreRead] = prisma.$queryRaw.mock.calls
      .map((sent) => sentSql(sent).sql)
      .filter((sql) => sql.includes('"KeywordMetric"'));
    expect(scoreRead).toContain('traffic, difficulty');
    expect(scoreRead).not.toContain('stats');
  });

  it('answers the own newest checks beside the comparison', async () => {
    const service = buildService(
      buildPrisma([
        { appId: 'app1', keywordId: 'kwGap', position: null },
        { appId: 'rival', keywordId: 'kwLead', position: 4 },
      ]),
    );

    const { ownChecks } = await service.checkedComparison('app1');

    expect(ownChecks).toEqual(
      new Map([['kwGap', { day: utcDayOf(new Date()), position: null }]]),
    );
  });

  it("asks for the keyword's country", async () => {
    const prisma = buildPrisma();
    const service = buildService(prisma);

    await service.compare('app1', false);

    const [query] = prisma.trackedKeyword.findMany.mock.calls[0] as [
      { select: { keyword: { select: { country?: boolean } } } },
    ];
    expect(query.select.keyword.select.country).toBe(true);
  });
});

describe('KeywordsService.listTracked serp volatility', () => {
  const buildService = (prisma: unknown) =>
    new KeywordsService(
      prisma as PrismaService,
      new KeywordTracker(
        prisma as PrismaService,
        { add: jest.fn() } as unknown as Queue,
        { add: jest.fn() } as unknown as Queue,
        new WorkspaceContext(),
      ),
      quotaOff(prisma as PrismaService),
      { request: jest.fn() } as unknown as MarketListingRequests,
      { schedule: jest.fn() } as unknown as FirstPositionChecks,
    );

  const trackedRow = (keywordId: string, text: string) => ({
    keywordId,
    source: 'MANUAL',
    active: true,
    relevance: null,
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    keyword: { text, country: 'us', rankings: [] },
  });

  const buildPrisma = () => ({
    keywordField: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: rawReads({
      firstPlace: new Date('2026-07-08T00:00:00.000Z'),
      serpDays: [
        { keywordId: 'kwStable', day: '2026-07-07', apps: ['a', 'b'] },
        { keywordId: 'kwStable', day: '2026-07-08', apps: ['b', 'a'] },
        { keywordId: 'kwChurn', day: '2026-07-07', apps: ['a', 'b'] },
        { keywordId: 'kwChurn', day: '2026-07-08', apps: ['x', 'y'] },
      ],
    }),
    app: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'app1',
        store: Store.APP_STORE,
        country: 'us',
        storeAppId: 'store1',
      }),
    },
    appSnapshot: { findFirst: jest.fn().mockResolvedValue(null) },
    trackedKeyword: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          trackedRow('kwStable', 'habit tracker'),
          trackedRow('kwChurn', 'daily planner'),
          trackedRow('kwUnchecked', 'sleep timer'),
        ]),
    },
  });

  it('scores a stable keyword 0, a churning keyword above 0 and an unchecked keyword null', async () => {
    const service = buildService(buildPrisma());

    const items = await service.listTracked('app1');
    const byId = new Map(items.map((item) => [item.keywordId, item]));

    expect(byId.get('kwStable')?.serpVolatility7d).toBe(0);
    expect(byId.get('kwChurn')?.serpVolatility7d).toBe(100);
    expect(byId.get('kwUnchecked')?.serpVolatility7d).toBeNull();
  });

  it('loads hold facts only when the list asks for them', async () => {
    const withRanking = (row: ReturnType<typeof trackedRow>) => ({
      ...row,
      keyword: {
        ...row.keyword,
        rankings: [
          { position: 5, date: new Date(), depth: 200, resultCount: null },
        ],
      },
    });
    const holdFacts = jest.fn<Promise<unknown[]>, []>().mockResolvedValue([
      {
        keywordId: 'kwStable',
        bestPosition: 2,
        daysInTier: 4,
        latestPosition: 5,
        latestDate: new Date().toISOString().slice(0, 10),
      },
    ]);
    const prisma = {
      ...buildPrisma(),
      trackedKeyword: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            withRanking(trackedRow('kwStable', 'habit tracker')),
            trackedRow('kwChurn', 'daily planner'),
            trackedRow('kwUnchecked', 'sleep timer'),
          ]),
      },
      $queryRaw: jest.fn((...call: unknown[]) =>
        sentSql(call).sql.includes('"KeywordRanking"')
          ? holdFacts()
          : Promise.resolve([]),
      ),
    };
    const service = buildService(prisma);

    const plain = await service.listTracked('app1');
    expect(holdFacts).not.toHaveBeenCalled();
    const plainRow = plain.find((item) => item.keywordId === 'kwStable');
    expect(plainRow).not.toHaveProperty('bestPosition');
    expect(plainRow).not.toHaveProperty('daysInTier');
    expect(plainRow).not.toHaveProperty('heldTier');

    const withFacts = await service.listTracked('app1', undefined, undefined, {
      holdFacts: true,
    });
    expect(holdFacts).toHaveBeenCalledTimes(1);
    const factsRow = withFacts.find((item) => item.keywordId === 'kwStable');
    expect(factsRow?.bestPosition).toBe(2);
    expect(factsRow?.positionDeltaFromBest).toBe(3);
    expect(factsRow?.daysInTier).toBe(4);
    expect(factsRow?.heldTier).toBe(10);
  });
});

describe('KeywordsService.listTracked competitors in the top 10', () => {
  const today = () => new Date(`${utcDayOf(new Date())}T00:00:00.000Z`);
  const daysAgo = (days: number) =>
    new Date(today().getTime() - days * 24 * 60 * 60 * 1000);

  const buildService = (prisma: unknown) =>
    new KeywordsService(
      prisma as PrismaService,
      new KeywordTracker(
        prisma as PrismaService,
        { add: jest.fn() } as unknown as Queue,
        { add: jest.fn() } as unknown as Queue,
        new WorkspaceContext(),
      ),
      quotaOff(prisma as PrismaService),
      { request: jest.fn() } as unknown as MarketListingRequests,
      { schedule: jest.fn() } as unknown as FirstPositionChecks,
    );

  const trackedRow = (keywordId: string, text: string) => ({
    keywordId,
    source: 'MANUAL',
    active: true,
    relevance: null,
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    keyword: { text, country: 'us', rankings: [] },
  });

  const searched = (
    keywordId: string,
    date: Date,
    apps: string[],
  ): SerpDayRow => ({ keywordId, day: date.toISOString().slice(0, 10), apps });

  const buildPrisma = (competitors: string[]) => ({
    keywordField: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: rawReads({
      firstPlace: today(),
      serpDays: [
        searched('kwFresh', daysAgo(1), ['c1']),
        searched('kwFresh', today(), ['c1', 'store1', 'c2', 'x']),
        searched('kwStale', daysAgo(3), ['c1']),
      ],
    }),
    app: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'app1',
        store: Store.APP_STORE,
        country: 'us',
        storeAppId: 'store1',
      }),
      findMany: jest
        .fn()
        .mockResolvedValue(competitors.map((storeAppId) => ({ storeAppId }))),
    },
    appSnapshot: { findFirst: jest.fn().mockResolvedValue(null) },
    trackedKeyword: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          trackedRow('kwFresh', 'habit tracker'),
          trackedRow('kwStale', 'daily planner'),
          trackedRow('kwUnchecked', 'sleep timer'),
        ]),
    },
  });

  const listWithFacts = (prisma: ReturnType<typeof buildPrisma>) =>
    buildService(prisma).listTracked('app1', undefined, undefined, {
      competitorFacts: true,
    });

  it('leaves the count off and reads no competitor when not asked', async () => {
    const prisma = buildPrisma(['c1']);

    const items = await buildService(prisma).listTracked('app1');

    expect(prisma.app.findMany).not.toHaveBeenCalled();
    for (const item of items) {
      expect(item).not.toHaveProperty('competitorsInTop10');
    }
  });

  it('counts the distinct competitors of the newest day', async () => {
    const prisma = buildPrisma(['c1', 'c2']);

    const items = await listWithFacts(prisma);

    expect(prisma.app.findMany).toHaveBeenCalledWith({
      where: { primaryAppId: 'app1', isCompetitor: true },
      select: { storeAppId: true },
    });
    expect(
      items.find((item) => item.keywordId === 'kwFresh')?.competitorsInTop10,
    ).toBe(2);
  });

  it('answers null for a keyword with no snapshot or an old one', async () => {
    const byId = new Map(
      (await listWithFacts(buildPrisma(['c1']))).map((item) => [
        item.keywordId,
        item,
      ]),
    );

    expect(byId.get('kwUnchecked')?.competitorsInTop10).toBeNull();
    expect(byId.get('kwStale')?.competitorsInTop10).toBeNull();
  });

  it('answers null for every keyword of an app with no competitor', async () => {
    const items = await listWithFacts(buildPrisma([]));

    expect(items.map((item) => item.competitorsInTop10)).toEqual([
      null,
      null,
      null,
    ]);
  });

  describe('coverage facts', () => {
    afterEach(() => jest.restoreAllMocks());

    it('asks the listing facts for coverage only when the list asks for it', async () => {
      const facts = jest
        .spyOn(listingFactsModule, 'listingFacts')
        .mockResolvedValue({ snapshotText: '' });

      await buildService(buildPrisma([])).listTracked(
        'app1',
        undefined,
        undefined,
        { coverageFacts: true },
      );
      await buildService(buildPrisma([])).listTracked('app1');

      expect(facts.mock.calls.map((call) => call[3])).toEqual([
        { coverage: true },
        { coverage: undefined },
      ]);
    });
  });
});

describe('KeywordsService.listTracked play acquisitions', () => {
  const buildService = (prisma: unknown) =>
    new KeywordsService(
      prisma as PrismaService,
      new KeywordTracker(
        prisma as PrismaService,
        { add: jest.fn() } as unknown as Queue,
        { add: jest.fn() } as unknown as Queue,
        new WorkspaceContext(),
      ),
      quotaOff(prisma as PrismaService),
      { request: jest.fn() } as unknown as MarketListingRequests,
      { schedule: jest.fn() } as unknown as FirstPositionChecks,
    );

  const trackedRow = (keywordId: string, text: string) => ({
    keywordId,
    source: 'MANUAL',
    active: true,
    relevance: null,
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    keyword: { text, country: 'us', rankings: [] },
  });

  const buildPrisma = (store: Store) => ({
    keywordField: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: rawReads(),
    app: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'app1',
        store,
        country: 'us',
        storeAppId: 'com.example.habits',
      }),
    },
    appSnapshot: { findFirst: jest.fn().mockResolvedValue(null) },
    trackedKeyword: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          trackedRow('kwHabit', 'habit tracker'),
          trackedRow('kwSleep', 'sleep timer'),
        ]),
    },
    serpEntry: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    storeReportRequest: {
      findFirst: jest.fn().mockResolvedValue({ id: 'req_play' }),
    },
    storeFunnelSearchTerm: {
      findMany: jest.fn().mockResolvedValue([
        {
          month: new Date('2026-08-01T00:00:00.000Z'),
          normalized: 'habit tracker',
          visitors: 900,
          acquisitions: 50,
        },
        {
          month: new Date('2026-09-01T00:00:00.000Z'),
          normalized: 'habit tracker',
          visitors: 520,
          acquisitions: 31,
        },
      ]),
    },
  });

  it("joins the newest month's acquisitions by normalized text", async () => {
    const prisma = buildPrisma(Store.GOOGLE_PLAY);

    const items = await buildService(prisma).listTracked('app1');
    const byId = new Map(items.map((item) => [item.keywordId, item]));

    expect(byId.get('kwHabit')?.playAcquisitions).toEqual({
      month: '2026-09-01',
      visitors: 520,
      acquisitions: 31,
    });
    expect(byId.get('kwSleep')?.playAcquisitions).toBeNull();
    expect(prisma.storeFunnelSearchTerm.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: 'app1',
          normalized: { in: ['habit tracker', 'sleep timer'] },
        },
      }),
    );
  });

  it('answers no acquisitions while play is not connected', async () => {
    const prisma = buildPrisma(Store.GOOGLE_PLAY);
    prisma.storeReportRequest.findFirst.mockResolvedValue(null);

    const items = await buildService(prisma).listTracked('app1');

    expect(items.every((item) => item.playAcquisitions === null)).toBe(true);
    expect(prisma.storeFunnelSearchTerm.findMany).not.toHaveBeenCalled();
  });

  it('leaves app store keywords without the field', async () => {
    const prisma = buildPrisma(Store.APP_STORE);

    const items = await buildService(prisma).listTracked('app1');

    expect(items.every((item) => !('playAcquisitions' in item))).toBe(true);
    expect(prisma.storeFunnelSearchTerm.findMany).not.toHaveBeenCalled();
  });
});

describe('KeywordsService country tracking', () => {
  const buildService = (
    prisma: unknown,
    queue: { add: jest.Mock },
    schedule: jest.Mock = jest.fn(),
  ) =>
    new KeywordsService(
      prisma as PrismaService,
      new KeywordTracker(
        prisma as PrismaService,
        queue as unknown as Queue,
        queue as unknown as Queue,
        new WorkspaceContext(),
      ),
      quotaOff(prisma as PrismaService),
      { request: jest.fn() } as unknown as MarketListingRequests,
      { schedule } as unknown as FirstPositionChecks,
    );

  it('adds a keyword into the requested market, not the app home country', async () => {
    const queue = { add: jest.fn() };
    const keywordCreateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      keywordField: { findMany: jest.fn().mockResolvedValue([]) },
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'app1',
          store: Store.APP_STORE,
          country: 'us',
          storeAppId: 's',
        }),
      },
      keyword: {
        createMany: keywordCreateMany,
        findMany: jest.fn().mockResolvedValue([{ id: 'kw1', text: 'fitness' }]),
      },
      keywordMetric: { findFirst: jest.fn().mockResolvedValue(null) },
      trackedKeyword: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      appSnapshot: { findFirst: jest.fn().mockResolvedValue(null) },
      withTransaction: (run: (tx: unknown) => unknown) => run(prisma),
    };

    await buildService(prisma, queue).addManual('app1', ['fitness'], 'pl');

    const calls = keywordCreateMany.mock.calls as Array<
      [{ data: { country: string }[] }]
    >;
    expect(calls[0][0].data[0].country).toBe('pl');
    const lookup = (
      prisma.keyword.findMany.mock.calls as Array<
        [{ where: { country: string } }]
      >
    )[0][0];
    expect(lookup.where.country).toBe('pl');
  });

  it('checks the first position before it asks for the first score', async () => {
    const order: string[] = [];
    const queue = {
      add: jest.fn(() => {
        order.push('score');
        return Promise.resolve();
      }),
    };
    const schedule = jest.fn(() => {
      order.push('check');
      return Promise.resolve(1);
    });
    const prisma = {
      keywordField: { findMany: jest.fn().mockResolvedValue([]) },
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'app1',
          store: Store.APP_STORE,
          country: 'us',
          storeAppId: 's',
        }),
      },
      keyword: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([{ id: 'kw1', text: 'fitness' }]),
      },
      keywordMetric: { findFirst: jest.fn().mockResolvedValue(null) },
      trackedKeyword: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      appSnapshot: { findFirst: jest.fn().mockResolvedValue(null) },
      withTransaction: (run: (tx: unknown) => unknown) => run(prisma),
    };

    await buildService(prisma, queue, schedule).addManual('app1', ['fitness']);

    expect(order).toEqual(['check', 'score']);
  });

  it('checks the positions of the keywords it starts tracking, not those already active', async () => {
    const schedule = jest.fn().mockResolvedValue(1);
    const prisma = {
      keywordField: { findMany: jest.fn().mockResolvedValue([]) },
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'app1',
          store: Store.APP_STORE,
          country: 'us',
          storeAppId: 's',
        }),
      },
      keyword: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        findMany: jest.fn().mockResolvedValue([
          { id: 'kw1', text: 'fitness' },
          { id: 'kw2', text: 'workout' },
        ]),
      },
      keywordMetric: { findFirst: jest.fn().mockResolvedValue(null) },
      trackedKeyword: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest
          .fn()
          .mockResolvedValueOnce([{ keywordId: 'kw2' }])
          .mockResolvedValue([]),
      },
      appSnapshot: { findFirst: jest.fn().mockResolvedValue(null) },
      withTransaction: (run: (tx: unknown) => unknown) => run(prisma),
    };

    await buildService(prisma, { add: jest.fn() }, schedule).addManual('app1', [
      'fitness',
      'workout',
    ]);

    expect(prisma.trackedKeyword.findMany).toHaveBeenNthCalledWith(1, {
      where: { appId: 'app1', active: true, keywordId: { in: ['kw1', 'kw2'] } },
      select: { keywordId: true },
    });
    expect(schedule).toHaveBeenCalledWith('app1', ['kw1']);
  });

  it('summarizes tracked markets home-first with counts including an empty home', async () => {
    const prisma = {
      keywordField: { findMany: jest.fn().mockResolvedValue([]) },
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'app1',
          store: Store.APP_STORE,
          country: 'us',
          storeAppId: 's',
        }),
      },
      trackedKeyword: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { keyword: { country: 'pl' } },
            { keyword: { country: 'pl' } },
            { keyword: { country: 'de' } },
          ]),
      },
    };

    const summary = await buildService(prisma, {
      add: jest.fn(),
    }).keywordCountries('app1');

    expect(summary[0]).toEqual({ country: 'us', keywordCount: 0 });
    expect(summary).toContainEqual({ country: 'pl', keywordCount: 2 });
    expect(summary).toContainEqual({ country: 'de', keywordCount: 1 });
    expect(summary.findIndex((row) => row.country === 'pl')).toBeLessThan(
      summary.findIndex((row) => row.country === 'de'),
    );
  });
});

describe('KeywordsService keyword class', () => {
  const homeApp = {
    id: 'app1',
    store: Store.APP_STORE,
    country: 'us',
    storeAppId: 's',
  };
  const brandRow = {
    name: 'Forest: Stay Focused',
    snapshots: [{ raw: { developer: 'Seekrtech Inc.' } }],
    competitors: [{ name: 'Todoist - To-Do List' }],
  };
  const tracked = (keywordId: string, text: string) => ({
    keywordId,
    source: 'MANUAL',
    active: true,
    relevance: null,
    tags: [],
    note: null,
    keywordClass: null,
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    keyword: {
      text,
      country: 'us',
      store: 'APP_STORE',
      rankings: [],
    },
  });

  const buildPrisma = (metrics: object[] = []) => {
    const prisma = {
      keywordField: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: rawReads({ metrics }),
      app: {
        findFirst: jest.fn(({ select }: { select: { name?: boolean } }) =>
          Promise.resolve(select.name ? brandRow : homeApp),
        ),
      },
      appSnapshot: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      appLocalization: { findMany: jest.fn().mockResolvedValue([]) },
      trackedKeyword: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            tracked('kwOwn', 'forest'),
            tracked('kwRival', 'todoist'),
            tracked('kwGeneric', 'habit tracker'),
          ]),
        findUnique: jest.fn().mockResolvedValue({
          active: true,
          keyword: { store: Store.APP_STORE, country: 'us' },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      serpEntry: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    return prisma;
  };

  const buildService = (prisma: ReturnType<typeof buildPrisma>) =>
    new KeywordsService(
      prisma as unknown as PrismaService,
      new KeywordTracker(
        prisma as unknown as PrismaService,
        { add: jest.fn() } as unknown as Queue,
        { add: jest.fn() } as unknown as Queue,
        new WorkspaceContext(),
      ),
      quotaOff(prisma as unknown as PrismaService),
      { request: jest.fn() } as unknown as MarketListingRequests,
      { schedule: jest.fn() } as unknown as FirstPositionChecks,
    );

  const brandQueries = (prisma: ReturnType<typeof buildPrisma>) =>
    (
      prisma.app.findFirst.mock.calls as [{ select: { name?: boolean } }][]
    ).filter(([args]) => args.select.name).length;

  it('answers the class of every keyword when the list asks for it', async () => {
    const prisma = buildPrisma();
    const items = await buildService(prisma).listTracked(
      'app1',
      undefined,
      undefined,
      { brandFacts: true },
    );
    expect(
      Object.fromEntries(
        items.map((item) => [
          item.keywordId,
          [item.keywordClass, item.keywordClassSource],
        ]),
      ),
    ).toEqual({
      kwOwn: ['ownBrand', 'detected'],
      kwRival: ['competitorBrand', 'detected'],
      kwGeneric: ['generic', 'detected'],
    });
    expect(brandQueries(prisma)).toBe(1);
  });

  it('reads a phrase holding a tracked competitor brand as one', async () => {
    const prisma = buildPrisma([
      {
        keywordId: 'kwHalyk',
        date: new Date('2026-12-01T00:00:00.000Z'),
        stats: {
          top10: [
            {
              title: 'Halyk Homebank',
              developer: 'Halyk Bank JSC',
              storeAppId: '1',
            },
          ],
        },
      },
    ]);
    prisma.trackedKeyword.findMany.mockResolvedValue([
      tracked('kwHalyk', 'halyk'),
      tracked('kwPhrase', 'halyk переводы'),
    ]);
    const items = await buildService(prisma).listTracked(
      'app1',
      undefined,
      undefined,
      { brandFacts: true },
    );
    expect(
      Object.fromEntries(
        items.map((item) => [item.keywordId, item.keywordClass]),
      ),
    ).toEqual({ kwHalyk: 'competitorBrand', kwPhrase: 'competitorBrand' });
  });

  describe('a generic word that is also the name of a leading app', () => {
    const leaders = [
      ['Obsidian - Connected Notes', 'Dynalist Inc.'],
      ['Obsidian Stone Finder', 'Rock Maps'],
      ['Black Obsidian Icons', 'Icon House'],
    ];
    const top10 = leaders.map(([title, developer], index) => ({
      title,
      developer,
      storeAppId: `${index}`,
    }));
    const obsidianItem = async (subtitle: string | null) => {
      const prisma = buildPrisma([
        {
          keywordId: 'kwObsidian',
          date: new Date('2026-12-01T00:00:00.000Z'),
          stats: { top10 },
        },
      ]);
      prisma.trackedKeyword.findMany.mockResolvedValue([
        tracked('kwObsidian', 'obsidian'),
      ]);
      prisma.appSnapshot.findFirst.mockResolvedValue({
        id: 'snap1',
        title: 'Forest: Stay Focused',
        subtitle,
        summary: null,
        description: 'Export your notes to Obsidian',
      });
      const [item] = await buildService(prisma).listTracked(
        'app1',
        undefined,
        undefined,
        { brandFacts: true },
      );
      return item;
    };

    it('is flagged', async () => {
      expect(await obsidianItem('Focus timer')).toMatchObject({
        keywordClass: 'generic',
        possibleBrand: true,
      });
    });

    it('is not flagged once the own subtitle shows it', async () => {
      const item = await obsidianItem('Obsidian notes');

      expect(item.keywordClass).toBe('generic');
      expect(item).not.toHaveProperty('possibleBrand');
    });
  });

  it('reads no brand profile and answers no class without the option', async () => {
    const prisma = buildPrisma();
    const items = await buildService(prisma).listTracked('app1');
    expect(brandQueries(prisma)).toBe(0);
    expect(items.every((item) => !('keywordClass' in item))).toBe(true);
  });

  it('answers the class after an update', async () => {
    const prisma = buildPrisma();
    const item = await buildService(prisma).updateKeyword('app1', 'kwOwn', {
      note: 'x',
    });
    expect(item.keywordClass).toBe('ownBrand');
    expect(item.keywordClassSource).toBe('detected');
  });

  const updateData = (prisma: ReturnType<typeof buildPrisma>) =>
    (prisma.trackedKeyword.update.mock.calls as [{ data: unknown }][])[0][0]
      .data;

  it("stores the owner's class and nothing else", async () => {
    const prisma = buildPrisma();
    await buildService(prisma).updateKeyword('app1', 'kwOwn', {
      keywordClass: 'ownBrand',
    });
    expect(updateData(prisma)).toEqual({ keywordClass: 'ownBrand' });
  });

  it("clears the owner's class with null", async () => {
    const prisma = buildPrisma();
    await buildService(prisma).updateKeyword('app1', 'kwOwn', {
      keywordClass: null,
    });
    expect(updateData(prisma)).toEqual({ keywordClass: null });
  });

  it('leaves the class alone when the update does not name it', async () => {
    const prisma = buildPrisma();
    await buildService(prisma).updateKeyword('app1', 'kwOwn', { note: 'x' });
    expect(updateData(prisma)).toEqual({ note: 'x' });
  });
});
