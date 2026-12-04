import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import { LOCALE_HEADER, type AlertEventList } from '@asobeast/shared';
import request, { type Response } from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { outboxRows } from '../src/alerts/outbox-rows';
import { firstRanking } from '../src/alerts/rank-events.fixture';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { seedApiToken, seedWorkspace } from './helpers/api-tokens';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const EVENTS = '/alerts/events';
const ENGLISH =
  'My App ranks for "habit tracker" in US for the first time, at #37';

describe('Locale negotiation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let session: Awaited<ReturnType<typeof ownerAgent>>;
  let token: string;

  const seedFirstRanking = async (): Promise<void> => {
    const primary = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: 'locale-primary',
        country: 'us',
        name: 'My App',
      },
    });
    const payload = firstRanking();
    const [row] = outboxRows({
      ...payload,
      app: { ...payload.app, id: primary.id },
    });
    await prisma.alertEvent.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        event: row.event,
        appId: row.appId,
        keywordId: row.keywordId,
        dedupeKey: row.dedupeKey,
        payload: row.payload as unknown as Prisma.InputJsonValue,
      },
    });
  };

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
    await seedWorkspace(prisma, DEFAULT_WORKSPACE_ID, 'Default');
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword", "AlertEvent" RESTART IDENTITY CASCADE',
    );
    session = await ownerAgent(app);
    token = await seedApiToken(prisma, {
      seed: 'locale',
      email: 'locale@example.com',
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'member',
    });
    await seedFirstRanking();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const sentenceIn = (response: Response): string =>
    (response.body as AlertEventList).events[0].sentence;

  const expectPlainEnglish = (response: Response): void => {
    expect(sentenceIn(response)).toBe(ENGLISH);
    expect(response.headers).not.toHaveProperty('content-language');
    expect(response.headers).not.toHaveProperty('cache-control');
  };

  it('answers the same English bytes to every client that asks for no locale', async () => {
    const plain = await session.get(EVENTS).expect(200);
    const browser = await session
      .get(EVENTS)
      .set('Accept-Language', 'zh-CN,zh;q=0.9')
      .expect(200);
    const script = await request(app.getHttpServer())
      .get(EVENTS)
      .set('Authorization', `Bearer ${token}`)
      .set(LOCALE_HEADER, 'en-XA')
      .expect(200);

    for (const response of [plain, browser, script]) {
      expectPlainEnglish(response);
      expect(response.text).toBe(plain.text);
    }
  });

  it('keeps English for a locale nobody released', async () => {
    const response = await session
      .get(EVENTS)
      .set(LOCALE_HEADER, 'zh-CN')
      .expect(200);

    expectPlainEnglish(response);
  });

  it('words the sentence in the locale a session asks for', async () => {
    const response = await session
      .get(EVENTS)
      .set(LOCALE_HEADER, 'en-XA')
      .expect(200);

    expect(sentenceIn(response)).toMatch(/^\[My App .* #37 one two t\]$/);
    expect(response.headers).toMatchObject({
      'content-language': 'en-XA',
      'cache-control': 'private',
    });
  });
});
