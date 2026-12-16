import './helpers/enable-ai-cap';
import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { aiCompletion } from '../src/ai/ai-completion.fixture';
import { stubAiClient } from '../src/ai/ai-client.fixture';
import {
  AiCompletion,
  AiStructuredRequest,
  AI_CLIENT_RESOLVER,
} from '../src/ai/openai.client';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import {
  ACTION_DAY,
  generateActionsAt,
  seedUncoveredKeyword,
} from './helpers/action-seed';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const USAGE = { inputTokens: 900, cachedInputTokens: 0, outputTokens: 120 };

const structured = jest.fn<Promise<AiCompletion>, [AiStructuredRequest]>();
const fakeAiClient = stubAiClient(structured);

describe('Monthly AI allowance on a capped self hosted instance (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let actionId: string;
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
      .overrideProvider(AI_CLIENT_RESOLVER)
      .useValue(() => fakeAiClient)
      .overrideProvider(StoreProviderRegistry)
      .useValue({
        get: () => {
          throw new Error('this suite must never touch a store');
        },
      })
      .compile();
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
    structured.mockReset();
    structured.mockResolvedValue(
      aiCompletion({ explanation: 'Your title is missing it.' }, USAGE),
    );
    await prisma.aiCall.deleteMany();
    ({ appId } = await seedUncoveredKeyword(prisma));
    await generateActionsAt(app, ACTION_DAY(0));
    ({ id: actionId } = await prisma.actionItem.findFirstOrThrow({
      select: { id: true },
    }));
  });

  afterAll(async () => {
    await prisma.aiCall.deleteMany();
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('refuses the second call with no plan to upgrade to', async () => {
    await api.post(`/actions/${actionId}/explain`).expect(200);

    const refused = await api.post(`/actions/${actionId}/explain`).expect(429);

    expect(refused.body).toMatchObject({
      aiAllowance: { plan: 'free', limit: 1, used: 1, upgradeTo: null },
    });
    expect(structured).toHaveBeenCalledTimes(1);
  });

  it('refuses a review reply draft once the allowance is spent', async () => {
    const review = await prisma.review.create({
      data: { appId, reviewId: 'r1', score: 1, text: 'Broken' },
    });
    await api.post(`/actions/${actionId}/explain`).expect(200);

    const refused = await api
      .post(`/apps/${appId}/reviews/${review.id}/reply/draft`)
      .send({})
      .expect(429);

    expect(refused.body).toMatchObject({ aiAllowance: { limit: 1, used: 1 } });
    expect(refused.headers['retry-after']).toBeDefined();
    await expect(prisma.reviewReply.count()).resolves.toBe(0);
    expect(structured).toHaveBeenCalledTimes(1);
  });
});
