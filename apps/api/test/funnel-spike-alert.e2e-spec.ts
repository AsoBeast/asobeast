import './helpers/enable-store-connect';
import { ConfigService } from '@nestjs/config';
import { Store } from '@prisma/client';
import type { FunnelSpikePayload } from '@asobeast/shared';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { FunnelSpikeAlerts } from '../src/store-connect/funnel-spike-alerts.service';
import { StoreFunnelService } from '../src/store-connect/store-funnel.service';
import {
  startStoreConnectApp,
  type StoreConnectHarness,
} from './helpers/store-connect-harness';
import { asWorkspace } from './helpers/tenancy';
import { obliterateQueues } from './obliterate-queues';

const HISTORY_DAYS = 60;
const DAY_MS = 86_400_000;

const utcDay = (daysAgo: number): Date => {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      daysAgo * DAY_MS,
  );
};

const dateKey = (daysAgo: number) => utcDay(daysAgo).toISOString().slice(0, 10);

interface Market {
  territory: string;
  country: string | null;
}

interface Counts {
  browse?: number;
  views?: number;
  gets?: number;
}

const US: Market = { territory: 'United States', country: 'us' };
const GERMANY: Market = { territory: 'Germany', country: 'de' };
const POLAND: Market = { territory: 'Poland', country: 'pl' };
const PLAY_TOTAL: Market = { territory: 'all', country: null };

type Jumps = Record<number, Counts>;

