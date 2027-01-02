import { randomBytes } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { SecretBox } from '../common/crypto/secret-box';
import type { PrismaService } from '../prisma/prisma.service';
import { StoreFunnelService } from './store-funnel.service';

const NOW = new Date('2026-10-16T12:00:00.000Z');
const NOVEMBER_NOW = new Date('2026-11-10T12:00:00.000Z');

type AggregateArgs = {
  where?: { territory?: string; date?: { lt?: Date } };
};

const aggregateFor = (latest: Date, earlier: Date | null) =>
  jest.fn((args: AggregateArgs) =>
    Promise.resolve(
      args.where?.territory === 'all' && args.where.date?.lt
        ? { _max: { date: earlier } }
        : args.where?.territory === 'all'
          ? { _max: { date: latest } }
          : { _min: { date: null }, _max: { date: null } },
    ),
  );

interface Setup {
  app: { id: string; store: string; isCompetitor: boolean } | null;
  request: { id: string } | null;
  box: SecretBox | null;
}

function build(overrides: Partial<Setup> = {}) {
  const { app, request, box }: Setup = {
    app: { id: 'app_1', store: 'APP_STORE', isCompetitor: false },
    request: { id: 'req_1' },
    box: new SecretBox(randomBytes(32)),
    ...overrides,
  };
  const prisma = {
    app: { findFirst: jest.fn().mockResolvedValue(app) },
    storeReportRequest: {
      findMany: jest
        .fn()
        .mockResolvedValue(request ? [{ appId: 'app_1' }] : []),
    },
    storeFunnelPageDay: { findMany: jest.fn().mockResolvedValue([]) },
    storeFunnelDay: {
      groupBy: jest.fn().mockResolvedValue([
        {
          date: new Date('2026-10-10T00:00:00.000Z'),
          sourceType: 'search',
          pageType: 'productPage',
          _sum: {
            impressions: 10,
            uniqueImpressions: 10,
            pageViews: 4,
            uniquePageViews: 4,
            gets: 1,
            uniqueGets: 1,
          },
        },
      ]),
      aggregate: jest.fn((args: { where?: { territory?: string } }) =>
        Promise.resolve(
          args.where?.territory === 'all'
            ? { _max: { date: new Date('2026-09-15T00:00:00.000Z') } }
            : {
                _min: { date: new Date('2026-08-01T00:00:00.000Z') },
                _max: { date: new Date('2026-10-15T00:00:00.000Z') },
              },
        ),
      ),
    },
    storeFunnelSearchTerm: { count: jest.fn().mockResolvedValue(0) },
  };
  const service = new StoreFunnelService(
    prisma as unknown as PrismaService,
    box,
  );
  return { service, prisma };
}

type GroupByArgs = { by: string[]; where: { date: unknown } };

const seriesReads = (prisma: ReturnType<typeof build>['prisma']) =>
  prisma.storeFunnelDay.groupBy.mock.calls
    .map(([args]: [GroupByArgs]) => args)
    .filter((args) => args.by.includes('sourceType'));

