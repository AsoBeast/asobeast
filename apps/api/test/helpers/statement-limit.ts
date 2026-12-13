import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Client } from 'pg';
import { ApiErrorEnvelope } from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { DEFAULT_WORKSPACE_ID } from '../../src/common/tenancy/default-workspace';
import { pauseQueues } from '../obliterate-queues';
import { ownerAgent, useCookies } from './session';
import { testDb } from './test-db';

const LIMIT_VARIABLE = 'REQUEST_STATEMENT_TIMEOUT_MS';

export interface StatementLimitStack {
  app: INestApplication<App>;
  prisma: PrismaClient;
  agent: ReturnType<typeof request.agent>;
  appId: string;
  close: () => Promise<void>;
}

function setLimit(limitMs: string | undefined): void {
  if (limitMs === undefined) delete process.env[LIMIT_VARIABLE];
  else process.env[LIMIT_VARIABLE] = limitMs;
}

async function seedTrackedApp(prisma: PrismaClient): Promise<string> {
  await prisma.workspace.upsert({
    where: { id: DEFAULT_WORKSPACE_ID },
    update: {},
    create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
  });
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "App", "Keyword", "User" RESTART IDENTITY CASCADE',
  );
  const { id: appId } = await prisma.app.create({
    data: {
      workspaceId: DEFAULT_WORKSPACE_ID,
      store: 'APP_STORE',
      storeAppId: '284882215',
      country: 'us',
      name: 'Held Listing',
    },
  });
  const keyword = await prisma.keyword.create({
    data: { text: 'slow plan', store: 'APP_STORE', country: 'us' },
  });
  await prisma.trackedKeyword.create({
    data: { appId, keywordId: keyword.id, source: 'MANUAL' },
  });
  return appId;
}

export async function startStatementLimitStack(
  limitMs: number | undefined,
): Promise<StatementLimitStack> {
  const previousLimit = process.env[LIMIT_VARIABLE];
  setLimit(limitMs === undefined ? undefined : String(limitMs));
  const { AppModule } = await import('../../src/app.module');
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app: INestApplication<App> = moduleFixture.createNestApplication<App>();
  useCookies(app);
  await app.init();
  await pauseQueues(app);
  const prisma = testDb();
  const appId = await seedTrackedApp(prisma);
  const agent = await ownerAgent(app);
  return {
    app,
    prisma,
    agent,
    appId,
    close: async () => {
      setLimit(previousLimit);
      await prisma.$disconnect();
      await app.close();
    },
  };
}

export async function holdTable(table: string): Promise<Client> {
  const holder = new Client({ connectionString: process.env.DATABASE_URL });
  await holder.connect();
  await holder.query('BEGIN');
  await holder.query(`LOCK TABLE "${table}" IN ACCESS EXCLUSIVE MODE`);
  return holder;
}

export async function release(holder: Client): Promise<void> {
  await holder.query('ROLLBACK');
  await holder.end();
}

export async function backendsWaitingOn(
  holder: Client,
  table: string,
): Promise<number> {
  const { rows } = await holder.query<{ waiting: number }>(
    `SELECT count(*)::int AS waiting FROM pg_stat_activity
     WHERE pid <> pg_backend_pid() AND datname = current_database()
       AND state = 'active' AND wait_event_type = 'Lock'
       AND query LIKE $1`,
    [`%"${table}"%`],
  );
  return rows[0].waiting;
}

export function within(test: request.Test, deadlineMs: number): request.Test {
  return test.timeout({ response: deadlineMs, deadline: deadlineMs });
}

export function expectStatementRefusal(response: request.Response): void {
  const body = response.body as ApiErrorEnvelope;
  expect(response.status).toBe(503);
  expect(body.message).toMatch(/took too long/);
  expect(body.retryAfterSeconds).toBeGreaterThan(0);
  expect(response.headers['retry-after']).toBe(String(body.retryAfterSeconds));
}
