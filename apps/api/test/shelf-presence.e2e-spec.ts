import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { ShelfPresence } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  addDays,
  toDateKey,
  utcToday,
} from '../src/analytics/analytics.support';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';

const D0 = addDays(utcToday(), -1);
const D0_KEY = toDateKey(D0);

const at = (date: Date, time: string): Date =>
  new Date(`${toDateKey(date)}T${time}`);

describe('CompetitorsController shelf presence (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await settleBootRegistration(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "ShelfEntry" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seedApp = (
    storeAppId: string,
    name: string,
    options: Partial<{
      store: Store;
      isCompetitor: boolean;
      primaryAppId: string;
      delistedAt: Date;
    }> = {},
  ) =>
    prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: options.store ?? Store.APP_STORE,
        storeAppId,
        country: 'us',
        name,
        isCompetitor: options.isCompetitor ?? false,
        primaryAppId: options.primaryAppId,
        delistedAt: options.delistedAt,
      },
    });

  const seedHome = (
    appId: string,
    capturedAt: Date,
    shelfItemCount: number | null,
  ) =>
    prisma.appSnapshot.create({
      data: {
        appId,
        title: 'Rival listing',
        description: 'desc',
        raw: {},
        capturedAt,
        shelfItemCount,
      },
    });

  const seedMarket = (appId: string, country: string, capturedAt: Date) =>
    prisma.appSnapshot.create({
      data: {
        appId,
        title: 'Rival listing',
        description: 'desc',
        raw: {},
        country,
        capturedAt,
        shelfItemCount: 9,
      },
    });

  const seedShelfRow = (
    hostStoreAppId: string,
    date: Date,
    position: number,
    listedStoreAppId = '111',
  ) =>
    prisma.shelfEntry.create({
      data: {
        store: Store.APP_STORE,
        hostStoreAppId,
        country: 'us',
        date: at(date, '00:00:00.000Z'),
        position,
        shelf: 'similarItems',
        listedStoreAppId,
        title: 'Habit Tracker',
        developer: 'Habit Ltd',
        iconUrl: 'https://example.com/icon.png',
        capturedAt: at(date, '12:00:00.000Z'),
      },
    });

  const seed = async (): Promise<string> => {
    const primary = await seedApp('111', 'Habit Tracker');
    const listsYou = await seedApp('222', 'Alpha Lists', {
      isCompetitor: true,
      primaryAppId: primary.id,
    });
    const emptyShelf = await seedApp('333', 'Beta Empty', {
      isCompetitor: true,
      primaryAppId: primary.id,
    });
    const unread = await seedApp('444', 'Gamma Unread', {
      isCompetitor: true,
      primaryAppId: primary.id,
    });
    const droppedYou = await seedApp('555', 'Delta Gone', {
      isCompetitor: true,
      primaryAppId: primary.id,
    });
    const newerMarket = await seedApp('666', 'Eps Market', {
      isCompetitor: true,
      primaryAppId: primary.id,
    });
    await seedApp('777', 'Zeta Delisted', {
      isCompetitor: true,
      primaryAppId: primary.id,
      delistedAt: at(D0, '00:00:00.000Z'),
    });
    await seedApp('com.play.rival', 'Play Rival', {
      store: Store.GOOGLE_PLAY,
      isCompetitor: true,
      primaryAppId: primary.id,
    });

    await seedHome(listsYou.id, at(D0, '12:00:00.000Z'), 3);
    await seedHome(emptyShelf.id, at(D0, '12:00:00.000Z'), 0);
    await seedHome(unread.id, at(D0, '12:00:00.000Z'), null);
    await seedHome(droppedYou.id, at(D0, '12:00:00.000Z'), 1);
    await seedHome(newerMarket.id, at(addDays(D0, -1), '12:00:00.000Z'), 2);
    await seedMarket(newerMarket.id, 'gb', at(D0, '13:00:00.000Z'));

    await seedShelfRow('222', D0, 1, '999');
    await seedShelfRow('222', D0, 2);
    await seedShelfRow('555', addDays(D0, -7), 1);
    await seedShelfRow('666', addDays(D0, -1), 1);

    return primary.id;
  };

  it('answers the competitors pages that list the app from stored rows', async () => {
    const primaryId = await seed();

    const response = await api
      .get(`/apps/${primaryId}/competitors/shelf-presence`)
      .expect(200);

    const presence = response.body as ShelfPresence;
    expect(presence.appId).toBe(primaryId);
    expect(presence.country).toBe('us');
    expect(presence.pagesRead).toBe(4);
    expect(presence.onPages).toBe(2);
    expect(presence.asOf).toBe(D0_KEY);
    expect(presence.pages).toHaveLength(5);
    expect(presence.pages.map((page) => page.storeAppId)).toEqual([
      '666',
      '222',
      '333',
      '555',
      '444',
    ]);
    expect(presence.pages[0]).toMatchObject({
      storeAppId: '666',
      capturedOn: toDateKey(addDays(D0, -1)),
      shelfSize: 2,
      position: 1,
      firstSeenOn: toDateKey(addDays(D0, -1)),
      lastSeenOn: toDateKey(addDays(D0, -1)),
    });
    expect(presence.pages[1]).toMatchObject({
      storeAppId: '222',
      capturedOn: D0_KEY,
      shelfSize: 3,
      position: 2,
      firstSeenOn: D0_KEY,
      lastSeenOn: D0_KEY,
      iconUrl: null,
    });
    expect(presence.pages[2]).toMatchObject({
      storeAppId: '333',
      capturedOn: D0_KEY,
      shelfSize: 0,
      position: null,
      firstSeenOn: null,
      lastSeenOn: null,
    });
    expect(presence.pages[3]).toMatchObject({
      storeAppId: '555',
      capturedOn: D0_KEY,
      shelfSize: 1,
      position: null,
      firstSeenOn: toDateKey(addDays(D0, -7)),
      lastSeenOn: toDateKey(addDays(D0, -7)),
    });
    expect(presence.pages[4]).toMatchObject({
      storeAppId: '444',
      capturedOn: null,
      shelfSize: null,
      position: null,
      firstSeenOn: null,
      lastSeenOn: null,
    });
    for (const page of presence.pages) {
      const row = await prisma.app.findFirstOrThrow({
        where: { id: page.appId },
      });
      expect(row.primaryAppId).toBe(primaryId);
    }
  });

  it('answers an empty report for an app without competitors', async () => {
    const primary = await seedApp('111', 'Habit Tracker');

    const response = await api
      .get(`/apps/${primary.id}/competitors/shelf-presence`)
      .expect(200);

    expect(response.body).toEqual({
      appId: primary.id,
      country: 'us',
      asOf: null,
      pagesRead: 0,
      onPages: 0,
      pages: [],
    });
  });

  it('answers 404 for an unknown app', async () => {
    await seed();
    await api.get('/apps/unknown/competitors/shelf-presence').expect(404);
  });

  it('answers 400 for a Google Play app', async () => {
    const play = await seedApp('com.play.app', 'Play App', {
      store: Store.GOOGLE_PLAY,
    });

    await api.get(`/apps/${play.id}/competitors/shelf-presence`).expect(400);
  });

  it('keys the report on the UTC day of the home capture', async () => {
    const primary = await seedApp('111', 'Habit Tracker');
    const listsYou = await seedApp('222', 'Alpha Lists', {
      isCompetitor: true,
      primaryAppId: primary.id,
    });
    await seedHome(listsYou.id, at(utcToday(), '23:59:00.000Z'), 1);
    await seedShelfRow('222', utcToday(), 1);

    const response = await api
      .get(`/apps/${primary.id}/competitors/shelf-presence`)
      .expect(200);

    expect(response.body).toMatchObject({
      pagesRead: 1,
      onPages: 1,
      asOf: toDateKey(utcToday()),
      pages: [
        {
          storeAppId: '222',
          capturedOn: toDateKey(utcToday()),
          position: 1,
        },
      ],
    });
  });

  it('spans the first and the last day a page listed the app across a gap', async () => {
    const primary = await seedApp('111', 'Habit Tracker');
    const returnsYou = await seedApp('222', 'Alpha Returns', {
      isCompetitor: true,
      primaryAppId: primary.id,
    });
    await seedHome(returnsYou.id, at(D0, '12:00:00.000Z'), 2);
    await seedShelfRow('222', addDays(D0, -10), 4);
    await seedShelfRow('222', D0, 1);

    const response = await api
      .get(`/apps/${primary.id}/competitors/shelf-presence`)
      .expect(200);

    expect(response.body).toMatchObject({
      pagesRead: 1,
      onPages: 1,
      pages: [
        {
          storeAppId: '222',
          position: 1,
          firstSeenOn: toDateKey(addDays(D0, -10)),
          lastSeenOn: D0_KEY,
        },
      ],
    });
  });
});
