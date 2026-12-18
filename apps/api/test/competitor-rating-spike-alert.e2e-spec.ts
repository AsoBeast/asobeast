import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import type {
  AlertBatchPayload,
  AlertEventList,
  CompetitorsSinceYesterday,
  WebhookEvent,
  WebhookItem,
} from '@asobeast/shared';
import { Queue } from 'bullmq';
import { App } from 'supertest/types';
import { formatBatchEmail } from '../src/alerts/email-format';
import { InstantAlertRelay } from '../src/alerts/instant-alert-relay';
import { AppModule } from '../src/app.module';
import { ListingCaptureService } from '../src/apps/listing-capture.service';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { DeliverAlertPayload, QUEUES } from '../src/jobs/jobs.types';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { NormalizedApp, StoreProvider } from '../src/store-providers/types';
import { ownerAgent, useCookies } from './helpers/session';
import { asWorkspace } from './helpers/tenancy';
import { testDb } from './helpers/test-db';
import { obliterateQueues, pauseQueues } from './obliterate-queues';

const DAY_MS = 86_400_000;
const FULL_HISTORY_DAYS = 29;
const NEWEST_COUNT = 5000;
const USUAL_GAIN = 30;
const JUMP = 240;
const DESCRIPTION = 'An unchanged listing';

interface SeedOptions {
  name?: string;
  primaryAppId?: string | null;
  days?: number;
  newestDaysAgo?: number;
}

class RatingCountRegistry {
  ratingCount = NEWEST_COUNT + JUMP;

  get(store: Store): StoreProvider {
    return {
      store,
      getApp: (storeAppId: string): Promise<NormalizedApp> =>
        Promise.resolve({
          store,
          storeAppId,
          title: 'Rival',
          description: DESCRIPTION,
          raw: {},
          searchable: true,
          ratingAvg: 4.6,
          ratingCount: this.ratingCount,
        }),
      search: () => Promise.resolve([]),
      suggest: () => Promise.resolve([]),
      similar: () => Promise.resolve([]),
      topCharts: () => Promise.resolve([]),
      reviews: () => Promise.resolve([]),
      availability: () => Promise.resolve([]),
      developerApps: () => Promise.resolve([]),
    };
  }
}

