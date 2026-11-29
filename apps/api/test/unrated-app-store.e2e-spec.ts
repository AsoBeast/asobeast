import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { AppAuditResult } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { APP_STORE_LIB } from '../src/store-providers/app-store.lib';
import { obliterateQueues, pauseQueues } from './obliterate-queues';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';

const UNRATED_ID = 6769630751;

const storeCallRefused = () =>
  Promise.reject(new Error('unexpected store call'));

const unratedAppStore = {
  app: () =>
    Promise.resolve({
      id: UNRATED_ID,
      trackId: UNRATED_ID,
      title: 'Unrated Fixture',
      description: 'A new app nobody has rated yet.',
      score: 0,
      reviews: 0,
      price: 0,
      version: '1.0',
      supportedDevices: ['iPhone15-iPhone15'],
    }),
  page: () => Promise.resolve('<h1>Unrated Fixture</h1>'),
  search: storeCallRefused,
  suggest: storeCallRefused,
  list: storeCallRefused,
  reviews: storeCallRefused,
  developer: storeCallRefused,
};

describe('an app store app nobody has rated (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let appId: string;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(APP_STORE_LIB)
      .useValue(unratedAppStore)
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
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    api = await ownerAgent(app);
    const imported = await api
      .post('/apps')
      .send({ url: `https://apps.apple.com/vn/app/id${UNRATED_ID}` });
    expect(imported.status).toBe(201);
    appId = (imported.body as { id: string }).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('answers no average for an app store app nobody has rated', async () => {
    const res = await api.get(`/apps/${appId}`).expect(200);

    expect(res.body).toMatchObject({
      latestSnapshot: { ratingAvg: null, ratingCount: 0 },
    });
  });

  it('takes the no ratings path of the audit', async () => {
    const res = await api.get(`/apps/${appId}/audit`).expect(200);
    const checks = (res.body as AppAuditResult).factors.flatMap(
      (factor) => factor.checks,
    );

    expect(
      checks.find((check) => check.id === 'ratings-average'),
    ).toMatchObject({ score: null, detail: 'No ratings yet.' });
  });
});
