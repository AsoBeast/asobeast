import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import type { AiSettingsState, AiSettingsTestResult } from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureAdminSurfaces } from '../src/admin-surfaces';
import { AppModule } from '../src/app.module';
import { SecretBox } from '../src/common/crypto/secret-box';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { validateEnv, type Env } from '../src/config/env';
import { configureSecurityHeaders } from '../src/security-headers';
import { SECRET_BOX } from '../src/store-connect/secret-box.provider';
import {
  seedApiToken,
  seedWorkspace,
  truncateUsers,
} from './helpers/api-tokens';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { clearRateLimitCounters, obliterateQueues } from './obliterate-queues';

const TENANT_WORKSPACE = 'ws_ai_tenant';
const ENCRYPTION_KEY = randomBytes(32);

interface BootOptions {
  env?: Partial<Record<keyof Env, string>>;
  box?: SecretBox | null;
}

const bootApp = async (
  options: BootOptions = {},
): Promise<INestApplication<App>> => {
  const raw: Record<string, unknown> = {
    ...process.env,
    OPENAI_API_KEY: undefined,
    OPENAI_BASE_URL: undefined,
    AI_MODEL: undefined,
    ...options.env,
  };
  const parsed = validateEnv(raw);
  const config = {
    get: <K extends keyof Env>(key: K) => parsed[key],
  };
  const box =
    options.box === undefined ? new SecretBox(ENCRYPTION_KEY) : options.box;

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(ConfigService)
    .useValue(config)
    .overrideProvider(SECRET_BOX)
    .useValue(box)
    .compile();

  const app: INestApplication<App> = moduleFixture.createNestApplication();
  useCookies(app);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  configureSecurityHeaders(app);
  configureAdminSurfaces(app);
  await app.init();
  return app;
};

describe('Admin AI settings (e2e)', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await prisma.aiSettings.deleteMany();
    await prisma.aiCall.deleteMany();
    await truncateUsers(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('guards /admin/ai for operators and requires a signed-in session', async () => {
    const app = await bootApp();
    try {
      const owner = await ownerAgent(app);
      await seedWorkspace(prisma, TENANT_WORKSPACE, 'Tenant');
      const tenantOwner = await seedApiToken(prisma, {
        seed: 'ai-tenant-owner',
        email: 'ai-owner@tenant.example.com',
        workspaceId: TENANT_WORKSPACE,
        role: 'owner',
      });
      const operatorToken = await seedApiToken(prisma, {
        seed: 'ai-operator-tok',
        email: 'ai-operator@tokens.example.com',
        workspaceId: DEFAULT_WORKSPACE_ID,
        role: 'owner',
        scope: 'write',
      });

      await request(app.getHttpServer()).get('/admin/ai').expect(404);
      await request(app.getHttpServer())
        .get('/admin/ai')
        .set('Authorization', `Bearer ${tenantOwner}`)
        .expect(404);
      await request(app.getHttpServer())
        .get('/admin/ai')
        .set('Authorization', `Bearer ${operatorToken}`)
        .expect(403);

      const state = await owner.get('/admin/ai').expect(200);
      expect(state.body as AiSettingsState).toMatchObject({
        provider: 'openai',
        apiKeySet: false,
        configured: false,
        lockedByEnv: false,
        encryptionAvailable: true,
      });
    } finally {
      await clearRateLimitCounters(app);
      await obliterateQueues(app);
      await app.close();
    }
  });

  it('seals keys, clears key on baseUrl change, validates URLs, and keeps test uncharged', async () => {
    const app = await bootApp();
    try {
      const owner = await ownerAgent(app);

      const saved = await owner
        .put('/admin/ai')
        .send({
          provider: 'openai',
          apiKey: 'sk-e2e-secret',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o-mini',
        })
        .expect(200);

      expect(saved.body as AiSettingsState).toMatchObject({
        provider: 'openai',
        apiKeySet: true,
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        configured: true,
      });
      expect(JSON.stringify(saved.body)).not.toContain('sk-e2e-secret');

      const stored = await prisma.aiSettings.findUnique({
        where: { id: 'default' },
      });
      expect(stored?.apiKeyCiphertext).toMatch(/^v1\./);
      expect(stored?.apiKeyCiphertext).not.toContain('sk-e2e-secret');

      await owner
        .put('/admin/ai')
        .send({ baseUrl: 'https://user:pass@example.com/v1' })
        .expect(400);

      const changed = await owner
        .put('/admin/ai')
        .send({ baseUrl: 'http://host.docker.internal:11434/v1' })
        .expect(200);

      expect(changed.body as AiSettingsState).toMatchObject({
        provider: 'compatible',
        apiKeySet: false,
        baseUrl: 'http://host.docker.internal:11434/v1',
        configured: false,
      });

      const tested = await owner.post('/admin/ai/test').expect(201);
      expect(tested.body as AiSettingsTestResult).toEqual({
        ok: false,
        provider: null,
        model: null,
        error: 'AI is not configured.',
      });
      expect(await prisma.aiCall.count()).toBe(0);
    } finally {
      await clearRateLimitCounters(app);
      await obliterateQueues(app);
      await app.close();
    }
  });

  it('locks saves when AI_MODEL is set in env', async () => {
    const app = await bootApp({ env: { AI_MODEL: 'gpt-4o' } });
    try {
      const owner = await ownerAgent(app);
      const state = await owner.get('/admin/ai').expect(200);
      expect((state.body as AiSettingsState).lockedByEnv).toBe(true);
      await owner.put('/admin/ai').send({ model: 'gpt-4.1' }).expect(409);
    } finally {
      await clearRateLimitCounters(app);
      await obliterateQueues(app);
      await app.close();
    }
  });

  it('refuses saves when STORE_CONNECT_ENCRYPTION_KEY is missing', async () => {
    const app = await bootApp({ box: null });
    try {
      const owner = await ownerAgent(app);
      const state = await owner.get('/admin/ai').expect(200);
      expect((state.body as AiSettingsState).encryptionAvailable).toBe(false);
      await owner.put('/admin/ai').send({ apiKey: 'sk-nope' }).expect(409);
    } finally {
      await clearRateLimitCounters(app);
      await obliterateQueues(app);
      await app.close();
    }
  });
});
