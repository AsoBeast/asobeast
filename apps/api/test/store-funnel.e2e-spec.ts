import './helpers/enable-store-connect';
import { Store } from '@prisma/client';
import type { FunnelSpikeReport, StoreFunnelReport } from '@asobeast/shared';
import request from 'supertest';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { seedApiToken } from './helpers/api-tokens';
import { ownerAgent } from './helpers/session';
import {
  startStoreConnectApp,
  type StoreConnectHarness,
} from './helpers/store-connect-harness';
import { clearRateLimitCounters, obliterateQueues } from './obliterate-queues';

const OTHER_WORKSPACE = 'ws_store_funnel_other';
const DAY_MS = 86_400_000;

const utcDay = (daysAgo: number): Date => {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      daysAgo * DAY_MS,
  );
};

const dateKey = (date: Date) => date.toISOString().slice(0, 10);

describe('Store funnel (e2e)', () => {
  let harness: StoreConnectHarness;
  let owner: Awaited<ReturnType<typeof ownerAgent>>;
  let appId: string;
  let competitorId: string;
  let foreignAppId: string;

  const connect = async (workspaceId = DEFAULT_WORKSPACE_ID) =>
    harness.prisma.storeConnection.create({
      data: {
        workspaceId,
        store: Store.APP_STORE,
        issuerId: 'issuer',
        keyId: 'KEY1234567',
        keyFingerprint: '0123456789abcdef',
        credentialCiphertext: 'v1.sealed',
      },
    });

  const reportOn = async (
    connectionId: string,
    app: string,
    workspaceId = DEFAULT_WORKSPACE_ID,
  ) =>
    harness.prisma.storeReportRequest.create({
      data: {
        workspaceId,
        connectionId,
        appId: app,
        accessType: 'ONGOING',
        remoteId: 'remote',
      },
    });

  const seedDays = async (app: string, workspaceId = DEFAULT_WORKSPACE_ID) => {
    const rows = [];
    for (let daysAgo = 0; daysAgo < 40; daysAgo += 1) {
      for (const [territory, country, gets] of [
        ['United States', 'us', 10],
        ['Germany', 'de', 2],
      ] as const) {
        rows.push({
          workspaceId,
          appId: app,
          date: utcDay(daysAgo),
          territory,
          country,
          sourceType: 'search',
          pageType: 'productPage',
          impressions: 100,
          uniqueImpressions: 100,
          pageViews: 30,
          uniquePageViews: 30,
          gets,
          uniqueGets: gets,
          processingDate: utcDay(daysAgo),
        });
      }
    }
    await harness.prisma.storeFunnelDay.createMany({ data: rows });
  };

  const funnel = async (path: string) =>
    (await owner.get(path).expect(200)).body as StoreFunnelReport;

  beforeAll(async () => {
    harness = await startStoreConnectApp();
    await harness.prisma.workspace.upsert({
      where: { id: OTHER_WORKSPACE },
      update: {},
      create: { id: OTHER_WORKSPACE, name: 'Other' },
    });
    owner = await ownerAgent(harness.app);
  }, 60_000);

  beforeEach(async () => {
    await harness.prisma.storeConnection.deleteMany({});
    await harness.prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    await clearRateLimitCounters(harness.app);
    const app = await harness.prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '1476097583',
        country: 'us',
        name: 'Focus',
      },
    });
    appId = app.id;
    const competitor = await harness.prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '999',
        country: 'us',
        name: 'Rival',
        isCompetitor: true,
      },
    });
    competitorId = competitor.id;
    const foreign = await harness.prisma.app.create({
      data: {
        workspaceId: OTHER_WORKSPACE,
        store: Store.APP_STORE,
        storeAppId: '555',
        country: 'us',
        name: 'Foreign',
      },
    });
    foreignAppId = foreign.id;
    await seedDays(appId);
  });

  afterAll(async () => {
    await harness.prisma.storeConnection.deleteMany({});
    await harness.prisma.workspace.deleteMany({
      where: { id: OTHER_WORKSPACE },
    });
    await obliterateQueues(harness.app);
    await harness.app.close();
    await harness.prisma.$disconnect();
  });

  it('answers the daily series and three measured windows for a reporting app', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);

    const report = await funnel(`/apps/${appId}/funnel`);

    expect(report).toMatchObject({
      appId,
      store: 'APP_STORE',
      country: null,
      connected: true,
      source: 'appStoreConnect',
      days: 90,
      completeThrough: dateKey(utcDay(3)),
    });
    expect(report.points).toHaveLength(90);
    expect(report.points.slice(-3).every((point) => !point.complete)).toBe(
      true,
    );
    expect(report.points.at(-4)?.complete).toBe(true);
    expect(report.points.at(-1)?.total).toMatchObject({
      gets: 12,
      impressions: 200,
    });
    expect(
      report.windows.map((window) => [window.days, window.status]),
    ).toEqual([
      [7, 'measured'],
      [14, 'measured'],
      [28, 'pending'],
    ]);
    expect(report.windows[0].current).toMatchObject({
      gets: 84,
      pageViews: 420,
    });
  });

  it('scopes every number to a market and validates the query', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);

    const german = await funnel(`/apps/${appId}/funnel?country=de&days=7`);

    expect(german.country).toBe('de');
    expect(german.points).toHaveLength(7);
    expect(german.points.at(-1)?.total.gets).toBe(2);
    await owner.get(`/apps/${appId}/funnel?country=DE`).expect(400);
    await owner.get(`/apps/${appId}/funnel?days=3`).expect(400);
    await owner.get(`/apps/${appId}/funnel?days=366`).expect(400);
  });

  it('answers connected false for a competitor and 404 for an unknown or foreign app', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);

    const report = await funnel(`/apps/${competitorId}/funnel`);

    expect(report).toMatchObject({ connected: false, points: [], windows: [] });
    await owner.get('/apps/nope/funnel').expect(404);
    await owner.get(`/apps/${foreignAppId}/funnel`).expect(404);
  });

  it('answers connected false without a connection, even when rows exist from an earlier one', async () => {
    const report = await funnel(`/apps/${appId}/funnel`);

    expect(report).toMatchObject({
      connected: false,
      source: null,
      completeThrough: null,
      points: [],
      windows: [],
    });
  });

  it('answers connected false while the connection is rejected or the request unmatched', async () => {
    const connection = await connect();
    const requestRow = await reportOn(connection.id, appId);
    await harness.prisma.storeReportRequest.update({
      where: { id: requestRow.id },
      data: { state: 'unmatched' },
    });
    expect((await funnel(`/apps/${appId}/funnel`)).connected).toBe(false);

    await harness.prisma.storeReportRequest.update({
      where: { id: requestRow.id },
      data: { state: 'requested' },
    });
    await harness.prisma.storeConnection.update({
      where: { id: connection.id },
      data: { status: 'rejected' },
    });
    expect((await funnel(`/apps/${appId}/funnel`)).connected).toBe(false);
  });

  it('lets a read token read it', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);
    const token = await seedApiToken(harness.prisma, {
      seed: 'funnelreader',
      email: 'funnel-reader@example.com',
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'member',
      scope: 'read',
    });

    const response = await request(harness.app.getHttpServer())
      .get(`/apps/${appId}/funnel`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect((response.body as StoreFunnelReport).connected).toBe(true);
  });

  it('answers each product page with its ratio to the default page, default first', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);
    for (const [pageTitle, pageViews, gets] of [
      ['Summer sale', 400, 8],
      ['Default product page', 1000, 40],
    ] as const) {
      await harness.prisma.storeFunnelPageDay.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(5),
          territory: 'United States',
          country: 'us',
          pageTitle,
          pageViews,
          uniquePageViews: pageViews,
          gets,
          uniqueGets: gets,
          processingDate: utcDay(4),
        },
      });
    }

    const report = await funnel(`/apps/${appId}/funnel`);

    expect(report.pages?.map((page) => [page.title, page.ratio])).toEqual([
      ['Default product page', 1],
      ['Summer sale', 0.5],
    ]);
    expect(
      (await funnel(`/apps/${appId}/funnel?country=de`)).pages,
    ).toBeUndefined();
  });

  it('breaks split product pages down by traffic source and omits bySource on unsplit pages', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);
    await harness.prisma.storeFunnelPageDay.createMany({
      data: [
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(5),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Default product page',
          sourceType: 'search',
          pageViews: 600,
          uniquePageViews: 500,
          gets: 24,
          uniqueGets: 20,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(4),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Default product page',
          sourceType: 'search',
          pageViews: 400,
          uniquePageViews: 350,
          gets: 16,
          uniqueGets: 14,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(5),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Default product page',
          sourceType: 'browse',
          pageViews: 60,
          uniquePageViews: 50,
          gets: 4,
          uniqueGets: 4,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(4),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Default product page',
          sourceType: 'browse',
          pageViews: 40,
          uniquePageViews: 35,
          gets: 6,
          uniqueGets: 5,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(5),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Summer sale',
          sourceType: 'search',
          pageViews: 700,
          uniquePageViews: 600,
          gets: 6,
          uniqueGets: 6,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(4),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Summer sale',
          sourceType: 'search',
          pageViews: 300,
          uniquePageViews: 250,
          gets: 4,
          uniqueGets: 4,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(5),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Summer sale',
          sourceType: 'browse',
          pageViews: 70,
          uniquePageViews: 60,
          gets: 20,
          uniqueGets: 18,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(4),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Summer sale',
          sourceType: 'browse',
          pageViews: 30,
          uniquePageViews: 25,
          gets: 10,
          uniqueGets: 9,
          processingDate: utcDay(4),
        },
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(5),
          territory: 'United States',
          country: 'us',
          pageTitle: 'Winter deal',
          pageViews: 500,
          uniquePageViews: 400,
          gets: 25,
          uniqueGets: 20,
          processingDate: utcDay(4),
        },
      ],
    });

    const report = await funnel(`/apps/${appId}/funnel`);

    expect(
      report.pages?.map((page) => [
        page.title,
        page.bySource?.map((entry) => [
          entry.sourceType,
          entry.counts.pageViews,
          entry.counts.gets,
          entry.counts.conversion,
          entry.defaultConversion,
          entry.ratio,
        ]),
      ]),
    ).toEqual([
      [
        'Default product page',
        [
          ['search', 1000, 40, 0.04, 0.04, 1],
          ['browse', 100, 10, 0.1, 0.1, 1],
        ],
      ],
      [
        'Summer sale',
        [
          ['search', 1000, 10, 0.01, 0.04, 0.25],
          ['browse', 100, 30, 0.3, 0.1, 3],
        ],
      ],
      ['Winter deal', undefined],
    ]);
    const unsplit = report.pages?.find((page) => page.title === 'Winter deal');
    expect(unsplit).toBeDefined();
    expect(unsplit).not.toHaveProperty('bySource');
  });

  it('leaves pages out when the detailed report brought nothing', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);

    const report = await funnel(`/apps/${appId}/funnel`);

    expect(report).not.toHaveProperty('pages');
    expect(report).not.toHaveProperty('pagesRange');
  });

  it('names the days the page figures cover when the detailed report lags behind', async () => {
    const connection = await connect();
    await reportOn(connection.id, appId);
    const rows = [];
    for (let daysAgo = 5; daysAgo <= 30; daysAgo += 1) {
      rows.push({
        workspaceId: DEFAULT_WORKSPACE_ID,
        appId,
        date: utcDay(daysAgo),
        territory: 'United States',
        country: 'us',
        pageTitle: 'Summer sale',
        pageViews: 100,
        uniquePageViews: 100,
        gets: 4,
        uniqueGets: 4,
        processingDate: utcDay(daysAgo),
      });
    }
    await harness.prisma.storeFunnelPageDay.createMany({ data: rows });

    const report = await funnel(`/apps/${appId}/funnel`);

    expect(report.completeThrough).toBe(dateKey(utcDay(3)));
    expect(report.pagesRange).toEqual({
      from: dateKey(utcDay(30)),
      to: dateKey(utcDay(5)),
    });
    expect(report.pagesRange?.to).not.toBe(report.completeThrough);
  });

  it('answers a play app from its country rows for a market and its traffic rows for all markets', async () => {
    const play = await harness.prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.habits',
        country: 'us',
        name: 'Habits',
      },
    });
    const connection = await harness.prisma.storeConnection.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        issuerId: 'reports@focus-123.iam.gserviceaccount.com',
        keyId: 'a1b2c3d4e5f6',
        keyFingerprint: '0123456789abcdef',
        credentialCiphertext: 'v1.sealed',
        reportAccess: 'admin',
        bucket: 'pubsite_prod_rev_1',
      },
    });
    await reportOn(connection.id, play.id);
    const day = utcDay(10);
    const counters = (visitors: number, acquisitions: number) => ({
      impressions: 0,
      uniqueImpressions: 0,
      pageViews: visitors,
      uniquePageViews: visitors,
      gets: acquisitions,
      uniqueGets: acquisitions,
    });
    await harness.prisma.storeFunnelDay.createMany({
      data: [
        {
          territory: 'us',
          country: 'us',
          sourceType: 'all',
          ...counters(800, 40),
        },
        {
          territory: 'de',
          country: 'de',
          sourceType: 'all',
          ...counters(200, 10),
        },
        {
          territory: 'all',
          country: null,
          sourceType: 'search',
          ...counters(600, 30),
        },
        {
          territory: 'all',
          country: null,
          sourceType: 'browse',
          ...counters(400, 20),
        },
      ].map((row) => ({
        ...row,
        workspaceId: DEFAULT_WORKSPACE_ID,
        appId: play.id,
        date: day,
        pageType: 'productPage',
        processingDate: day,
      })),
    });

    const all = await funnel(`/apps/${play.id}/funnel?days=30`);
    const point = (report: StoreFunnelReport) =>
      report.points.find((each) => each.date === dateKey(day));

    expect(all).toMatchObject({ connected: true, source: 'playConsole' });
    expect(point(all)?.total).toEqual({
      impressions: null,
      uniqueImpressions: null,
      pageViews: 1000,
      gets: 50,
      conversion: 0.05,
    });
    expect(point(all)?.search).toMatchObject({ pageViews: 600, gets: 30 });
    const de = await funnel(`/apps/${play.id}/funnel?days=30&country=de`);
    expect(point(de)?.total).toMatchObject({
      impressions: null,
      pageViews: 200,
      gets: 10,
    });
  });

  it('answers the month whose play report named no search terms and leaves it out once terms are named', async () => {
    const play = await harness.prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.example.notes',
        country: 'us',
        name: 'Notes',
      },
    });
    const connection = await harness.prisma.storeConnection.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        issuerId: 'reports@focus-123.iam.gserviceaccount.com',
        keyId: 'a1b2c3d4e5f6',
        keyFingerprint: '0123456789abcdef',
        credentialCiphertext: 'v1.sealed',
        reportAccess: 'admin',
        bucket: 'pubsite_prod_rev_1',
      },
    });
    await reportOn(connection.id, play.id);
    const day = utcDay(10);
    const month = `${dateKey(day).slice(0, 7)}-01`;
    await harness.prisma.storeFunnelDay.createMany({
      data: [
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId: play.id,
          date: day,
          territory: 'all',
          country: null,
          sourceType: 'all',
          pageType: 'productPage',
          impressions: 0,
          uniqueImpressions: 0,
          pageViews: 500,
          uniquePageViews: 500,
          gets: 25,
          uniqueGets: 25,
          processingDate: day,
        },
      ],
    });

    const report = await funnel(`/apps/${play.id}/funnel?days=30`);
    expect(report.noSearchTermsMonth).toBe(month);

    await harness.prisma.storeFunnelSearchTerm.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        appId: play.id,
        month: new Date(`${month}T00:00:00.000Z`),
        term: 'habit tracker',
        normalized: 'habit tracker',
        visitors: 300,
        acquisitions: 15,
        generation: '1',
      },
    });

    const named = await funnel(`/apps/${play.id}/funnel?days=30`);
    expect(named).not.toHaveProperty('noSearchTermsMonth');
  });

  describe('spikes', () => {
    const spikes = async (path: string) =>
      (await owner.get(path).expect(200)).body as FunnelSpikeReport;

    interface SeededDay {
      daysAgo: number;
      territory: string;
      country: string | null;
      sourceType?: string;
      impressions?: number;
      pageViews?: number;
      gets?: number;
    }

    const seedSpikes = (app: string, days: SeededDay[]) =>
      harness.prisma.storeFunnelDay.createMany({
        data: days.map(
          ({
            daysAgo,
            sourceType = 'browse',
            impressions = 0,
            pageViews = 0,
            gets = 0,
            ...scope
          }) => ({
            ...scope,
            workspaceId: DEFAULT_WORKSPACE_ID,
            appId: app,
            date: utcDay(daysAgo),
            sourceType,
            pageType: 'productPage',
            impressions,
            uniqueImpressions: impressions,
            pageViews,
            uniquePageViews: pageViews,
            gets,
            uniqueGets: gets,
            processingDate: utcDay(daysAgo),
          }),
        ),
      });

    const germany = { territory: 'Germany', country: 'de' };

    const reportingPlayApp = async () => {
      const play = await harness.prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.GOOGLE_PLAY,
          storeAppId: 'com.example.spikes',
          country: 'us',
          name: 'Spikes',
        },
      });
      const connection = await harness.prisma.storeConnection.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: Store.GOOGLE_PLAY,
          issuerId: 'reports@focus-123.iam.gserviceaccount.com',
          keyId: 'a1b2c3d4e5f6',
          keyFingerprint: '0123456789abcdef',
          credentialCiphertext: 'v1.sealed',
          bucket: 'pubsite_prod_rev_1',
        },
      });
      await reportOn(connection.id, play.id);
      return play.id;
    };

    const playDays = (visitorsOn: (daysAgo: number) => number): SeededDay[] =>
      Array.from({ length: 45 }, (_, daysAgo) => [
        {
          daysAgo,
          territory: 'all',
          country: null,
          pageViews: visitorsOn(daysAgo),
        },
        {
          daysAgo,
          territory: 'de',
          country: 'de',
          sourceType: 'all',
          pageViews: 1000,
        },
      ]).flat();

    it('answers a browse spike of every market as one run', async () => {
      await reportOn((await connect()).id, appId);
      await seedSpikes(appId, [
        { daysAgo: 5, ...germany, impressions: 1658 },
        { daysAgo: 4, ...germany, impressions: 18612 },
      ]);

      expect(await spikes(`/apps/${appId}/funnel/spikes`)).toEqual({
        appId,
        store: 'APP_STORE',
        country: null,
        connected: true,
        judgedThrough: dateKey(utcDay(3)),
        spikes: [
          {
            signal: 'browse',
            from: dateKey(utcDay(5)),
            to: dateKey(utcDay(4)),
            peak: { date: dateKey(utcDay(4)), value: 18612 },
            usual: 0,
          },
        ],
      });
    });

    it('answers the spikes of one market', async () => {
      await reportOn((await connect()).id, appId);
      await seedSpikes(appId, [{ daysAgo: 4, ...germany, impressions: 1658 }]);
      const path = `/apps/${appId}/funnel/spikes`;

      const inGermany = await spikes(`${path}?country=de`);

      expect(inGermany.country).toBe('de');
      expect(inGermany.spikes).toMatchObject([
        { signal: 'browse', peak: { value: 1658 } },
      ]);
      expect((await spikes(`${path}?country=us`)).spikes).toEqual([]);
      await owner.get(`${path}?country=DE`).expect(400);
      await owner.get(`${path}?days=366`).expect(400);
    });

    it.each([
      [2, 0],
      [3, 1],
    ])(
      'judges only final days of the App Store, %i days ago',
      async (daysAgo, found) => {
        await reportOn((await connect()).id, appId);
        await seedSpikes(appId, [{ daysAgo, ...germany, impressions: 1658 }]);

        const report = await spikes(`/apps/${appId}/funnel/spikes`);

        expect(report.spikes).toHaveLength(found);
      },
    );

    it.each([
      [6, 0],
      [7, 1],
    ])(
      'judges only final days of Google Play, %i days ago',
      async (spikeAgo, found) => {
        const play = await reportingPlayApp();
        await seedSpikes(
          play,
          playDays((daysAgo) => (daysAgo === spikeAgo ? 400 : 10)),
        );

        const report = await spikes(`/apps/${play}/funnel/spikes`);

        expect(report.judgedThrough).toBe(dateKey(utcDay(7)));
        expect(report.spikes).toHaveLength(found);
      },
    );

    it('judges Google Play on its own total', async () => {
      const play = await reportingPlayApp();
      await seedSpikes(
        play,
        playDays((daysAgo) => (daysAgo === 8 ? 400 : 10)),
      );

      expect(
        (await spikes(`/apps/${play}/funnel/spikes`)).spikes,
      ).toMatchObject([{ signal: 'browse', peak: { value: 400 }, usual: 10 }]);
      expect(
        (await spikes(`/apps/${play}/funnel/spikes?country=de`)).spikes,
      ).toEqual([]);
    });

    it('does not read a missing Google Play country file as days without installs', async () => {
      const play = await reportingPlayApp();
      await seedSpikes(
        play,
        playDays(() => 10).map((day) =>
          day.country === 'de' ? { ...day, gets: 30 } : day,
        ),
      );
      await harness.prisma.storeFunnelDay.deleteMany({
        where: {
          appId: play,
          country: 'de',
          date: { gte: utcDay(29), lte: utcDay(10) },
        },
      });

      expect(
        (await spikes(`/apps/${play}/funnel/spikes?country=de`)).spikes,
      ).toEqual([]);
    });

    it('answers connected false without a connection and for a competitor', async () => {
      const path = `/apps/${appId}/funnel/spikes`;
      const disconnected = {
        connected: false,
        judgedThrough: null,
        spikes: [],
      };

      expect(await spikes(path)).toMatchObject(disconnected);
      await reportOn((await connect()).id, appId);
      expect(await spikes(`/apps/${competitorId}/funnel/spikes`)).toMatchObject(
        disconnected,
      );
    });

    it('answers 404 for an app of another workspace', async () => {
      await owner.get(`/apps/${foreignAppId}/funnel/spikes`).expect(404);
    });

    it('carries browse on a funnel point only where the store reports it', async () => {
      await reportOn((await connect()).id, appId);
      const play = await reportingPlayApp();
      await seedSpikes(appId, [{ daysAgo: 4, ...germany, impressions: 1658 }]);
      await seedSpikes(
        play,
        playDays(() => 10),
      );
      const pointOf = async (path: string) =>
        (await funnel(path)).points.at(-5);

      expect(
        (await pointOf(`/apps/${appId}/funnel?country=de`))?.browse,
      ).toMatchObject({ impressions: 1658 });
      expect((await pointOf(`/apps/${play}/funnel`))?.browse).toMatchObject({
        pageViews: 10,
      });
      expect(
        await pointOf(`/apps/${play}/funnel?country=de`),
      ).not.toHaveProperty('browse');
    });
  });
});
