import { execSync } from 'child_process';
import { join } from 'path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { Job, Queue } from 'bullmq';
import {
  ApiErrorEnvelope,
  AppDetail,
  AppGroupSummary,
  DISCOVERY_CHECKS_PER_RUN,
  MarketAvailability,
  MarketAvailabilityResult,
  SnapshotDiffResult,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AlertsDispatcher } from '../src/alerts/alerts.dispatcher';
import { AppModule } from '../src/app.module';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, pauseQueues } from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { KeywordDiscoveryPlanner } from '../src/keyword-discovery/discovery-planner.service';
import { AppsService } from '../src/apps/apps.service';
import { FirstRunScheduler } from '../src/apps/first-run.scheduler';
import { DEFERRED_JOB_OPTIONS } from '../src/jobs/job-options';
import { FirstPositionChecks } from '../src/keywords/first-position-checks';
import { KeywordsService } from '../src/keywords/keywords.service';
import { RedisUnavailableError } from '../src/redis/redis.errors';
import { ListingCaptureService } from '../src/apps/listing-capture.service';
import { SubtitleBackfill } from '../src/apps/subtitle-backfill.service';
import {
  firstRunCheckJobId,
  JOBS,
  QUEUES,
  ResolveSubtitlePayload,
  resolveSubtitleJobId,
  utcDateKey,
} from '../src/jobs/jobs.types';
import { asWorkspace } from './helpers/tenancy';
import {
  StoreAppNotFoundError,
  StoreRequestError,
} from '../src/store-providers/errors';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { NormalizedApp, StoreProvider } from '../src/store-providers/types';

const APP_STORE_FIXTURE: NormalizedApp = {
  store: Store.APP_STORE,
  storeAppId: '1234567890',
  title: 'Fixture App',
  subtitle: 'Fixture subtitle',
  summary: 'Fixture summary',
  description: 'Fixture description',
  iconUrl: 'https://example.com/icon.png',
  ratingAvg: 4.5,
  ratingCount: 1234,
  price: 0,
  version: '1.0.0',
  releasedAt: new Date('2020-01-01T00:00:00Z'),
  storeUpdatedAt: new Date('2021-01-01T00:00:00Z'),
  raw: { source: 'fixture' },
  searchable: true,
};

const GOOGLE_PLAY_FIXTURE: NormalizedApp = {
  store: Store.GOOGLE_PLAY,
  storeAppId: 'com.example.app',
  title: 'Play Fixture',
  subtitle: undefined,
  summary: 'Play fixture short description',
  description: 'Play fixture description',
  iconUrl: 'https://example.com/play-icon.png',
  ratingAvg: 4.2,
  ratingCount: 4321,
  installs: 1000000n,
  price: 0,
  version: '2.0.0',
  releasedAt: new Date('2021-06-01T00:00:00Z'),
  storeUpdatedAt: new Date('2022-01-01T00:00:00Z'),
  raw: { source: 'fixture', genreId: 'TOOLS', recentChanges: 'Bug fixes' },
  searchable: true,
};

const OTHER_WORKSPACE_ID = 'ws_apps_other';
const APP_STORE_URL = 'https://apps.apple.com/us/app/fixture/id1234567890';
const GOOGLE_PLAY_URL =
  'https://play.google.com/store/apps/details?id=com.example.app';

class FakeStoreProviderRegistry {
  failWith: Error | null = null;
  title: string | null = null;
  summary: string | null = null;
  getAppCalls: Array<{ storeAppId: string; country: string }> = [];
  availabilityCalls: Array<{ storeAppId: string; countries: string[] }> = [];
  availabilityStatus: MarketAvailability = 'available';
  searchable = true;
  subtitleUnavailable = false;
  listing: { price: number; currency: string | null } | null = null;

  get(store: Store): StoreProvider {
    if (store === Store.GOOGLE_PLAY) {
      return this.buildProvider(store, (storeAppId, country) => {
        this.getAppCalls.push({ storeAppId, country });
        return this.failWith
          ? Promise.reject(this.failWith)
          : Promise.resolve({
              ...GOOGLE_PLAY_FIXTURE,
              storeAppId,
              ...(this.title ? { title: this.title } : {}),
              ...(this.summary ? { summary: this.summary } : {}),
            });
      });
    }
    return this.buildProvider(Store.APP_STORE, (storeAppId, country) => {
      this.getAppCalls.push({ storeAppId, country });
      return this.failWith
        ? Promise.reject(this.failWith)
        : Promise.resolve({
            ...APP_STORE_FIXTURE,
            storeAppId,
            searchable: this.searchable,
            ...(this.listing
              ? {
                  price: this.listing.price,
                  raw: {
                    source: 'fixture',
                    ...(this.listing.currency
                      ? { currency: this.listing.currency }
                      : {}),
                  },
                }
              : {}),
            ...(this.title ? { title: this.title } : {}),
            ...(this.subtitleUnavailable
              ? { subtitle: undefined, subtitleUnavailable: true }
              : {}),
          });
    });
  }

  private buildProvider(
    store: Store,
    getApp: (storeAppId: string, country: string) => Promise<NormalizedApp>,
  ): StoreProvider {
    return {
      store,
      getApp,
      search: () => Promise.resolve([]),
      suggest: () => Promise.resolve([]),
      similar: () => Promise.resolve([]),
      availability: (storeAppId: string, countries: string[]) => {
        this.availabilityCalls.push({ storeAppId, countries });
        return Promise.resolve(
          countries.map((country) => ({
            country,
            status: this.availabilityStatus,
          })),
        );
      },
    };
  }
}

