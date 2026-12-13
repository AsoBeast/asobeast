import './helpers/enable-auth';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Client } from 'pg';
import { ApiErrorEnvelope } from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { PrismaService } from '../src/prisma/prisma.service';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { pauseQueues } from './obliterate-queues';

const STATEMENT_LIMIT_MS = 1_000;
const ANSWER_DEADLINE_MS = STATEMENT_LIMIT_MS + 4_000;
const BACKGROUND_WAIT_MS = STATEMENT_LIMIT_MS * 3;

async function holdTable(table: string): Promise<Client> {
  const holder = new Client({ connectionString: process.env.DATABASE_URL });
  await holder.connect();
  await holder.query('BEGIN');
  await holder.query(`LOCK TABLE "${table}" IN ACCESS EXCLUSIVE MODE`);
  return holder;
}

async function release(holder: Client): Promise<void> {
  await holder.query('ROLLBACK');
  await holder.end();
}

async function backendsWaitingOn(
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

function within(test: request.Test): request.Test {
  return test.timeout({
    response: ANSWER_DEADLINE_MS,
    deadline: ANSWER_DEADLINE_MS,
  });
}

function expectStatementRefusal(response: request.Response): void {
  const body = response.body as ApiErrorEnvelope;
  expect(response.status).toBe(503);
  expect(body.message).toMatch(/took too long/);
  expect(body.retryAfterSeconds).toBeGreaterThan(0);
  expect(response.headers['retry-after']).toBe(String(body.retryAfterSeconds));
}

describe('Request statement timeout (e2e)', () => {
  const previousLimit = process.env.REQUEST_STATEMENT_TIMEOUT_MS;
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let agent: ReturnType<typeof request.agent>;
  let appId: string;

  beforeAll(async () => {
    process.env.REQUEST_STATEMENT_TIMEOUT_MS = String(STATEMENT_LIMIT_MS);
    const { AppModule } = await import('../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication<App>();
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
      'TRUNCATE TABLE "App", "Keyword", "User" RESTART IDENTITY CASCADE',
    );
    agent = await ownerAgent(app);
    appId = (
      await prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store: 'APP_STORE',
          storeAppId: '284882215',
          country: 'us',
          name: 'Held Listing',
        },
      })
    ).id;
    const keyword = await prisma.keyword.create({
      data: { text: 'slow plan', store: 'APP_STORE', country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: { appId, keywordId: keyword.id, source: 'MANUAL' },
    });
  });

  afterAll(async () => {
    if (previousLimit === undefined) {
      delete process.env.REQUEST_STATEMENT_TIMEOUT_MS;
    } else {
      process.env.REQUEST_STATEMENT_TIMEOUT_MS = previousLimit;
    }
    await prisma.$disconnect();
    await app.close();
  });

  it('cuts a read a request waits on at the limit and frees its backend', async () => {
    const holder = await holdTable('App');
    try {
      const startedAt = Date.now();
      const response = await within(agent.get('/apps'));
      expectStatementRefusal(response);
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(STATEMENT_LIMIT_MS);
      expect(await backendsWaitingOn(holder, 'App')).toBe(0);
    } finally {
      await release(holder);
    }
    await within(agent.get('/apps')).expect(200);
  });

  it('cuts a statement inside a request transaction and rolls it back', async () => {
    const holder = await holdTable('TrackedKeyword');
    try {
      const response = await within(agent.delete(`/apps/${appId}`));
      expectStatementRefusal(response);
      expect(await backendsWaitingOn(holder, 'App')).toBe(0);
    } finally {
      await release(holder);
    }
    expect(await prisma.app.count({ where: { id: appId } })).toBe(1);
  });

  it('leaves background work without a request to run past the limit', async () => {
    const service = app.get(PrismaService);
    const workspace = app.get(WorkspaceContext);
    const holder = await holdTable('App');
    let settled = false;
    const read = workspace
      .run(DEFAULT_WORKSPACE_ID, () => service.app.findMany())
      .finally(() => {
        settled = true;
      });
    try {
      await new Promise((resolve) => setTimeout(resolve, BACKGROUND_WAIT_MS));
      expect(settled).toBe(false);
    } finally {
      await release(holder);
    }
    await expect(read).resolves.toBeInstanceOf(Array);
  });
});