describe('competitor rating jump alert (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let capture: ListingCaptureService;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  const registry = new RatingCountRegistry();

  beforeAll(async () => {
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
    capture = app.get(ListingCaptureService);
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    registry.ratingCount = NEWEST_COUNT + JUMP;
    jest.restoreAllMocks();
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "AlertEvent", "Webhook" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seedApp = ({
    name = 'Own',
    primaryAppId = null,
    days = FULL_HISTORY_DAYS,
    newestDaysAgo = 1,
  }: SeedOptions = {}) => {
    const now = Date.now();
    return prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: `${name}-store`,
        country: 'us',
        name,
        isCompetitor: primaryAppId !== null,
        primaryAppId,
        snapshots: {
          create: Array.from({ length: days }, (_, index) => ({
            title: name,
            description: DESCRIPTION,
            raw: {},
            ratingAvg: 4.6,
            ratingCount: NEWEST_COUNT - index * USUAL_GAIN,
            capturedAt: new Date(now - (newestDaysAgo + index) * DAY_MS),
          })),
        },
      },
    });
  };

  const seedRival = async (
    options: Omit<SeedOptions, 'name' | 'primaryAppId'> = {},
  ) => {
    const own = await seedApp();
    const rival = await seedApp({
      ...options,
      name: 'Rival',
      primaryAppId: own.id,
    });
    return { own, rival };
  };

  const refresh = (appId: string) =>
    asWorkspace(app, () => capture.refreshListing(appId));

  const jumps = () =>
    prisma.alertEvent.findMany({ where: { event: 'competitor.rating_spike' } });

  const subscribe = async (event: WebhookEvent): Promise<WebhookItem> =>
    (
      await api
        .post('/webhooks')
        .send({ url: `https://hooks.example.com/${event}`, events: [event] })
        .expect(201)
    ).body as WebhookItem;

  const queuedFor = async (webhookId: string) =>
    (
      await app
        .get<Queue<DeliverAlertPayload>>(getQueueToken(QUEUES.ALERTS), {
          strict: false,
        })
        .getJobs(['wait', 'paused', 'delayed', 'waiting-children'])
    ).filter((job) => job.data.webhookId === webhookId);

  it('reports a jump alone and agrees with the card and the feed', async () => {
    const { own, rival } = await seedRival();
    const listening = await subscribe('competitor.rating_spike');
    const other = await subscribe('metadata.changed');
    const today = new Date().toISOString().slice(0, 10);

    await refresh(rival.id);

    const recorded = await jumps();
    expect(recorded).toHaveLength(1);
    expect(recorded[0].dedupeKey).toBe(
      `competitor.rating_spike:${rival.id}:${today}`,
    );
    expect(recorded[0].payload).toMatchObject({
      date: today,
      added: JUMP,
      usual: USUAL_GAIN,
    });

    const card = (
      await api.get(`/apps/${own.id}/competitors/since-yesterday`).expect(200)
    ).body as CompetitorsSinceYesterday;
    expect(card.moves).toContainEqual(
      expect.objectContaining({
        kind: 'ratingSpike',
        added: JUMP,
        usual: USUAL_GAIN,
      }),
    );

    const feed = (
      await api.get('/alerts/events?type=competitor.rating_spike').expect(200)
    ).body as AlertEventList;
    expect(feed.events).toHaveLength(1);
    expect(feed.events[0]).toMatchObject({
      appId: rival.id,
      primaryAppId: own.id,
      country: 'us',
    });

    await api.post('/alerts/flush').expect(201);

    const [job] = await queuedFor(listening.id);
    const batch = job.data.payload as AlertBatchPayload;
    expect(batch).toMatchObject({
      scope: 'competitors',
      totals: { events: 1, apps: 1 },
    });
    expect((await formatBatchEmail(batch)).text).toContain('Rating jumps');
    expect(await queuedFor(other.id)).toEqual([]);
  });

  it('keeps the first jump of the day', async () => {
    const { rival } = await seedRival();

    await refresh(rival.id);
    registry.ratingCount += 500;
    await refresh(rival.id);

    const recorded = await jumps();
    expect(recorded).toHaveLength(1);
    expect(recorded[0].payload).toMatchObject({ added: JUMP });
  });

  it.each([
    ['yesterday was missed', { newestDaysAgo: 2 }, JUMP],
    ['the competitor has thirteen gains', { days: 14 }, JUMP],
    ['the gain is under three times the usual', {}, 89],
  ])('raises nothing when %s', async (_case, history, added) => {
    const { rival } = await seedRival(history);
    registry.ratingCount = NEWEST_COUNT + added;

    await refresh(rival.id);

    expect(await jumps()).toEqual([]);
  });

  it('raises a jump with fourteen gains and none for the own app', async () => {
    const { own, rival } = await seedRival({ days: 15 });

    await refresh(own.id);
    expect(await jumps()).toEqual([]);

    await refresh(rival.id);
    expect(await jumps()).toHaveLength(1);
  });

  it('sends one instant message per jump', async () => {
    const config = app.get(ConfigService);
    const read: (key: string) => unknown = config.get.bind(config);
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string): unknown =>
        key === 'ALERT_DELIVERY' ? 'instant' : read(key),
      );
    const { rival } = await seedRival();
    const listening = await subscribe('competitor.rating_spike');

    await refresh(rival.id);
    await refresh(rival.id);
    await app.get(InstantAlertRelay).relayEveryWorkspace();

    const jobs = await queuedFor(listening.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].data.payload).toMatchObject({
      event: 'competitor.rating_spike',
      added: JUMP,
    });
  });
});