describe('AppsController (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  const registry = new FakeStoreProviderRegistry();

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(registry)
      .compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    registry.failWith = null;
    registry.title = null;
    registry.summary = null;
    registry.getAppCalls = [];
    registry.availabilityCalls = [];
    registry.availabilityStatus = 'available';
    registry.searchable = true;
    registry.subtitleUnavailable = false;
    registry.listing = null;
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "AppGroup" RESTART IDENTITY CASCADE',
    );
    await prisma.workspace.deleteMany({ where: { id: OTHER_WORKSPACE_ID } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('imports an app and creates an initial snapshot', async () => {
    const response = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    const body = response.body as AppDetail;

    expect(body.store).toBe('APP_STORE');
    expect(body.storeAppId).toBe('1234567890');
    expect(body.country).toBe('us');
    expect(body.latestSnapshot?.title).toBe('Fixture App');

    expect(await prisma.app.count()).toBe(1);
    expect(await prisma.appSnapshot.count()).toBe(1);
    await expect(
      prisma.appSetup.findUnique({
        where: { appId: body.id },
        select: { status: true, selectedMarkets: true },
      }),
    ).resolves.toEqual({ status: 'in_progress', selectedMarkets: ['us'] });
  });

  it('auto tracks the words of a japanese google play listing', async () => {
    registry.title = 'メルカリ - フリマアプリ';
    registry.summary =
      'かんたんスマホ決済のメルペイでお得にショッピングも ふりま あぷり';

    const response = await api
      .post('/apps')
      .send({ url: `${GOOGLE_PLAY_URL}&gl=jp` })
      .expect(201);

    const tracked = await prisma.trackedKeyword.findMany({
      where: { appId: (response.body as AppDetail).id },
      select: { source: true, keyword: { select: { text: true } } },
    });
    expect(
      tracked.map(({ source, keyword }) => `${source} ${keyword.text}`).sort(),
    ).toEqual(
      [
        'TITLE メルカリ',
        'TITLE フリマアプリ',
        'DESCRIPTION スマホ決済',
        'DESCRIPTION スマホ',
        'DESCRIPTION 決済',
        'DESCRIPTION メルペイ',
        'DESCRIPTION ショッピング',
        'DESCRIPTION ふりま',
        'DESCRIPTION あぷり',
      ].sort(),
    );
  });

  it('auto tracks the words of a spanish google play listing without its function words', async () => {
    registry.title = 'Preguntados: Juegos de Trivia';
    registry.summary =
      'Juegos para aumentar tu iq: quiz de preguntas gratis para amigos y familia';

    const response = await api
      .post('/apps')
      .send({ url: `${GOOGLE_PLAY_URL}&gl=ar` })
      .expect(201);

    const tracked = await prisma.trackedKeyword.findMany({
      where: { appId: (response.body as AppDetail).id },
      select: { source: true, keyword: { select: { text: true } } },
    });
    const texts = tracked.map(({ keyword }) => keyword.text);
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
    expect(tracked.map(({ source }) => source)).toEqual(
      expect.arrayContaining(['TITLE', 'DESCRIPTION']),
    );
  });

  it('auto tracks the words of a thai google play listing', async () => {
    registry.title = 'Grab: แท็กซี่ และ แอปสั่งอาหาร';
    registry.summary =
      'เดินทางด้วยความอุ่นใจ จองการเดินทางไปสนามบินล่วงหน้ากับ Grab วันนี้';

    const response = await api
      .post('/apps')
      .send({ url: `${GOOGLE_PLAY_URL}&gl=th` })
      .expect(201);

    const tracked = await prisma.trackedKeyword.findMany({
      where: { appId: (response.body as AppDetail).id },
      select: { source: true, keyword: { select: { text: true } } },
    });
    expect(
      tracked.map(({ source, keyword }) => `${source} ${keyword.text}`).sort(),
    ).toEqual(
      [
        'TITLE grab',
        'TITLE แท็กซี่',
        'TITLE สั่งอาหาร',
        'DESCRIPTION จองการเดินทาง',
        'DESCRIPTION สนามบินล่วงหน้า',
        'DESCRIPTION เดินทาง',
        'DESCRIPTION ความอุ่นใจ',
        'DESCRIPTION จอง',
        'DESCRIPTION การเดินทาง',
        'DESCRIPTION สนามบิน',
        'DESCRIPTION ล่วงหน้า',
      ].sort(),
    );
  });

  it('auto tracks whole words of a listing with a contraction and a number', async () => {
    registry.title = 'MAke Drama : MAD';
    registry.summary = "RPG you've been waiting for! 10,000+ magazines";

    const response = await api
      .post('/apps')
      .send({ url: `${GOOGLE_PLAY_URL}&gl=us` })
      .expect(201);

    const tracked = await prisma.trackedKeyword.findMany({
      where: { appId: (response.body as AppDetail).id },
      select: { source: true, keyword: { select: { text: true } } },
    });
    expect(
      tracked.map(({ source, keyword }) => `${source} ${keyword.text}`).sort(),
    ).toEqual(
      [
        'TITLE make drama',
        'TITLE make',
        'TITLE drama',
        'TITLE mad',
        'DESCRIPTION rpg',
        'DESCRIPTION waiting',
        'DESCRIPTION magazines',
      ].sort(),
    );
  });

  it('auto tracks a katakana title without its pieces', async () => {
    registry.title = 'ウマ娘 プリティーダービー';
    registry.summary = 'ダービー';

    const response = await api
      .post('/apps')
      .send({ url: `${GOOGLE_PLAY_URL}&gl=jp` })
      .expect(201);

    const tracked = await prisma.trackedKeyword.findMany({
      where: { appId: (response.body as AppDetail).id },
      select: { source: true, keyword: { select: { text: true } } },
    });
    expect(
      tracked.map(({ source, keyword }) => `${source} ${keyword.text}`).sort(),
    ).toEqual(
      [
        'TITLE ウマ娘',
        'TITLE プリティーダービー',
        'TITLE ウマ',
        'TITLE プリティー',
        'TITLE ダービー',
      ].sort(),
    );
  });

  it('lets two workspaces track the same store app independently', async () => {
    await api.post('/apps').send({ url: APP_STORE_URL }).expect(201);
    await prisma.workspace.upsert({
      where: { id: OTHER_WORKSPACE_ID },
      update: {},
      create: { id: OTHER_WORKSPACE_ID, name: 'Other' },
    });

    const other = await asWorkspace(
      app,
      () => app.get(AppsService).importFromUrl(APP_STORE_URL),
      OTHER_WORKSPACE_ID,
    );

    const rows = await prisma.app.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, workspaceId: true, storeAppId: true },
    });
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.storeAppId)).toEqual([
      '1234567890',
      '1234567890',
    ]);
    expect(rows[0].workspaceId).toBe(DEFAULT_WORKSPACE_ID);
    expect(rows[1].workspaceId).toBe(OTHER_WORKSPACE_ID);

    const listed = await api.get('/apps').expect(200);
    expect((listed.body as AppDetail[]).map((row) => row.id)).toEqual([
      rows[0].id,
    ]);
    await api.get(`/apps/${other.id}`).expect(404);
  });

  it('honors the country in the store url', async () => {
    const response = await api
      .post('/apps')
      .send({ url: 'https://apps.apple.com/de/app/fixture/id1234567890' })
      .expect(201);

    expect((response.body as AppDetail).country).toBe('de');
    expect(registry.getAppCalls).toContainEqual({
      storeAppId: '1234567890',
      country: 'de',
    });
  });

  it('lets an explicit country override the url', async () => {
    const response = await api
      .post('/apps')
      .send({
        url: 'https://apps.apple.com/de/app/fixture/id1234567890',
        country: 'fr',
      })
      .expect(201);

    expect((response.body as AppDetail).country).toBe('fr');
  });

  it('returns a 400 envelope for an invalid country code', async () => {
    const response = await api
      .post('/apps')
      .send({ url: APP_STORE_URL, country: 'deu' })
      .expect(400);

    expectEnvelope(response.body as ApiErrorEnvelope, 400, '/apps');
  });

  it('returns the app it already has instead of capturing it again', async () => {
    const first = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    registry.getAppCalls = [];

    const second = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);

    expect((second.body as AppDetail).id).toBe((first.body as AppDetail).id);
    expect(registry.getAppCalls).toEqual([]);
    expect(await prisma.app.count()).toBe(1);
    expect(await prisma.appSnapshot.count()).toBe(1);
  });

  it('resolves an app store id with leading zeros to the app it already tracks', async () => {
    const first = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    registry.getAppCalls = [];

    const second = await api
      .post('/apps')
      .send({ url: 'https://apps.apple.com/us/app/fixture/id001234567890' })
      .expect(201);

    expect((second.body as AppDetail).id).toBe((first.body as AppDetail).id);
    expect(registry.getAppCalls).toEqual([]);
    expect(await prisma.app.count()).toBe(1);
  });

  it('refuses an app store id it cannot represent without asking the store', async () => {
    const response = await api
      .post('/apps')
      .send({ url: '99999999999999999999' })
      .expect(400);

    expectEnvelope(response.body as ApiErrorEnvelope, 400, '/apps');
    expect(registry.getAppCalls).toEqual([]);
    expect(await prisma.app.count()).toBe(0);
  });

  it('refuses a home storefront that is not a storefront without asking the store', async () => {
    const response = await api
      .post('/apps')
      .send({ url: APP_STORE_URL, country: 'zz' })
      .expect(400);

    expectEnvelope(response.body as ApiErrorEnvelope, 400, '/apps');
    expect((response.body as ApiErrorEnvelope).message).toBe(
      'zz is not an App Store storefront',
    );
    expect(registry.getAppCalls).toEqual([]);
    expect(await prisma.app.count()).toBe(0);
  });

  it('refuses a store url whose storefront does not exist without asking the store', async () => {
    const response = await api
      .post('/apps')
      .send({ url: 'https://apps.apple.com/xx/app/fixture/id1234567890' })
      .expect(400);

    expect((response.body as ApiErrorEnvelope).message).toBe(
      'xx is not an App Store storefront',
    );
    expect(registry.getAppCalls).toEqual([]);
  });

  describe('a listing that iPhone search never lists', () => {
    const MESSAGE =
      'Fixture App is not available on iPhone, so it cannot rank in the iPhone App Store search that asobeast reads';

    it('is refused on import before anything is stored', async () => {
      registry.searchable = false;

      const response = await api
        .post('/apps')
        .send({ url: APP_STORE_URL })
        .expect(422);

      expectEnvelope(response.body as ApiErrorEnvelope, 422, '/apps');
      expect((response.body as ApiErrorEnvelope).message).toBe(MESSAGE);
      expect(registry.getAppCalls).toHaveLength(1);
      expect(await prisma.app.count()).toBe(0);
      expect(await prisma.appSnapshot.count()).toBe(0);
    });

    it('is refused as a competitor before anything is stored', async () => {
      const primary = (
        (await api.post('/apps').send({ url: APP_STORE_URL }).expect(201))
          .body as AppDetail
      ).id;
      registry.searchable = false;

      const response = await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: 'https://apps.apple.com/us/app/rival/id9876543210' })
        .expect(422);

      expect((response.body as ApiErrorEnvelope).message).toBe(MESSAGE);
      expect(await prisma.app.count({ where: { isCompetitor: true } })).toBe(0);
    });

    it('keeps refreshing an app imported before the listing was refused', async () => {
      const appId = (
        (await api.post('/apps').send({ url: APP_STORE_URL }).expect(201))
          .body as AppDetail
      ).id;
      registry.searchable = false;

      await api.post(`/apps/${appId}/refresh`).expect(200);
    });
  });

  describe('an app imported before iPhone search was the rule', () => {
    const PROCREATE_DEVICES = ['iPadAir-iPadAir', 'iPadPro13M4-iPadPro13M4'];
    const UNIVERSAL_DEVICES = ['iPhone15-iPhone15', 'iPadAir5-iPadAir5'];

    async function seed(
      store: Store,
      snapshots: Array<{ raw: object; capturedAt: string }>,
    ): Promise<string> {
      const seeded = await prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store,
          storeAppId: '425073498',
          country: 'us',
          name: 'Seeded',
          snapshots: {
            create: snapshots.map(({ raw, capturedAt }) => ({
              title: 'Seeded',
              description: 'Seeded description',
              raw,
              capturedAt: new Date(capturedAt),
            })),
          },
        },
      });
      return seeded.id;
    }

    async function searchableOf(appId: string): Promise<boolean> {
      const response = await api.get(`/apps/${appId}`).expect(200);
      return (response.body as { searchable: boolean }).searchable;
    }

    it.each([
      ['an iPad only app', { supportedDevices: PROCREATE_DEVICES }, false],
      ['a universal app', { supportedDevices: UNIVERSAL_DEVICES }, true],
      ['a Mac only app', { supportedDevices: [] }, false],
      ['a snapshot that never recorded devices', { source: 'fixture' }, true],
    ])('reports %s', async (_, raw, searchable) => {
      const appId = await seed(Store.APP_STORE, [
        { raw, capturedAt: '2026-09-01T00:00:00Z' },
      ]);

      expect(await searchableOf(appId)).toBe(searchable);
    });

    it('reports a Google Play app as searchable', async () => {
      const appId = await seed(Store.GOOGLE_PLAY, [
        { raw: { supportedDevices: [] }, capturedAt: '2026-09-01T00:00:00Z' },
      ]);

      expect(await searchableOf(appId)).toBe(true);
    });

    it('follows the newest snapshot', async () => {
      const appId = await seed(Store.APP_STORE, [
        {
          raw: { supportedDevices: UNIVERSAL_DEVICES },
          capturedAt: '2026-08-01T00:00:00Z',
        },
        {
          raw: { supportedDevices: PROCREATE_DEVICES },
          capturedAt: '2026-09-01T00:00:00Z',
        },
      ]);

      expect(await searchableOf(appId)).toBe(false);
    });
  });

  it('keeps the subtitle when a refresh cannot read the product page', async () => {
    const created = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    const appId = (created.body as AppDetail).id;

    registry.subtitleUnavailable = true;
    const refreshed = await api.post(`/apps/${appId}/refresh`).expect(200);

    expect((refreshed.body as SnapshotDiffResult).changes).not.toContainEqual(
      expect.objectContaining({ field: 'subtitle' }),
    );
    const latest = await prisma.appSnapshot.findFirst({
      where: { appId },
      orderBy: { capturedAt: 'desc' },
    });
    expect(latest?.subtitle).toBe('Fixture subtitle');
    expect(
      await prisma.changeEvent.count({ where: { appId, field: 'subtitle' } }),
    ).toBe(0);
  });

  it('still records a subtitle the listing really removed', async () => {
    const created = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    const appId = (created.body as AppDetail).id;

    const provider = registry.get(Store.APP_STORE);
    jest.spyOn(registry, 'get').mockReturnValueOnce({
      ...provider,
      getApp: (storeAppId: string) =>
        Promise.resolve({
          ...APP_STORE_FIXTURE,
          storeAppId,
          subtitle: undefined,
          subtitleUnavailable: false,
        }),
    });
    await api.post(`/apps/${appId}/refresh`).expect(200);

    const event = await prisma.changeEvent.findFirst({
      where: { appId, field: 'subtitle' },
    });
    expect(event).toMatchObject({ before: 'Fixture subtitle', after: null });
  });

  it('records no subtitle change when a refresh reads the subtitle the import could not', async () => {
    registry.subtitleUnavailable = true;
    const created = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    const appId = (created.body as AppDetail).id;
    registry.subtitleUnavailable = false;
    const dispatch = jest.spyOn(app.get(AlertsDispatcher), 'dispatch');

    try {
      const refreshed = await api.post(`/apps/${appId}/refresh`).expect(200);

      expect((refreshed.body as SnapshotDiffResult).changes).not.toContainEqual(
        expect.objectContaining({ field: 'subtitle' }),
      );
      expect(
        await prisma.changeEvent.count({ where: { appId, field: 'subtitle' } }),
      ).toBe(0);
      expect(JSON.stringify(dispatch.mock.calls)).not.toContain('subtitle');
      const latest = await prisma.appSnapshot.findFirst({
        where: { appId },
        orderBy: { capturedAt: 'desc' },
      });
      expect(latest?.subtitle).toBe('Fixture subtitle');
    } finally {
      dispatch.mockRestore();
    }
  });

  it('records a subtitle added to a listing whose import read an empty one', async () => {
    const provider = registry.get(Store.APP_STORE);
    jest.spyOn(registry, 'get').mockReturnValueOnce({
      ...provider,
      getApp: (storeAppId: string) =>
        Promise.resolve({
          ...APP_STORE_FIXTURE,
          storeAppId,
          subtitle: undefined,
          subtitleUnavailable: false,
        }),
    });
    const created = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    const appId = (created.body as AppDetail).id;

    await api.post(`/apps/${appId}/refresh`).expect(200);

    const event = await prisma.changeEvent.findFirst({
      where: { appId, field: 'subtitle' },
    });
    expect(event).toMatchObject({ before: null, after: 'Fixture subtitle' });
  });

  it('leaves a metadata change for refresh to report rather than swallowing it', async () => {
    const created = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);
    const appId = (created.body as AppDetail).id;

    registry.title = 'Fixture App Renamed';
    await api.post('/apps').send({ url: APP_STORE_URL }).expect(201);

    const refreshed = await api.post(`/apps/${appId}/refresh`).expect(200);
    const diff = refreshed.body as SnapshotDiffResult;
    expect(diff.changes).toContainEqual(
      expect.objectContaining({
        field: 'title',
        before: 'Fixture App'.length,
        after: 'Fixture App Renamed'.length,
      }),
    );
    const event = await prisma.changeEvent.findFirst({
      where: { appId, field: 'title' },
    });
    expect(event).toMatchObject({
      before: 'Fixture App',
      after: 'Fixture App Renamed',
    });
  });

  describe('the currency of a listing price', () => {
    it('names the storefront currency on the detail and on a refresh', async () => {
      registry.listing = { price: 4.99, currency: 'EUR' };
      const created = await api
        .post('/apps')
        .send({ url: APP_STORE_URL })
        .expect(201);
      const appId = (created.body as AppDetail).id;
      expect((created.body as AppDetail).latestSnapshot).toMatchObject({
        price: 4.99,
        currency: 'EUR',
      });

      registry.listing = { price: 5.99, currency: 'EUR' };
      const refreshed = await api.post(`/apps/${appId}/refresh`).expect(200);
      const diff = refreshed.body as SnapshotDiffResult;
      expect(diff.currency).toBe('EUR');
      expect(diff.changes).toContainEqual(
        expect.objectContaining({
          field: 'price',
          before: '4.99',
          after: '5.99',
        }),
      );

      const detail = await api.get(`/apps/${appId}`).expect(200);
      expect((detail.body as AppDetail).latestSnapshot?.currency).toBe('EUR');
    });

    it('answers null when the stored payload names no currency', async () => {
      registry.listing = { price: 4.99, currency: null };

      const created = await api
        .post('/apps')
        .send({ url: APP_STORE_URL })
        .expect(201);

      expect((created.body as AppDetail).latestSnapshot?.currency).toBeNull();
    });
  });
  it('imports the same app in a new country as a separate row', async () => {
    await api.post('/apps').send({ url: APP_STORE_URL }).expect(201);
    await api
      .post('/apps')
      .send({ url: 'https://apps.apple.com/de/app/fixture/id1234567890' })
      .expect(201);

    expect(await prisma.app.count()).toBe(2);
  });

  describe('an app is either tracked or a competitor, never quietly both', () => {
    const RIVAL_URL = 'https://apps.apple.com/us/app/rival/id9876543210';

    const importedId = async (url: string) => {
      const response = await api.post('/apps').send({ url }).expect(201);
      return (response.body as AppDetail).id;
    };

    it('refuses to add an app as its own competitor', async () => {
      const primary = await importedId(APP_STORE_URL);
      registry.getAppCalls = [];

      const response = await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: APP_STORE_URL })
        .expect(409);

      expect((response.body as ApiErrorEnvelope).message).toMatch(
        /cannot be its own competitor/,
      );
      expect(await prisma.app.count({ where: { isCompetitor: true } })).toBe(0);
      expect(registry.getAppCalls).toEqual([]);
    });

    it('refuses a competitor that is already tracked as an app', async () => {
      const primary = await importedId(APP_STORE_URL);
      await importedId(RIVAL_URL);

      const response = await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: RIVAL_URL })
        .expect(409);

      expect((response.body as ApiErrorEnvelope).message).toMatch(
        /already tracked as an app/,
      );
      expect(await prisma.app.count({ where: { isCompetitor: true } })).toBe(0);
    });

    it('refuses to import an app that is already a competitor', async () => {
      const primary = await importedId(APP_STORE_URL);
      await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: RIVAL_URL })
        .expect(201);

      const response = await api
        .post('/apps')
        .send({ url: RIVAL_URL })
        .expect(409);

      expect((response.body as ApiErrorEnvelope).message).toMatch(
        /already tracked as a competitor/,
      );
      expect(await prisma.app.count({ where: { isCompetitor: false } })).toBe(
        1,
      );
    });

    it('refuses a competitor that already belongs to another app', async () => {
      const first = await importedId(APP_STORE_URL);
      const second = await importedId(
        'https://apps.apple.com/us/app/second/id5555555555',
      );
      await api
        .post(`/apps/${first}/competitors`)
        .send({ url: RIVAL_URL })
        .expect(201);

      const response = await api
        .post(`/apps/${second}/competitors`)
        .send({ url: RIVAL_URL })
        .expect(409);

      expect((response.body as ApiErrorEnvelope).message).toMatch(
        /competitor of another app/,
      );
      expect(await prisma.app.count({ where: { isCompetitor: true } })).toBe(1);
    });

    it('stays idempotent when the same competitor is added twice', async () => {
      const primary = await importedId(APP_STORE_URL);

      const first = await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: RIVAL_URL })
        .expect(201);
      registry.getAppCalls = [];
      const second = await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: RIVAL_URL })
        .expect(201);

      expect((second.body as { id: string }).id).toBe(
        (first.body as { id: string }).id,
      );
      expect(await prisma.app.count({ where: { isCompetitor: true } })).toBe(1);
      expect(registry.getAppCalls).toEqual([]);
      expect(
        await prisma.appSnapshot.count({
          where: { app: { isCompetitor: true } },
        }),
      ).toBe(1);
    });

    it('resolves a competitor id with leading zeros to the competitor it already tracks', async () => {
      const primary = await importedId(APP_STORE_URL);

      await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: RIVAL_URL })
        .expect(201);
      await api
        .post(`/apps/${primary}/competitors`)
        .send({ url: 'https://apps.apple.com/us/app/rival/id009876543210' })
        .expect(201);

      expect(await prisma.app.count({ where: { isCompetitor: true } })).toBe(1);
    });
  });

  it('captures competitors with the primary app country', async () => {
    const primary = await api
      .post('/apps')
      .send({ url: 'https://apps.apple.com/de/app/fixture/id1234567890' })
      .expect(201);
    registry.getAppCalls = [];

    await api
      .post(`/apps/${(primary.body as AppDetail).id}/competitors`)
      .send({ url: 'https://apps.apple.com/gb/app/rival/id9876543210' })
      .expect(201);

    expect(registry.getAppCalls).toContainEqual({
      storeAppId: '9876543210',
      country: 'de',
    });
  });

  it('names the home storefront when a competitor is not sold there', async () => {
    const primary = (
      await api
        .post('/apps')
        .send({ url: 'https://apps.apple.com/pk/app/fixture/id1234567890' })
        .expect(201)
    ).body as AppDetail;
    registry.getAppCalls = [];
    registry.failWith = new StoreAppNotFoundError(
      Store.APP_STORE,
      '1193357041',
      'pk',
    );
    const before = await prisma.app.count();

    const response = await api
      .post(`/apps/${primary.id}/competitors`)
      .send({ url: 'https://apps.apple.com/in/app/id1193357041' })
      .expect(404);

    const body = response.body as ApiErrorEnvelope;
    expectEnvelope(body, 404, `/apps/${primary.id}/competitors`);
    expect(body.message).toBe(
      'The App Store has no app 1193357041 in Pakistan.',
    );
    expect(registry.getAppCalls).toEqual([
      { storeAppId: '1193357041', country: 'pk' },
    ]);
    expect(await prisma.app.count()).toBe(before);
  });

  it('says whether the app is a competitor', async () => {
    const primary = (
      await api
        .post('/apps')
        .send({ url: 'https://apps.apple.com/us/app/fixture/id1234567890' })
        .expect(201)
    ).body as AppDetail;
    await api
      .post(`/apps/${primary.id}/competitors`)
      .send({ url: 'https://apps.apple.com/us/app/rival/id9876543210' })
      .expect(201);
    const rival = await prisma.app.findFirstOrThrow({
      where: { isCompetitor: true },
      select: { id: true },
    });

    const detailOf = async (id: string) =>
      (await api.get(`/apps/${id}`).expect(200)).body as AppDetail;

    expect((await detailOf(primary.id)).isCompetitor).toBe(false);
    expect((await detailOf(rival.id)).isCompetitor).toBe(true);
  });

  const expectEnvelope = (
    body: ApiErrorEnvelope,
    statusCode: number,
    path: string,
  ): void => {
    expect(body.statusCode).toBe(statusCode);
    expect(typeof body.error).toBe('string');
    expect(typeof body.message).toBe('string');
    expect(body.path).toBe(path);
    expect(typeof body.timestamp).toBe('string');
  };

  it('returns a 400 envelope for a malformed body', async () => {
    const response = await api
      .post('/apps')
      .send({ url: 42, extra: 'nope' })
      .expect(400);

    expectEnvelope(response.body as ApiErrorEnvelope, 400, '/apps');
  });

  it('returns a 404 envelope for an unknown app id', async () => {
    const response = await api
      .get('/apps/00000000-0000-0000-0000-000000000000')
      .expect(404);

    expectEnvelope(
      response.body as ApiErrorEnvelope,
      404,
      '/apps/00000000-0000-0000-0000-000000000000',
    );
  });

  it('imports a Google Play app with summary and installs', async () => {
    const response = await api
      .post('/apps')
      .send({ url: `${GOOGLE_PLAY_URL}&gl=de` })
      .expect(201);
    const body = response.body as AppDetail;

    expect(body.store).toBe('GOOGLE_PLAY');
    expect(body.storeAppId).toBe('com.example.app');
    expect(body.country).toBe('de');
    expect(body.latestSnapshot?.title).toBe('Play Fixture');
    expect(body.latestSnapshot?.summary).toBe('Play fixture short description');
    expect(body.latestSnapshot?.installs).toBe(1000000);

    expect(registry.getAppCalls).toContainEqual({
      storeAppId: 'com.example.app',
      country: 'de',
    });
    expect(await prisma.appSnapshot.count()).toBe(1);
  });

  it('answers the stored listing facts on the import answer', async () => {
    const response = await api
      .post('/apps')
      .send({ url: GOOGLE_PLAY_URL })
      .expect(201);
    const body = response.body as AppDetail;

    expect(body.latestSnapshot).toMatchObject({
      genre: 'TOOLS',
      genreName: null,
      developer: null,
      developerId: null,
      contentRating: null,
      releasedAt: '2021-06-01T00:00:00.000Z',
      storeUpdatedAt: '2022-01-01T00:00:00.000Z',
    });
    expect(body.latestSnapshot?.description).toBe('Play fixture description');
    expect(body.latestSnapshot?.releaseNotes).toBe('Bug fixes');
  });

  it('returns a 400 envelope for an invalid url', async () => {
    const response = await api
      .post('/apps')
      .send({ url: 'not-a-store-url' })
      .expect(400);

    expectEnvelope(response.body as ApiErrorEnvelope, 400, '/apps');
  });

  it('returns a 502 envelope when the store request fails', async () => {
    registry.failWith = new StoreRequestError(
      Store.APP_STORE,
      'getApp',
      'boom',
    );

    const response = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(502);
    const body = response.body as ApiErrorEnvelope;

    expectEnvelope(body, 502, '/apps');
    expect(body.message).toBe(
      'The App Store answered something asobeast could not read. Try again later.',
    );
    expect(body.message).not.toContain('boom');
  });

  it('says google play could not be reached when the app id names a consent page', async () => {
    registry.failWith = new StoreRequestError(
      Store.GOOGLE_PLAY,
      'getApp',
      'HttpError: Network request to https://play.google.com/store/apps/details?id=com.asobeast.qa.consent&hl=en&gl=us failed',
    );

    const response = await api
      .post('/apps')
      .send({
        url: 'https://play.google.com/store/apps/details?id=com.asobeast.qa.consent&gl=us',
      })
      .expect(502);
    const body = response.body as ApiErrorEnvelope;

    expectEnvelope(body, 502, '/apps');
    expect(body.message).toBe(
      'Google Play could not be reached. Try again in a few minutes.',
    );
  });

  it('returns a 404 envelope when the store has no such app', async () => {
    registry.failWith = new StoreAppNotFoundError(
      Store.APP_STORE,
      '1234567890',
    );

    const response = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(404);

    const body = response.body as ApiErrorEnvelope;
    expectEnvelope(body, 404, '/apps');
    expect(body.message).toBe('The App Store has no app 1234567890.');
    expect(await prisma.app.count()).toBe(0);
  });

  const importApp = async (url: string): Promise<AppDetail> => {
    const response = await api.post('/apps').send({ url }).expect(201);
    return response.body as AppDetail;
  };

  it('links an app store and google play app into one group', async () => {
    const apple = await importApp(APP_STORE_URL);
    const play = await importApp(GOOGLE_PLAY_URL);

    const link = await api
      .post(`/apps/${apple.id}/link`)
      .send({ appId: play.id })
      .expect(201);
    const group = link.body as AppGroupSummary;

    expect(group.members).toHaveLength(2);
    expect(group.members[0].store).toBe('APP_STORE');
    expect(group.members[1].store).toBe('GOOGLE_PLAY');

    const appleDetail = await api.get(`/apps/${apple.id}`).expect(200);
    const playDetail = await api.get(`/apps/${play.id}`).expect(200);
    expect((appleDetail.body as AppDetail).group?.id).toBe(group.id);
    expect((playDetail.body as AppDetail).group?.id).toBe(group.id);
  });

  it('rejects linking two apps on the same store', async () => {
    const apple = await importApp(APP_STORE_URL);
    const otherApple = await importApp(
      'https://apps.apple.com/us/app/rival/id9876543210',
    );

    const response = await api
      .post(`/apps/${apple.id}/link`)
      .send({ appId: otherApple.id })
      .expect(400);

    expectEnvelope(
      response.body as ApiErrorEnvelope,
      400,
      `/apps/${apple.id}/link`,
    );
  });

  it('rejects linking apps that are already grouped', async () => {
    const apple = await importApp(APP_STORE_URL);
    const play = await importApp(GOOGLE_PLAY_URL);
    const otherApple = await importApp(
      'https://apps.apple.com/us/app/rival/id9876543210',
    );
    const otherPlay = await importApp(
      'https://play.google.com/store/apps/details?id=com.example.other',
    );

    await api
      .post(`/apps/${apple.id}/link`)
      .send({ appId: play.id })
      .expect(201);
    await api
      .post(`/apps/${otherApple.id}/link`)
      .send({ appId: otherPlay.id })
      .expect(201);

    const response = await api
      .post(`/apps/${apple.id}/link`)
      .send({ appId: otherPlay.id })
      .expect(400);

    expectEnvelope(
      response.body as ApiErrorEnvelope,
      400,
      `/apps/${apple.id}/link`,
    );
  });

  it('unlinks and removes the group for the counterpart', async () => {
    const apple = await importApp(APP_STORE_URL);
    const play = await importApp(GOOGLE_PLAY_URL);
    await api
      .post(`/apps/${apple.id}/link`)
      .send({ appId: play.id })
      .expect(201);

    await api.delete(`/apps/${apple.id}/link`).expect(204);

    const playDetail = await api.get(`/apps/${play.id}`).expect(200);
    expect((playDetail.body as AppDetail).group).toBeNull();
    expect(await prisma.appGroup.count()).toBe(0);
  });

  it('leaves the counterpart ungrouped when a linked app is deleted', async () => {
    const apple = await importApp(APP_STORE_URL);
    const play = await importApp(GOOGLE_PLAY_URL);
    await api
      .post(`/apps/${apple.id}/link`)
      .send({ appId: play.id })
      .expect(201);

    await api.delete(`/apps/${apple.id}`).expect(204);

    const playDetail = await api.get(`/apps/${play.id}`).expect(200);
    expect((playDetail.body as AppDetail).group).toBeNull();
    expect(await prisma.appGroup.count()).toBe(0);
  });

  it('deletes an app and cascades its snapshots', async () => {
    const imported = await api
      .post('/apps')
      .send({ url: APP_STORE_URL })
      .expect(201);

    await api.delete(`/apps/${(imported.body as AppDetail).id}`).expect(204);

    expect(await prisma.app.count()).toBe(0);
    expect(await prisma.appSnapshot.count()).toBe(0);
  });

  it('probes availability for a non-home storefront', async () => {
    const imported = await importApp(GOOGLE_PLAY_URL);

    for (const status of [
      'available',
      'unavailable',
      'unknown',
    ] as MarketAvailability[]) {
      registry.availabilityStatus = status;
      const response = await api
        .get(`/apps/${imported.id}/market-availability`)
        .query({ country: 'de' })
        .expect(200);
      expect(response.body as MarketAvailabilityResult).toEqual({
        country: 'de',
        status,
      });
    }

    expect(registry.availabilityCalls).toHaveLength(3);
    expect(registry.availabilityCalls[0]).toEqual({
      storeAppId: 'com.example.app',
      countries: ['de'],
    });
  });

  it('short-circuits the home market without a store request', async () => {
    const imported = await importApp(APP_STORE_URL);

    const response = await api
      .get(`/apps/${imported.id}/market-availability`)
      .query({ country: 'us' })
      .expect(200);

    expect(response.body as MarketAvailabilityResult).toEqual({
      country: 'us',
      status: 'available',
    });
    expect(registry.availabilityCalls).toHaveLength(0);
  });

  it('rejects a malformed country', async () => {
    const imported = await importApp(APP_STORE_URL);

    await api
      .get(`/apps/${imported.id}/market-availability`)
      .query({ country: 'GERMANY' })
      .expect(400);
  });

  it('refuses a market that is not a storefront of the app store without a store request', async () => {
    const imported = await importApp(GOOGLE_PLAY_URL);

    for (const country of ['zz', 'pw']) {
      const response = await api
        .get(`/apps/${imported.id}/market-availability`)
        .query({ country })
        .expect(400);
      expect((response.body as ApiErrorEnvelope).message).toBe(
        `${country} is not a Google Play location`,
      );
    }

    expect(registry.availabilityCalls).toHaveLength(0);
  });

  describe('what an import schedules', () => {
    const queue = (name: string): Queue =>
      app.get<Queue>(getQueueToken(name), { strict: false });

    const jobsOn = (name: string): Promise<Job[]> =>
      queue(name).getJobs([
        'wait',
        'paused',
        'prioritized',
        'delayed',
        'waiting-children',
      ]);

    const countOn = async (name: string, job: string): Promise<number> =>
      (await jobsOn(name)).filter((queued) => queued.name === job).length;

    beforeEach(async () => {
      await obliterateQueues(app);
      await pauseQueues(app);
    });

    const trackedCount = (appId: string): Promise<number> =>
      prisma.trackedKeyword.count({ where: { appId, active: true } });

    it('reports what a fresh import puts on the queues', async () => {
      const imported = await importApp(APP_STORE_URL);
      const tracked = await trackedCount(imported.id);

      expect(tracked).toBeGreaterThan(0);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SYNC_REVIEWS)).toBe(1);
      expect(await countOn(QUEUES.APP_STORE, JOBS.CHECK_KEYWORD)).toBe(tracked);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SCORE_KEYWORD)).toBe(tracked);
      expect(await countOn(QUEUES.PIPELINE, JOBS.ACTIONS)).toBe(1);
    });

    it.each([
      [APP_STORE_URL, QUEUES.APP_STORE],
      [GOOGLE_PLAY_URL, QUEUES.GPLAY],
    ])(
      'queues each first check of %s ahead of its first score',
      async (url, name) => {
        const imported = await importApp(url);
        const waiting = await queue(name).getJobs(
          ['wait', 'prioritized'],
          0,
          -1,
          true,
        );
        const positionOf = (job: string, keywordId: string): number =>
          waiting.findIndex(
            (queued) =>
              queued.name === job &&
              (queued.data as { keywordId: string }).keywordId === keywordId,
          );

        const tracked = await prisma.trackedKeyword.findMany({
          where: { appId: imported.id, active: true },
          select: { keywordId: true },
        });
        expect(tracked.length).toBeGreaterThan(0);

        for (const { keywordId } of tracked) {
          const check = positionOf(JOBS.CHECK_KEYWORD, keywordId);
          const score = positionOf(JOBS.SCORE_KEYWORD, keywordId);
          expect(check).toBeGreaterThanOrEqual(0);
          expect(score).toBeGreaterThan(check);
        }
      },
    );

    it('returns the app it already has rather than scheduling a second pass', async () => {
      const imported = await importApp(APP_STORE_URL);
      const tracked = await trackedCount(imported.id);

      await importApp(APP_STORE_URL);

      expect(await countOn(QUEUES.APP_STORE, JOBS.CHECK_KEYWORD)).toBe(tracked);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SCORE_KEYWORD)).toBe(tracked);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SYNC_REVIEWS)).toBe(1);
    });

    it('finishes the setup of an import that stopped after its listing was stored', async () => {
      const failing = jest
        .spyOn(app.get(KeywordsService), 'trackFromSnapshot')
        .mockRejectedValueOnce(new RedisUnavailableError(5));
      await api.post('/apps').send({ url: APP_STORE_URL }).expect(503);
      failing.mockRestore();
      const [{ id }] = await prisma.app.findMany({ select: { id: true } });
      expect(await trackedCount(id)).toBe(0);
      registry.getAppCalls = [];

      const retried = await importApp(APP_STORE_URL);

      const tracked = await trackedCount(id);
      expect(retried.id).toBe(id);
      expect(tracked).toBeGreaterThan(0);
      expect(registry.getAppCalls).toEqual([]);
      expect(await countOn(QUEUES.PIPELINE, JOBS.ACTIONS)).toBe(1);
      expect(await countOn(QUEUES.APP_STORE, JOBS.CHECK_KEYWORD)).toBe(tracked);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SCORE_KEYWORD)).toBe(tracked);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SYNC_REVIEWS)).toBe(1);
      await expect(
        prisma.app.findUnique({
          where: { id },
          select: { importPending: true },
        }),
      ).resolves.toEqual({ importPending: false });
    });

    it('leaves the keywords an owner removed after the import finished', async () => {
      const imported = await importApp(APP_STORE_URL);
      await prisma.trackedKeyword.deleteMany({ where: { appId: imported.id } });
      await obliterateQueues(app);
      await pauseQueues(app);

      await importApp(APP_STORE_URL);

      expect(await trackedCount(imported.id)).toBe(0);
      expect(await countOn(QUEUES.PIPELINE, JOBS.ACTIONS)).toBe(0);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SYNC_REVIEWS)).toBe(0);
    });

    it('still imports when the first pass cannot be scheduled', async () => {
      const scheduler = app.get(FirstRunScheduler);
      const failing = jest
        .spyOn(scheduler, 'schedule')
        .mockRejectedValueOnce(new Error('redis is unreachable'));

      const imported = await importApp(APP_STORE_URL);

      expect(failing).toHaveBeenCalledTimes(1);
      expect(imported.id).toBeDefined();
      expect(await prisma.app.count()).toBe(1);
      expect(await trackedCount(imported.id)).toBeGreaterThan(0);
      failing.mockRestore();
    });

    it('keeps the first checks and scores when the review backfill cannot be queued', async () => {
      const add = Reflect.get(Queue.prototype, 'add') as Queue['add'];
      const refusing = jest
        .spyOn(Queue.prototype, 'add')
        .mockImplementation(function (this: Queue, name, ...rest) {
          return name === JOBS.SYNC_REVIEWS
            ? Promise.reject(new Error('redis is unreachable'))
            : add.call(this, name, ...rest);
        });

      await api.post('/apps').send({ url: APP_STORE_URL }).expect(500);
      refusing.mockRestore();

      const [{ id }] = await prisma.app.findMany({ select: { id: true } });
      const tracked = await trackedCount(id);
      expect(tracked).toBeGreaterThan(0);
      expect(await countOn(QUEUES.APP_STORE, JOBS.CHECK_KEYWORD)).toBe(tracked);
      expect(await countOn(QUEUES.APP_STORE, JOBS.SCORE_KEYWORD)).toBe(tracked);
    });

    it('holds an action run per import until that import has its first positions', async () => {
      const imports = [
        await importApp(APP_STORE_URL),
        await importApp(GOOGLE_PLAY_URL),
      ];
      const date = utcDateKey();

      const checksOf = async (appId: string): Promise<string[]> =>
        (
          await prisma.trackedKeyword.findMany({
            where: { appId, active: true },
            select: { keywordId: true },
          })
        )
          .map(({ keywordId }) => firstRunCheckJobId(appId, keywordId, date))
          .sort();

      const runs = (await jobsOn(QUEUES.PIPELINE)).filter(
        (job) => job.name === JOBS.ACTIONS,
      );
      const awaited = await Promise.all(
        runs.map(async (run) => {
          expect(await run.getState()).toBe('waiting-children');
          const { unprocessed = [] } = await run.getDependencies();
          return unprocessed.map((key) => key.split(':').pop() ?? '').sort();
        }),
      );

      expect(awaited).toHaveLength(imports.length);
      expect(awaited).toEqual(
        expect.arrayContaining(
          await Promise.all(imports.map((imported) => checksOf(imported.id))),
        ),
      );
    });

    describe('the first keyword discoveries', () => {
      const discoveryChecks = async (): Promise<Job[]> =>
        (await queue(QUEUES.APP_STORE).getJobs(['prioritized'])).filter(
          (job) => job.name === JOBS.DISCOVER_KEYWORD,
        );

      it('stores the listing phrases and queues their capped checks without spending', async () => {
        registry.title = 'Focus Timer Pomodoro Study Planner Habit Tracker';
        const planner = app.get(KeywordDiscoveryPlanner);
        const plan = jest.spyOn(planner, 'plan');

        const imported = await importApp(APP_STORE_URL);

        expect(plan).toHaveBeenCalledTimes(1);
        expect(plan).toHaveBeenCalledWith(imported.id);
        plan.mockRestore();
        const rows = await prisma.keywordDiscovery.findMany({
          where: { appId: imported.id },
          select: {
            source: true,
            queuedAt: true,
            keyword: { select: { country: true } },
          },
        });
        expect(new Set(rows.map(({ source }) => source))).toEqual(
          new Set(['title', 'subtitle']),
        );
        expect(rows.every(({ keyword }) => keyword.country === 'us')).toBe(
          true,
        );
        const checks = await discoveryChecks();
        expect(checks.length).toBeGreaterThan(0);
        expect(checks.length).toBeLessThanOrEqual(
          DISCOVERY_CHECKS_PER_RUN.APP_STORE,
        );
        expect(
          checks.every(
            (job) => job.opts.priority === DEFERRED_JOB_OPTIONS.priority,
          ),
        ).toBe(true);
        expect(rows.filter(({ queuedAt }) => queuedAt !== null)).toHaveLength(
          checks.length,
        );
      });

      it('plans nothing for an app it already has', async () => {
        await importApp(APP_STORE_URL);
        const planner = app.get(KeywordDiscoveryPlanner);
        const plan = jest.spyOn(planner, 'plan');

        await importApp(APP_STORE_URL);

        expect(plan).not.toHaveBeenCalled();
        plan.mockRestore();
      });

      it('discovers nothing for a competitor', async () => {
        const primary = await importApp(APP_STORE_URL);
        const planner = app.get(KeywordDiscoveryPlanner);
        const plan = jest.spyOn(planner, 'plan');

        const added = await api
          .post(`/apps/${primary.id}/competitors`)
          .send({ url: 'https://apps.apple.com/us/app/rival/id9876543210' })
          .expect(201);

        expect(plan).not.toHaveBeenCalled();
        plan.mockRestore();
        expect(
          await prisma.keywordDiscovery.count({
            where: { appId: (added.body as { id: string }).id },
          }),
        ).toBe(0);
      });

      it('still imports when the first discoveries cannot be planned', async () => {
        const planner = app.get(KeywordDiscoveryPlanner);
        const failing = jest
          .spyOn(planner, 'plan')
          .mockRejectedValueOnce(new Error('redis is unreachable'));

        const imported = await importApp(APP_STORE_URL);

        expect(failing).toHaveBeenCalledTimes(1);
        expect(imported.id).toBeDefined();
        expect(await prisma.app.count()).toBe(1);
        expect(await countOn(QUEUES.PIPELINE, JOBS.ACTIONS)).toBe(1);
        failing.mockRestore();
      });
    });

    it('queues no subtitle backfill when the import read the product page', async () => {
      await importApp(APP_STORE_URL);
      await importApp(GOOGLE_PLAY_URL);

      expect(await countOn(QUEUES.APP_STORE, JOBS.RESOLVE_SUBTITLE)).toBe(0);
    });

    it('queues one subtitle backfill when the import could not read the product page', async () => {
      registry.subtitleUnavailable = true;

      const imported = await importApp(APP_STORE_URL);
      await importApp(APP_STORE_URL);

      expect(imported.latestSnapshot?.subtitle).toBeNull();
      const backfills = (await jobsOn(QUEUES.APP_STORE)).filter(
        (job) => job.name === JOBS.RESOLVE_SUBTITLE,
      );
      expect(backfills).toHaveLength(1);
      expect(backfills[0].id).toBe(resolveSubtitleJobId(imported.id));
      expect(backfills[0].data).toMatchObject({
        appId: imported.id,
        workspaceId: DEFAULT_WORKSPACE_ID,
      });
    });

    it('fills the import snapshot in place once the product page answers', async () => {
      registry.subtitleUnavailable = true;
      const imported = await importApp(APP_STORE_URL);
      const [backfill] = (await jobsOn(QUEUES.APP_STORE)).filter(
        (job) => job.name === JOBS.RESOLVE_SUBTITLE,
      );
      const trackedBefore = await trackedCount(imported.id);

      registry.subtitleUnavailable = false;
      await asWorkspace(app, () =>
        app
          .get(SubtitleBackfill)
          .resolve(backfill.data as ResolveSubtitlePayload),
      );

      const snapshots = await prisma.appSnapshot.findMany({
        where: { appId: imported.id },
      });
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].subtitle).toBe('Fixture subtitle');
      expect(
        await prisma.changeEvent.count({ where: { appId: imported.id } }),
      ).toBe(0);
      expect(await trackedCount(imported.id)).toBeGreaterThan(trackedBefore);
      const checks = (await jobsOn(QUEUES.APP_STORE)).filter(
        (job) => job.name === JOBS.CHECK_KEYWORD,
      );
      expect(checks).toHaveLength(await trackedCount(imported.id));
    });

    const firstChecksMissing = async (
      appId: string,
      date: string,
    ): Promise<string[]> => {
      const queued = new Set(
        (await jobsOn(QUEUES.APP_STORE))
          .filter((job) => job.name === JOBS.CHECK_KEYWORD)
          .map((job) => job.id),
      );
      const tracked = await prisma.trackedKeyword.findMany({
        where: { appId, active: true },
        select: { keywordId: true, keyword: { select: { text: true } } },
      });
      return tracked
        .filter(
          ({ keywordId }) =>
            !queued.has(firstRunCheckJobId(appId, keywordId, date)),
        )
        .map(({ keyword }) => keyword.text);
    };

    it('checks the subtitle keywords a refresh tracks before the backfill lands', async () => {
      const date = utcDateKey();
      registry.subtitleUnavailable = true;
      const imported = await importApp(APP_STORE_URL);
      const [backfill] = (await jobsOn(QUEUES.APP_STORE)).filter(
        (job) => job.name === JOBS.RESOLVE_SUBTITLE,
      );
      const trackedBefore = await trackedCount(imported.id);

      registry.subtitleUnavailable = false;
      await asWorkspace(app, () =>
        app.get(ListingCaptureService).refreshListing(imported.id),
      );
      await asWorkspace(app, () =>
        app
          .get(SubtitleBackfill)
          .resolve(backfill.data as ResolveSubtitlePayload),
      );

      expect(await trackedCount(imported.id)).toBeGreaterThan(trackedBefore);
      expect(await firstChecksMissing(imported.id, date)).toEqual([]);
    });

    it('checks the keywords a refreshed title adds', async () => {
      const date = utcDateKey();
      const imported = await importApp(APP_STORE_URL);
      const trackedBefore = await trackedCount(imported.id);

      registry.title = 'Fixture App Quiz Maker';
      await asWorkspace(app, () =>
        app.get(ListingCaptureService).refreshListing(imported.id),
      );

      expect(await trackedCount(imported.id)).toBeGreaterThan(trackedBefore);
      expect(await firstChecksMissing(imported.id, date)).toEqual([]);
    });

    it('checks the keywords a refresh tracked once a failed attempt is retried', async () => {
      const date = utcDateKey();
      const imported = await importApp(APP_STORE_URL);
      const failing = jest
        .spyOn(app.get(FirstPositionChecks), 'schedule')
        .mockRejectedValueOnce(new Error('redis is unreachable'));

      registry.title = 'Fixture App Quiz Maker';
      await expect(
        asWorkspace(app, () =>
          app.get(ListingCaptureService).refreshListing(imported.id),
        ),
      ).rejects.toThrow('redis is unreachable');
      await asWorkspace(app, () =>
        app.get(ListingCaptureService).refreshListing(imported.id),
      );

      expect(failing).toHaveBeenCalledTimes(2);
      failing.mockRestore();
      expect(await firstChecksMissing(imported.id, date)).toEqual([]);
    });

    it('checks the subtitle keywords once a failed backfill attempt is retried', async () => {
      const date = utcDateKey();
      registry.subtitleUnavailable = true;
      const imported = await importApp(APP_STORE_URL);
      const [backfill] = (await jobsOn(QUEUES.APP_STORE)).filter(
        (job) => job.name === JOBS.RESOLVE_SUBTITLE,
      );
      const trackedBefore = await trackedCount(imported.id);
      const failing = jest
        .spyOn(app.get(FirstPositionChecks), 'schedule')
        .mockRejectedValueOnce(new Error('redis is unreachable'));

      registry.subtitleUnavailable = false;
      const resolve = () =>
        asWorkspace(app, () =>
          app
            .get(SubtitleBackfill)
            .resolve(backfill.data as ResolveSubtitlePayload),
        );
      await expect(resolve()).rejects.toThrow('redis is unreachable');
      await resolve();

      failing.mockRestore();
      expect(await trackedCount(imported.id)).toBeGreaterThan(trackedBefore);
      expect(await firstChecksMissing(imported.id, date)).toEqual([]);
    });

    it('fails the attempt while the product page stays unreadable', async () => {
      registry.subtitleUnavailable = true;
      const imported = await importApp(APP_STORE_URL);
      const [backfill] = (await jobsOn(QUEUES.APP_STORE)).filter(
        (job) => job.name === JOBS.RESOLVE_SUBTITLE,
      );

      await expect(
        asWorkspace(app, () =>
          app
            .get(SubtitleBackfill)
            .resolve(backfill.data as ResolveSubtitlePayload),
        ),
      ).rejects.toBeInstanceOf(StoreRequestError);

      const snapshot = await prisma.appSnapshot.findFirst({
        where: { appId: imported.id },
      });
      expect(snapshot?.subtitle).toBeNull();
    });
  });
});