describe('funnel spike alerts (e2e)', () => {
  jest.setTimeout(45_000);

  let harness: StoreConnectHarness;

  beforeAll(async () => {
    harness = await startStoreConnectApp();
    await harness.prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  }, 60_000);

  beforeEach(async () => {
    await harness.prisma.storeConnection.deleteMany({});
    await harness.prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "AlertEvent" RESTART IDENTITY CASCADE',
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await harness.prisma.storeConnection.deleteMany({});
    await obliterateQueues(harness.app);
    await harness.app.close();
    await harness.prisma.$disconnect();
  });

  const connect = (store: Store) =>
    harness.prisma.storeConnection.upsert({
      where: {
        workspaceId_store: { workspaceId: DEFAULT_WORKSPACE_ID, store },
      },
      update: {},
      create: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        issuerId: 'issuer',
        keyId: 'KEY1234567',
        keyFingerprint: '0123456789abcdef',
        credentialCiphertext: 'v1.sealed',
      },
    });

  const reportingApp = async (
    judgedDaysAgo: number | null,
    store: Store = Store.APP_STORE,
    storeAppId = '1476097583',
  ): Promise<string> => {
    const connection = await connect(store);
    const app = await harness.prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        storeAppId,
        country: 'us',
        name: 'Focus',
      },
    });
    await harness.prisma.storeReportRequest.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        connectionId: connection.id,
        appId: app.id,
        accessType: 'ONGOING',
        remoteId: `remote-${storeAppId}`,
        spikesJudgedThrough:
          judgedDaysAgo === null ? null : utcDay(judgedDaysAgo),
      },
    });
    return app.id;
  };

  const seedDays = (
    appId: string,
    market: Market,
    jumps: Jumps = {},
    { from = 0, days = HISTORY_DAYS, usual = { browse: 10, gets: 1 } } = {},
  ) =>
    harness.prisma.storeFunnelDay.createMany({
      data: Array.from({ length: days - from }, (_, index) => {
        const daysAgo = from + index;
        const {
          browse = 0,
          views = 0,
          gets = 0,
        }: Counts = { ...usual, ...jumps[daysAgo] };
        return {
          ...market,
          workspaceId: DEFAULT_WORKSPACE_ID,
          appId,
          date: utcDay(daysAgo),
          sourceType: 'browse',
          pageType: 'productPage',
          impressions: browse,
          uniqueImpressions: browse,
          pageViews: views,
          uniquePageViews: views,
          gets,
          uniqueGets: gets,
          processingDate: utcDay(daysAgo),
        };
      }),
    });

  const judge = (store: Store = Store.APP_STORE) =>
    asWorkspace(harness.app, () =>
      harness.app.get(FunnelSpikeAlerts).run(store),
    );

  const alerts = () =>
    harness.prisma.alertEvent.findMany({ orderBy: { dedupeKey: 'asc' } });

  const payloads = async () =>
    (await alerts()).map(
      ({ payload }) => payload as unknown as FunnelSpikePayload,
    );

  const judgedThrough = async (appId: string) => {
    const request = await harness.prisma.storeReportRequest.findFirstOrThrow({
      where: { appId },
    });
    return request.spikesJudgedThrough?.toISOString().slice(0, 10) ?? null;
  };

  it('raises nothing the first time an app is judged', async () => {
    const appId = await reportingApp(null);
    await seedDays(
      appId,
      US,
      { 4: { browse: 5000 }, 300: { browse: 5000 } },
      {
        days: 730,
      },
    );

    await judge();

    expect(await alerts()).toEqual([]);
    expect(await judgedThrough(appId)).toBe(dateKey(3));
  });

  it('raises nothing for the history of an app that had reported no day yet', async () => {
    const appId = await reportingApp(10);

    await judge();
    expect(await judgedThrough(appId)).toBe(dateKey(3));

    await seedDays(appId, US, { 5: { browse: 5000 } });
    await judge();

    expect(await alerts()).toEqual([]);
  });

  it('raises a browse spike once', async () => {
    const appId = await reportingApp(5);
    await seedDays(appId, US, { 4: { browse: 1000 } });
    await seedDays(appId, GERMANY, { 4: { browse: 3000 } });
    await seedDays(appId, { territory: 'Unknown', country: null });

    await judge();

    const [row, ...rest] = await alerts();
    expect(rest).toEqual([]);
    expect(row.dedupeKey).toBe(`funnel.browse_spike:${appId}:${dateKey(4)}`);
    expect(row.payload).toEqual({
      event: 'funnel.browse_spike',
      occurredAt: expect.any(String) as string,
      app: {
        id: appId,
        name: 'Focus',
        store: 'APP_STORE',
        country: 'us',
        iconUrl: null,
      },
      date: dateKey(4),
      total: { value: 4010, usual: 30 },
      markets: [
        { country: 'de', value: 3000, usual: 10 },
        { country: 'us', value: 1000, usual: 10 },
      ],
      evidence: null,
    });
    expect(await judgedThrough(appId)).toBe(dateKey(3));

    await judge();
    expect(await alerts()).toHaveLength(1);

    await harness.prisma.alertEvent.deleteMany();
    await judge();
    expect(await alerts()).toEqual([]);
  });

  it('is one alert while a featuring spreads', async () => {
    const appId = await reportingApp(6);
    await seedDays(appId, US, { 5: { browse: 5000 } });
    await seedDays(appId, GERMANY, { 4: { browse: 900 } });

    await judge();

    expect((await alerts()).map(({ dedupeKey }) => dedupeKey)).toEqual([
      `funnel.browse_spike:${appId}:${dateKey(5)}`,
    ]);
  });

  it('raises one alert per signal of a day and names at most five countries', async () => {
    const appId = await reportingApp(5);
    await seedDays(appId, US, { 4: { gets: 200 } }, { days: 120 });
    const opened = ['pl', 'fr', 'it', 'es', 'se', 'no'];
    for (const [index, country] of opened.entries()) {
      await seedDays(
        appId,
        { territory: country, country },
        { 4: { browse: 40 + index } },
        { from: 4, days: 5 },
      );
    }

    await judge();

    const found = await payloads();
    expect(found.map(({ event }) => event)).toEqual([
      'funnel.browse_spike',
      'funnel.install_spike',
      'funnel.new_market',
    ]);
    const [browse, install, newMarket] = found;
    expect(browse).toMatchObject({ total: { value: 265 }, markets: [] });
    expect(install.markets).toEqual([{ country: 'us', value: 200, usual: 1 }]);
    expect(newMarket.total).toBeNull();
    expect(newMarket.markets.map(({ country }) => country)).toEqual([
      'no',
      'se',
      'es',
      'it',
      'fr',
    ]);
  });

  it('raises only a new country on its first day and still raises a home spike after it', async () => {
    const appId = await reportingApp(15);
    const usual = { browse: 60, gets: 40 };
    await seedDays(appId, US, { 6: { browse: 400 } }, { days: 150, usual });
    await seedDays(
      appId,
      { territory: 'Brazil', country: 'br' },
      {},
      { from: 3, days: 9, usual: { browse: 50, gets: 20 } },
    );

    await judge();

    expect(
      (await payloads()).map(({ event, date, total, markets }) => ({
        event,
        date,
        total,
        markets,
      })),
    ).toEqual([
      {
        event: 'funnel.browse_spike',
        date: dateKey(6),
        total: { value: 450, usual: 60 },
        markets: [{ country: 'us', value: 400, usual: 60 }],
      },
      {
        event: 'funnel.new_market',
        date: dateKey(8),
        total: null,
        markets: [{ country: 'br', value: 50, usual: 0 }],
      },
    ]);
  });

  it('does not judge a day older than two weeks', async () => {
    const appId = await reportingApp(30);
    await seedDays(appId, US, { 15: { browse: 5000 }, 25: { browse: 5000 } });

    await judge();

    expect(await alerts()).toEqual([]);
    expect(await judgedThrough(appId)).toBe(dateKey(3));
  });

  it('judges a day that is two weeks old', async () => {
    const appId = await reportingApp(30);
    await seedDays(appId, US, { 14: { browse: 5000 } });

    await judge();

    expect((await payloads()).map(({ date }) => date)).toEqual([dateKey(14)]);
  });

  it('waits for the days a console has not reported', async () => {
    const appId = await reportingApp(8);
    await seedDays(appId, US, {}, { from: 8 });
    await judge();
    expect(await judgedThrough(appId)).toBe(dateKey(8));

    await seedDays(appId, US, { 6: { browse: 5000 } }, { days: 8 });
    await judge();

    expect((await payloads()).map(({ date }) => date)).toEqual([dateKey(6)]);
  });

  it('does not judge a Google Play day that may still change', async () => {
    const appId = await reportingApp(9, Store.GOOGLE_PLAY, 'com.example.focus');
    await seedDays(
      appId,
      PLAY_TOTAL,
      { 5: { views: 5000 } },
      { usual: { browse: 0, gets: 1 } },
    );
    await seedDays(appId, GERMANY);

    await judge(Store.GOOGLE_PLAY);

    expect(await alerts()).toEqual([]);
    expect(await judgedThrough(appId)).toBe(dateKey(7));
  });

  it.each([
    ['country', GERMANY, PLAY_TOTAL],
    ['traffic', PLAY_TOTAL, GERMANY],
  ])(
    'judges a Google Play day once its late %s file arrives',
    async (_, late, imported) => {
      const appId = await reportingApp(
        9,
        Store.GOOGLE_PLAY,
        'com.example.focus',
      );
      await seedDays(appId, imported);
      await seedDays(appId, late, {}, { from: 9 });

      await judge(Store.GOOGLE_PLAY);
      expect(await judgedThrough(appId)).toBe(dateKey(9));

      await seedDays(appId, late, { 8: { gets: 300 } }, { days: 9 });
      await judge(Store.GOOGLE_PLAY);

      expect(await payloads()).toMatchObject([
        { event: 'funnel.install_spike', date: dateKey(8) },
      ]);
      expect(await judgedThrough(appId)).toBe(dateKey(7));
    },
  );

  it('judges a Google Play day without its missing file before it gets too old', async () => {
    const appId = await reportingApp(
      14,
      Store.GOOGLE_PLAY,
      'com.example.focus',
    );
    await seedDays(appId, PLAY_TOTAL, {
      12: { gets: 300 },
      4: { gets: 300 },
    });

    await judge(Store.GOOGLE_PLAY);

    expect((await payloads()).map(({ date }) => date)).toEqual([dateKey(12)]);
    expect(await judgedThrough(appId)).toBe(dateKey(12));
  });

  it('reads the Google Play total from its own report and countries from theirs', async () => {
    const appId = await reportingApp(9, Store.GOOGLE_PLAY, 'com.example.focus');
    const quiet = { days: 120, usual: { browse: 0, gets: 1 } };
    await seedDays(appId, PLAY_TOTAL, { 8: { views: 900, gets: 400 } }, quiet);
    await seedDays(appId, GERMANY, { 8: { gets: 300 } }, quiet);
    await seedDays(
      appId,
      POLAND,
      { 8: { views: 60 } },
      { from: 8, days: 9, usual: { browse: 0, gets: 0 } },
    );

    await judge(Store.GOOGLE_PLAY);

    expect(await payloads()).toMatchObject([
      {
        event: 'funnel.browse_spike',
        total: { value: 900, usual: 0 },
        markets: [],
      },
      {
        event: 'funnel.install_spike',
        total: { value: 400, usual: 1 },
        markets: [{ country: 'de', value: 300, usual: 1 }],
      },
      {
        event: 'funnel.new_market',
        total: null,
        markets: [{ country: 'pl', value: 60, usual: 0 }],
      },
    ]);
  });

  describe('evidence', () => {
    const spiking = async () => {
      const appId = await reportingApp(5);
      await seedDays(appId, US, { 4: { browse: 5000 } });
      return appId;
    };

    const lists = (appId: string, daysAgo: number, added: string[]) =>
      harness.prisma.changeEvent.create({
        data: {
          appId,
          field: 'featuring',
          detail: {
            kind: 'featuring',
            added: added.map((title) => ({
              storyId: title,
              heading: null,
              title,
            })),
            removed: [{ storyId: 'old', heading: null, title: 'Old' }],
          },
          capturedAt: utcDay(daysAgo),
        },
      });

    const nominate = (appId: string, start: number, end: number | null) =>
      harness.prisma.featuringSync.create({
        data: {
          appId,
          workspaceId: DEFAULT_WORKSPACE_ID,
          submittedNominations: 1,
          publishStartDate: utcDay(start),
          publishEndDate: end === null ? null : utcDay(end),
        },
      });

    const evidence = async () => {
      await judge();
      const [payload] = await payloads();
      return payload.evidence;
    };

    it('names the story the store lists', async () => {
      const appId = await spiking();
      await lists(appId, 5, []);
      await lists(appId, 3, ['Focus apps']);
      await nominate(appId, 10, 0);

      expect(await evidence()).toEqual({ kind: 'story', title: 'Focus apps' });
    });

    it('names a submitted nomination', async () => {
      const appId = await spiking();
      await lists(appId, 6, ['Too early']);
      await lists(appId, 0, ['Too late']);
      await nominate(appId, 4, null);

      expect(await evidence()).toEqual({ kind: 'nomination' });
    });

    it.each([
      ['starts after the day', 3, null],
      ['ended before the day', 20, 5],
    ])('leaves out a nomination whose window %s', async (_, start, end) => {
      const appId = await spiking();
      await nominate(appId, start, end);

      expect(await evidence()).toBeNull();
    });
  });

  it('leaves out an app that does not report', async () => {
    const appId = await reportingApp(5);
    await seedDays(appId, US, { 4: { browse: 5000 } });
    await harness.prisma.storeConnection.updateMany({
      data: { status: 'rejected' },
    });

    await judge();

    expect(await alerts()).toEqual([]);
    expect(await judgedThrough(appId)).toBe(dateKey(5));
  });

  it('keeps going when one app fails', async () => {
    const broken = await reportingApp(5);
    const working = await reportingApp(5, Store.APP_STORE, '839333328');
    for (const appId of [broken, working]) {
      await seedDays(appId, US, { 4: { browse: 5000 } });
    }
    const funnel = harness.app.get(StoreFunnelService);
    const range = funnel.range.bind(funnel);
    jest
      .spyOn(funnel, 'range')
      .mockImplementation((appId) =>
        appId === broken ? Promise.reject(new Error('timeout')) : range(appId),
      );

    await judge();

    expect((await alerts()).map(({ appId }) => appId)).toEqual([working]);
    expect(await judgedThrough(broken)).toBe(dateKey(5));
  });

  it('leaves one relay row for instant delivery', async () => {
    const config = harness.app.get(ConfigService);
    const read: (key: string) => unknown = config.get.bind(config);
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string): unknown =>
        key === 'ALERT_DELIVERY' ? 'instant' : read(key),
      );
    const appId = await reportingApp(5);
    await seedDays(appId, US, { 4: { browse: 5000 } });

    await judge();

    const [event] = await alerts();
    expect(
      await harness.prisma.alertRelay.findMany({
        select: { alertEventId: true },
      }),
    ).toEqual([{ alertEventId: event.id }]);
  });
});