describe('StoreFunnelService', () => {
  it('answers connected false with empty series for a competitor', async () => {
    const { service, prisma } = build({
      app: { id: 'app_1', store: 'APP_STORE', isCompetitor: true },
    });

    await expect(service.report('app_1', { days: 90 }, NOW)).resolves.toEqual({
      appId: 'app_1',
      store: 'APP_STORE',
      country: null,
      connected: false,
      source: null,
      days: 90,
      completeThrough: null,
      points: [],
      windows: [],
    });
    expect(prisma.storeFunnelDay.groupBy).not.toHaveBeenCalled();
  });

  it('answers connected false when no active request reports the app', async () => {
    const { service } = build({ request: null });

    const report = await service.report('app_1', { days: 90 }, NOW);

    expect(report.connected).toBe(false);
    expect(report.points).toEqual([]);
  });

  it('answers connected false while store connections are off', async () => {
    const { service, prisma } = build({ box: null });

    const report = await service.report('app_1', { days: 90 }, NOW);

    expect(report.connected).toBe(false);
    expect(prisma.storeReportRequest.findMany).not.toHaveBeenCalled();
  });

  it('asks only for an ongoing request in the requested state of an active connection', async () => {
    const { service, prisma } = build();

    await service.report('app_1', { days: 90 }, NOW);

    expect(prisma.storeReportRequest.findMany).toHaveBeenCalledWith({
      where: {
        appId: { in: ['app_1'] },
        accessType: 'ONGOING',
        state: 'requested',
        connection: { status: 'active', store: 'APP_STORE' },
      },
      select: { appId: true },
    });
  });

  it('reads only the rows of the range the series and windows need, in the market asked for', async () => {
    const { service, prisma } = build();

    const report = await service.report(
      'app_1',
      { days: 90, country: 'de' },
      NOW,
    );

    expect(prisma.storeFunnelDay.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['date', 'sourceType', 'pageType'],
        where: {
          appId: 'app_1',
          date: { gte: new Date('2026-07-19T00:00:00.000Z') },
          country: 'de',
        },
      }),
    );
    expect(report).toMatchObject({
      connected: true,
      source: 'appStoreConnect',
      country: 'de',
      completeThrough: '2026-10-13',
    });
    expect(report.points).toHaveLength(90);
    expect(report.windows.map((window) => window.status)).toEqual([
      'measured',
      'measured',
      'measured',
    ]);
  });

  it('reads an old period apart from the days the windows need', async () => {
    const { service, prisma } = build();

    const report = await service.report(
      'app_1',
      { from: '2026-03-01', to: '2026-03-31' },
      NOW,
    );

    expect(seriesReads(prisma).map((args) => args.where.date)).toEqual([
      {
        gte: new Date('2026-03-01T00:00:00.000Z'),
        lte: new Date('2026-03-31T00:00:00.000Z'),
      },
      { gte: new Date('2026-08-19T00:00:00.000Z') },
    ]);
    expect(report.days).toBe(31);
    expect(report.points).toHaveLength(31);
    expect(report.points[0].date).toBe('2026-03-01');
    expect(report.points.at(-1)).toMatchObject({
      date: '2026-03-31',
      complete: true,
    });
  });

  it('keeps the windows and pages the same whatever the period', async () => {
    const { service, prisma } = build();
    const stored = (await prisma.storeFunnelDay.groupBy()) as unknown[];
    prisma.storeFunnelDay.groupBy.mockImplementation(
      ({ where }: { where: { date: { lte?: Date } } }) =>
        Promise.resolve(where.date.lte ? [] : stored),
    );

    const newest = await service.report('app_1', {}, NOW);
    const past = await service.report(
      'app_1',
      { from: '2026-03-01', to: '2026-03-31' },
      NOW,
    );

    expect(newest.points).toHaveLength(90);
    expect(past.windows).toEqual(newest.windows);
    expect(past.pages).toEqual(newest.pages);
    expect(past.completeThrough).toBe(newest.completeThrough);
  });

  it('reads every day of the windows while the console lags behind', async () => {
    const { service, prisma } = build();
    prisma.storeFunnelDay.aggregate.mockResolvedValue({
      _min: { date: new Date('2026-01-01T00:00:00.000Z') },
      _max: { date: new Date('2026-10-06T00:00:00.000Z') },
    });

    const report = await service.report('app_1', { days: 7 }, NOW);

    expect(prisma.storeFunnelDay.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: 'app_1',
          date: { gte: new Date('2026-08-12T00:00:00.000Z') },
        },
      }),
    );
    expect(report.windows.at(-1)).toMatchObject({
      days: 28,
      from: '2026-09-09',
      to: '2026-10-06',
    });
  });

  it.each([
    ['2026-08-18', 2],
    ['2026-08-19', 1],
    ['2026-09-01', 1],
  ])(
    'reads a period up to %s in %i queries around the first day of the windows',
    async (to, queries) => {
      const { service, prisma } = build();

      await service.report('app_1', { from: '2026-08-10', to }, NOW);

      expect(seriesReads(prisma)).toHaveLength(queries);
    },
  );

  it.each([
    ['GOOGLE_PLAY', undefined, { territory: 'all' }],
    ['GOOGLE_PLAY', 'de', { territory: { not: 'all' } }],
    ['APP_STORE', 'de', {}],
  ])(
    'marks the days the %s report of market %s holds no row for',
    async (store, country, scope) => {
      const { service, prisma } = build({
        app: { id: 'app_1', store, isCompetitor: false },
      });

      const report = await service.report(
        'app_1',
        { from: '2026-10-09', to: '2026-10-11', country },
        NOW,
      );

      expect(prisma.storeFunnelDay.groupBy).toHaveBeenCalledWith({
        by: ['date'],
        where: {
          appId: 'app_1',
          date: {
            gte: new Date('2026-10-09T00:00:00.000Z'),
            lte: new Date('2026-10-11T00:00:00.000Z'),
          },
          ...scope,
        },
      });
      expect(
        report.points.map(({ date, complete, reported }) => [
          date,
          complete,
          reported,
        ]),
      ).toEqual([
        ['2026-10-09', true, false],
        ['2026-10-10', true, true],
        ['2026-10-11', true, false],
      ]);
    },
  );

  it('names the first reported day, and leaves it out before the first report', async () => {
    const { service, prisma } = build();

    expect((await service.report('app_1', {}, NOW)).reportedFrom).toBe(
      '2026-08-01',
    );

    prisma.storeFunnelDay.aggregate.mockResolvedValue({
      _min: { date: null },
      _max: { date: null },
    });
    expect(await service.report('app_1', {}, NOW)).not.toHaveProperty(
      'reportedFrom',
    );
  });

  it('names the newest imported month when its play report named no search terms', async () => {
    const { service, prisma } = build({
      app: { id: 'app_1', store: 'GOOGLE_PLAY', isCompetitor: false },
    });

    const report = await service.report('app_1', { days: 90 }, NOW);

    expect(prisma.storeFunnelDay.aggregate).toHaveBeenCalledWith({
      where: { appId: 'app_1', territory: 'all' },
      _max: { date: true },
    });
    expect(prisma.storeFunnelSearchTerm.count).toHaveBeenCalledWith({
      where: { appId: 'app_1', month: new Date('2026-09-01T00:00:00.000Z') },
    });
    expect(report.noSearchTermsMonth).toBe('2026-09-01');
  });

  it('leaves the month out when the newest imported month named a term', async () => {
    const { service, prisma } = build({
      app: { id: 'app_1', store: 'GOOGLE_PLAY', isCompetitor: false },
    });
    prisma.storeFunnelSearchTerm.count.mockResolvedValue(3);

    const report = await service.report('app_1', { days: 90 }, NOW);

    expect(report.noSearchTermsMonth).toBeUndefined();
  });

  it('leaves the month out when no traffic file was imported at all', async () => {
    const { service, prisma } = build({
      app: { id: 'app_1', store: 'GOOGLE_PLAY', isCompetitor: false },
    });
    prisma.storeFunnelDay.aggregate.mockResolvedValue({
      _min: { date: null },
      _max: { date: null },
    });

    const report = await service.report('app_1', { days: 90 }, NOW);

    expect(report.noSearchTermsMonth).toBeUndefined();
    expect(prisma.storeFunnelSearchTerm.count).not.toHaveBeenCalled();
  });

  it('skips the month in progress when the newest complete month named a term', async () => {
    const { service, prisma } = build({
      app: { id: 'app_1', store: 'GOOGLE_PLAY', isCompetitor: false },
    });
    prisma.storeFunnelDay.aggregate = aggregateFor(
      new Date('2026-11-09T00:00:00.000Z'),
      new Date('2026-10-31T00:00:00.000Z'),
    );
    prisma.storeFunnelSearchTerm.count.mockImplementation(
      ({ where: { month } }: { where: { month: Date } }) =>
        Promise.resolve(
          month.getTime() === new Date('2026-10-01T00:00:00.000Z').getTime()
            ? 1
            : 0,
        ),
    );

    const report = await service.report('app_1', { days: 90 }, NOVEMBER_NOW);

    expect(report.noSearchTermsMonth).toBeUndefined();
    expect(prisma.storeFunnelSearchTerm.count).toHaveBeenCalledWith({
      where: { appId: 'app_1', month: new Date('2026-10-01T00:00:00.000Z') },
    });
  });

  it('names the month in progress when it is the only month imported', async () => {
    const { service, prisma } = build({
      app: { id: 'app_1', store: 'GOOGLE_PLAY', isCompetitor: false },
    });
    prisma.storeFunnelDay.aggregate = aggregateFor(
      new Date('2026-11-05T00:00:00.000Z'),
      null,
    );

    const report = await service.report('app_1', { days: 90 }, NOVEMBER_NOW);

    expect(report.noSearchTermsMonth).toBe('2026-11-01');
    expect(prisma.storeFunnelSearchTerm.count).toHaveBeenCalledWith({
      where: { appId: 'app_1', month: new Date('2026-11-01T00:00:00.000Z') },
    });
  });

  it('names the newest complete month when the month in progress has traffic rows', async () => {
    const { service, prisma } = build({
      app: { id: 'app_1', store: 'GOOGLE_PLAY', isCompetitor: false },
    });
    prisma.storeFunnelDay.aggregate = aggregateFor(
      new Date('2026-11-09T00:00:00.000Z'),
      new Date('2026-10-20T00:00:00.000Z'),
    );

    const report = await service.report('app_1', { days: 90 }, NOVEMBER_NOW);

    expect(prisma.storeFunnelDay.aggregate).toHaveBeenCalledWith({
      where: {
        appId: 'app_1',
        territory: 'all',
        date: { lt: new Date('2026-11-01T00:00:00.000Z') },
      },
      _max: { date: true },
    });
    expect(report.noSearchTermsMonth).toBe('2026-10-01');
  });

  it('throws 404 for an unknown app', async () => {
    const { service } = build({ app: null });

    await expect(
      service.report('nope', { days: 90 }, NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
