import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { utcDayOf, type AlertEventList } from '@asobeast/shared';
import { Queue } from 'bullmq';
import { App } from 'supertest/types';
import { AlertsModule } from '../src/alerts/alerts.module';
import { InstantAlertRelay } from '../src/alerts/instant-alert-relay';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { DeliverAlertPayload, JOBS, QUEUES } from '../src/jobs/jobs.types';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import {
  ACTION_DAY,
  generateActionsAt,
  seedUncoveredApp,
  seedUncoveredKeyword,
} from './helpers/action-seed';
import {
  clearAlertInsertFault,
  failFirstAlertInsert,
} from './helpers/alert-insert-fault';
import { NO_STORE_REGISTRY } from './helpers/no-store-registry';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, pauseQueues } from './obliterate-queues';

describe('action alert durability (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(NO_STORE_REGISTRY)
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
    jest.restoreAllMocks();
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AlertEvent", "Webhook" RESTART IDENTITY CASCADE',
    );
    await alertsQueue().obliterate({ force: true });
    await alertsQueue().pause();
    await seedUncoveredKeyword(prisma);
  });

  afterEach(() => clearAlertInsertFault(prisma));

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const alertsQueue = () =>
    app
      .select(AlertsModule)
      .get<Queue<DeliverAlertPayload>>(getQueueToken(QUEUES.ALERTS));

  const configured = (overrides: Record<string, unknown>) => {
    const config = app.get(ConfigService);
    const read: (key: string) => unknown = config.get.bind(config);
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string): unknown =>
        key in overrides ? overrides[key] : read(key),
      );
  };

  const alerts = () =>
    prisma.alertEvent.findMany({
      where: { event: 'action.opened' },
      orderBy: { createdAt: 'asc' },
      include: { relay: true },
    });

  const actions = () => prisma.actionItem.findMany();

  const runActions = () => generateActionsAt(app, ACTION_DAY(0));

  it('keeps the alert of an action when the run stops right after saving it', async () => {
    await runActions();

    const [action] = await actions();
    const recorded = await alerts();
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      dedupeKey: `action.opened~${action.id}`,
      appId: action.appId,
      keywordId: action.keywordId,
      flushedAt: null,
      flushId: null,
      relay: null,
      payload: {
        event: 'action.opened',
        app: { id: action.appId, iconUrl: null },
        action: { id: action.id, reopened: false },
      },
    });
  });

  it('saves neither when the database goes away during the alert, and both on the next run', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await failFirstAlertInsert(prisma, 'disconnect');

    await expect(runActions()).rejects.toThrow(/connection/i);
    expect({
      actions: (await actions()).length,
      alerts: (await alerts()).length,
    }).toEqual({ actions: 0, alerts: 0 });

    await runActions();
    expect(await actions()).toHaveLength(1);
    expect(await alerts()).toHaveLength(1);
  });

  it('keeps the action when only its alert is refused', async () => {
    const error = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    await failFirstAlertInsert(prisma);

    await expect(runActions()).resolves.toMatchObject({ opened: 1 });

    expect(await actions()).toHaveLength(1);
    expect(await alerts()).toEqual([]);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('was not recorded'),
      expect.any(Error),
    );
  });

  it('keeps the alerts of the other apps when the alert of one is refused', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await seedUncoveredApp(prisma, '222', 'receipt scanner');
    await failFirstAlertInsert(prisma);

    await expect(runActions()).resolves.toMatchObject({ opened: 2 });

    expect(await actions()).toHaveLength(2);
    expect(await alerts()).toHaveLength(1);
  });

  it('shows the alert in the feed of a workspace without a channel', async () => {
    await runActions();

    const { events } = (await api.get('/alerts/events').expect(200))
      .body as AlertEventList;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event: 'action.opened' });
  });

  it('records one alert when a later run finds the action still open', async () => {
    await runActions();
    await runActions();

    expect(await alerts()).toHaveLength(1);
  });

  it('records one alert when two runs open the action at once', async () => {
    await Promise.all([runActions(), runActions()]);

    expect(await actions()).toHaveLength(1);
    expect(await alerts()).toHaveLength(1);
  });

  it('records a second alert when an action opened that day comes back', async () => {
    await runActions();
    const [{ id }] = await actions();
    await prisma.actionItem.update({
      where: { id },
      data: {
        status: 'RESOLVED',
        lastSeenAt: ACTION_DAY(1),
        resolvedAt: ACTION_DAY(2),
      },
    });

    await runActions();

    const recorded = await alerts();
    expect(recorded.map(({ dedupeKey }) => dedupeKey)).toEqual([
      `action.opened~${id}`,
      `action.opened~${id}~${utcDayOf(ACTION_DAY(0))}`,
    ]);
    expect(recorded[1].payload).toMatchObject({ action: { reopened: true } });
  });

  it('records no alert below the lowest priority that fires one', async () => {
    configured({ ALERT_ACTIONS_MIN_PRIORITY: 'critical' });

    await runActions();

    expect(await actions()).toMatchObject([{ priority: 'high' }]);
    expect(await alerts()).toEqual([]);
  });

  it('delivers an instant alert once through the relay', async () => {
    configured({ ALERT_DELIVERY: 'instant' });
    const webhook = await prisma.webhook.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        url: 'https://hooks.example.com/actions',
        events: ['action.opened'],
      },
    });

    await runActions();
    const [recorded] = await alerts();
    expect(recorded.flushedAt).not.toBeNull();
    expect(recorded.relay).not.toBeNull();

    await app.get(InstantAlertRelay).relayEveryWorkspace();
    await app.get(InstantAlertRelay).relayEveryWorkspace();

    const jobs = await alertsQueue().getJobs(['wait', 'delayed']);
    const deliveries = jobs.filter(({ name }) => name === JOBS.DELIVER_ALERT);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].data).toMatchObject({
      webhookId: webhook.id,
      payload: recorded.payload,
    });
    expect((await alerts())[0].relay).toBeNull();
  });
});
