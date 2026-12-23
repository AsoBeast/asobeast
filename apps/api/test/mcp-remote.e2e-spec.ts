import './helpers/enable-auth';
import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import cookieParser from 'cookie-parser';
import { API_TOKEN_PREFIX } from '@asobeast/shared';
import type {
  AlertEventList,
  ApiErrorEnvelope,
  CompetitorAnalysis,
  CompetitorsSinceYesterday,
  RankingsComparison,
  SerpSnapshot,
  WorkspaceReviewList,
} from '@asobeast/shared';
import { MCP_TOOLS } from '@asobeast/mcp-tools';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { outboxRows } from '../src/alerts/outbox-rows';
import { drop } from '../src/alerts/rank-events.fixture';
import { sentenceOf } from '../src/alerts/report/report-sentences';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { sha256 } from '../src/auth/password-hash';
import { RequestRateLimiter } from '../src/auth/rate-limit/request-rate.limiter';
import { restoreAuthEnv } from './helpers/auth-env';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  obliterateQueues,
  pauseQueues,
} from './obliterate-queues';

const PASSWORD = 'supersecret1';
const TOKEN = `${API_TOKEN_PREFIX}${'d'.repeat(48)}`;
const PROTOCOL_VERSION = '2025-06-18';

interface JsonRpcResponse {
  result?: {
    tools?: { name: string; description: string; annotations?: unknown }[];
    content?: { type: string; text: string }[];
    isError?: boolean;
  };
  error?: { message: string };
}

function sseEnvelope(response: Response): JsonRpcResponse {
  expect(response.headers['content-type']).toContain('text/event-stream');
  const frame = response.text
    .split('\n')
    .find((line) => line.startsWith('data: '));
  expect(frame).toBeDefined();
  return JSON.parse(frame!.slice('data: '.length)) as JsonRpcResponse;
}

describe('Remote MCP transport (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;

  const rpc = (method: string, params: unknown = {}, id = 1) =>
    request(app.getHttpServer())
      .post('/mcp')
      .set('Authorization', `Bearer ${TOKEN}`)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({ jsonrpc: '2.0', id, method, params });

  const callTool = async (name: string, args: Record<string, unknown>) => {
    const response = await rpc('tools/call', { name, arguments: args }).expect(
      200,
    );
    return sseEnvelope(response).result;
  };

  const fixtureAppId = async () =>
    (await prisma.app.findFirstOrThrow({ where: { storeAppId: '555000111' } }))
      .id;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication<App>();
    app.use(cookieParser());
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: { suspendedAt: null, suspendedReason: null },
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "User" RESTART IDENTITY CASCADE',
    );

    const owner = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'mcp@example.com', password: PASSWORD })
      .expect(201);
    await prisma.apiToken.create({
      data: {
        userId: (owner.body as { id: string }).id,
        name: 'remote mcp',
        tokenHash: sha256(TOKEN),
        prefix: TOKEN.slice(0, 12),
      },
    });
    await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '555000111',
        country: 'us',
        name: 'Remote Fixture',
      },
    });
  }, 60_000);

  beforeEach(() => clearRateLimitCounters(app));

  afterAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "User" RESTART IDENTITY CASCADE',
    );
    await obliterateQueues(app);
    await app.close();
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('refuses an unauthenticated connection', async () => {
    const response = await request(app.getHttpServer())
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
      .expect(401);

    expect(response.headers['www-authenticate']).toBe(
      'Bearer realm="asobeast"',
    );
  });

  it('challenges a rejected token to authenticate again', async () => {
    const response = await request(app.getHttpServer())
      .post('/mcp')
      .set('Authorization', `Bearer ${API_TOKEN_PREFIX}${'0'.repeat(48)}`)
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
      .expect(401);

    expect(response.headers['www-authenticate']).toBe(
      'Bearer realm="asobeast"',
    );
  });

  it('challenges an unauthenticated rest request the same way', async () => {
    const response = await request(app.getHttpServer())
      .get('/apps')
      .expect(401);

    expect(response.headers['www-authenticate']).toBe(
      'Bearer realm="asobeast"',
    );
  });

  it.each(['get', 'delete', 'head'] as const)(
    'answers %s with 405 and names the method it allows',
    async (method) => {
      const response = await request(app.getHttpServer())
        [method]('/mcp')
        .set('Authorization', `Bearer ${TOKEN}`)
        .set('Accept', 'text/event-stream')
        .expect(405);

      expect(response.headers.allow).toBe('POST');
    },
  );

  it('asks for a token before it refuses the method', async () => {
    await request(app.getHttpServer()).get('/mcp').expect(401);
  });

  it('spends no mcp budget on a refused method', async () => {
    const consume = jest.spyOn(app.get(RequestRateLimiter), 'consumeMcp');

    await request(app.getHttpServer())
      .get('/mcp')
      .set('Authorization', `Bearer ${TOKEN}`)
      .expect(405);
    await request(app.getHttpServer())
      .delete('/mcp')
      .set('Authorization', `Bearer ${TOKEN}`)
      .expect(405);

    expect(consume).not.toHaveBeenCalled();
    consume.mockRestore();
  });

  const nestedCall = (depth: number) =>
    `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_apps","arguments":{"x":${'['.repeat(depth)}${']'.repeat(depth)}}}}`;

  it.each([65, 10_000])(
    'refuses a body nested %i levels deep with 400 before it reaches the transport',
    async (depth) => {
      const consume = jest.spyOn(app.get(RequestRateLimiter), 'consumeMcp');

      const response = await request(app.getHttpServer())
        .post('/mcp')
        .set('Authorization', `Bearer ${TOKEN}`)
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send(nestedCall(depth))
        .expect(400);

      expect((response.body as { message: string }).message).toBe(
        'body must not be nested more than 64 levels deep',
      );
      expect(consume).not.toHaveBeenCalled();
      consume.mockRestore();
    },
  );

  it('refuses a batch over 100 messages with 400 without charging it', async () => {
    const consume = jest.spyOn(app.get(RequestRateLimiter), 'consumeMcp');

    const response = await request(app.getHttpServer())
      .post('/mcp')
      .set('Authorization', `Bearer ${TOKEN}`)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send(
        Array.from({ length: 101 }, (_, id) => ({
          jsonrpc: '2.0',
          id,
          method: 'tools/list',
        })),
      )
      .expect(400);

    expect((response.body as { message: string }).message).toBe(
      'An MCP batch must not carry more than 100 messages. Split it into smaller requests.',
    );
    expect(consume).not.toHaveBeenCalled();
    consume.mockRestore();
  });

  it('refuses a browser session even when it belongs to the owner', async () => {
    const signedIn = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'mcp@example.com', password: PASSWORD })
      .expect(200);
    const cookie = (signedIn.headers['set-cookie'] as unknown as string[])
      .find((entry) => entry.startsWith('asobeast_session='))
      ?.split(';')[0];

    const refused = await request(app.getHttpServer())
      .post('/mcp')
      .set('Cookie', cookie ?? '')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
      .expect(401);

    expect((refused.body as { message: string }).message).toContain(
      'personal API token only',
    );
    expect(refused.headers['www-authenticate']).toBe('Bearer realm="asobeast"');
  });

  it('accepts the bearer scheme in any letter case', async () => {
    const response = await request(app.getHttpServer())
      .post('/mcp')
      .set('Authorization', `bearer ${TOKEN}`)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
      .expect(200);

    expect(sseEnvelope(response).result?.tools).not.toHaveLength(0);
  });

  it('initializes and names the server', async () => {
    const response = await rpc('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'spec', version: '1.0.0' },
    }).expect(200);

    expect(sseEnvelope(response).error).toBeUndefined();
  });

  it('lists the same read-only tools the stdio server registers', async () => {
    const response = await rpc('tools/list').expect(200);
    const tools = sseEnvelope(response).result?.tools ?? [];

    expect(tools.map((tool) => tool.name).sort()).toEqual(
      MCP_TOOLS.map((tool) => tool.name).sort(),
    );
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true });
    }
  });

  it('answers without a session header', async () => {
    const response = await rpc('tools/list').expect(200);

    expect(response.headers['mcp-session-id']).toBeUndefined();
  });

  it('serves a tool call from the workspace the token belongs to', async () => {
    const response = await rpc('tools/call', {
      name: 'list_apps',
      arguments: {},
    }).expect(200);
    const result = sseEnvelope(response).result;

    expect(result?.isError).toBeUndefined();
    const apps = JSON.parse(result?.content?.[0].text ?? '[]') as {
      name: string;
    }[];
    expect(apps.map((entry) => entry.name)).toEqual(['Remote Fixture']);
  });

  it('reports a missing resource as a tool error rather than a crash', async () => {
    const response = await rpc('tools/call', {
      name: 'get_app',
      arguments: { appId: 'missing' },
    }).expect(200);
    const result = sseEnvelope(response).result;

    expect(result?.isError).toBe(true);
    expect(result?.content?.[0].text).toContain('not found');
  });

  it('reads the listing of a market through get_app', async () => {
    const fixture = await prisma.app.findFirstOrThrow({
      where: { storeAppId: '555000111' },
    });
    await prisma.appSnapshot.create({
      data: {
        appId: fixture.id,
        country: 'de',
        title: 'Fernbedienung',
        description: 'Fernbedienung description',
        raw: {},
      },
    });

    const response = await rpc('tools/call', {
      name: 'get_app',
      arguments: { appId: fixture.id, country: 'de' },
    }).expect(200);
    const result = sseEnvelope(response).result;

    expect(result?.isError).toBeUndefined();
    expect(result?.content?.[0].text).toContain('Fernbedienung');
  });

  it('reports a market with no listing as a tool error', async () => {
    const fixture = await prisma.app.findFirstOrThrow({
      where: { storeAppId: '555000111' },
    });

    const response = await rpc('tools/call', {
      name: 'get_app',
      arguments: { appId: fixture.id, country: 'fr' },
    }).expect(200);
    const result = sseEnvelope(response).result;

    expect(result?.isError).toBe(true);
    expect(result?.content?.[0].text).toContain('No listing captured for fr');
  });

  it.each(['change_impact', 'app_actions', 'audit_history'])(
    'names the missing app when %s is asked about an id that does not exist',
    async (name) => {
      const response = await rpc('tools/call', {
        name,
        arguments: { appId: 'missing' },
      }).expect(200);
      const result = sseEnvelope(response).result;

      expect(result?.isError).toBe(true);
      expect(result?.content?.[0].text).toBe('App missing not found');
    },
  );

  it('answers a route that does not exist with the message tools read as a missing route', async () => {
    const response = await request(app.getHttpServer())
      .get('/no-such-route')
      .set('Authorization', `Bearer ${TOKEN}`)
      .expect(404);

    expect((response.body as ApiErrorEnvelope).message).toMatch(
      /^Cannot GET \//,
    );
  });

  it('lists the competitors of an app', async () => {
    const primary = await fixtureAppId();
    await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '555000222',
        country: 'us',
        name: 'Rival Fixture',
        isCompetitor: true,
        primaryAppId: primary,
      },
    });

    const result = await callTool('list_competitors', { appId: primary });

    expect(result?.isError).toBeUndefined();
    const items = JSON.parse(result?.content?.[0].text ?? '[]') as {
      name: string;
    }[];
    expect(items.map((item) => item.name)).toEqual(['Rival Fixture']);
  });

  it('matches the rest api for the competitor list', async () => {
    const primary = await fixtureAppId();

    const [viaMcp, viaRest] = await Promise.all([
      callTool('list_competitors', { appId: primary }),
      request(app.getHttpServer())
        .get(`/apps/${primary}/competitors`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(JSON.parse(viaMcp?.content?.[0].text ?? 'null')).toEqual(
      viaRest.body,
    );
  });

  it('matches the rest api for the shelf presence of an app', async () => {
    const appId = await fixtureAppId();

    const [viaMcp, viaRest] = await Promise.all([
      callTool('shelf_presence', { appId }),
      request(app.getHttpServer())
        .get(`/apps/${appId}/competitors/shelf-presence`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    expect(JSON.parse(viaMcp?.content?.[0].text ?? 'null')).toEqual(
      viaRest.body,
    );
  });

  it('matches the rest api for competitors_since_yesterday', async () => {
    const primary = await fixtureAppId();
    const rival = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '555000333',
        country: 'us',
        name: 'Rival Release',
        isCompetitor: true,
        primaryAppId: primary,
      },
    });
    await prisma.changeEvent.create({
      data: {
        appId: rival.id,
        field: 'version',
        before: '1.0',
        after: '1.1',
        capturedAt: new Date(),
      },
    });

    const [viaMcp, viaRest] = await Promise.all([
      callTool('competitors_since_yesterday', { appId: primary }),
      request(app.getHttpServer())
        .get(`/apps/${primary}/competitors/since-yesterday`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    const answer = JSON.parse(
      viaMcp?.content?.[0].text ?? 'null',
    ) as CompetitorsSinceYesterday;
    expect(answer).toEqual(viaRest.body);
    expect(answer.moves.map((move) => [move.kind, move.competitor.id])).toEqual(
      [['version', rival.id]],
    );
  });

  it('matches the rest api for the rankings comparison', async () => {
    const appId = await fixtureAppId();

    const [viaMcp, viaRest] = await Promise.all([
      callTool('compare_rankings', { appId }),
      request(app.getHttpServer())
        .get(`/apps/${appId}/rankings/compare`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    const comparison = JSON.parse(
      viaMcp?.content?.[0].text ?? 'null',
    ) as RankingsComparison;
    expect(comparison).toEqual(viaRest.body);
    expect(comparison.from).toHaveProperty('day');
    expect(comparison.to).toHaveProperty('day');
    expect(comparison).toMatchObject({
      enteredTopTen: [],
      leftTopTen: [],
      newlyRanked: [],
      noLongerRanked: [],
    });
  });

  it('matches the rest api for the localizations of an app', async () => {
    const appId = await fixtureAppId();

    const [viaMcp, viaRest] = await Promise.all([
      callTool('app_localizations', { appId }),
      request(app.getHttpServer())
        .get(`/apps/${appId}/localizations`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    expect(JSON.parse(viaMcp?.content?.[0].text ?? 'null')).toEqual(
      viaRest.body,
    );
  });

  it('matches the rest api for the target keywords of a localization', async () => {
    const appId = await fixtureAppId();

    const [viaMcp, viaRest] = await Promise.all([
      callTool('listing_targets', { appId, localization: 'en-US' }),
      request(app.getHttpServer())
        .get(`/apps/${appId}/localizations/en-US/targets`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    expect(JSON.parse(viaMcp?.content?.[0].text ?? 'null')).toEqual(
      viaRest.body,
    );
  });

  it('matches the rest api for the keyword discoveries of an app', async () => {
    const appId = await fixtureAppId();
    const keyword = await prisma.keyword.upsert({
      where: {
        text_store_country: {
          text: 'remote discovery',
          store: Store.APP_STORE,
          country: 'us',
        },
      },
      update: {},
      create: {
        text: 'remote discovery',
        store: Store.APP_STORE,
        country: 'us',
      },
    });
    await prisma.keywordDiscovery.upsert({
      where: { appId_keywordId: { appId, keywordId: keyword.id } },
      update: {},
      create: {
        appId,
        workspaceId: DEFAULT_WORKSPACE_ID,
        keywordId: keyword.id,
        source: 'title',
        relevance: 90,
      },
    });

    const [viaMcp, viaRest] = await Promise.all([
      callTool('keyword_discoveries', { appId, state: 'all' }),
      request(app.getHttpServer())
        .get(`/apps/${appId}/keyword-discoveries?state=all`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    expect(JSON.parse(viaMcp?.content?.[0].text ?? 'null')).toEqual(
      viaRest.body,
    );
    expect(
      (viaRest.body as { items: { keywordId: string }[] }).items.map(
        ({ keywordId }) => keywordId,
      ),
    ).toEqual([keyword.id]);
  });

  it('matches the rest api for the market suggestions of an app', async () => {
    const appId = await fixtureAppId();

    const [viaMcp, viaRest] = await Promise.all([
      callTool('market_suggestions', { appId }),
      request(app.getHttpServer())
        .get(`/apps/${appId}/market-suggestions`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    const text = viaMcp?.content?.[0].text ?? 'null';
    expect(text).toContain('"home"');
    expect(text).toContain('"suggestions"');
    expect(JSON.parse(text)).toEqual(viaRest.body);
  });

  it('matches the rest api for the keyword fields of the home market', async () => {
    const appId = await fixtureAppId();

    const [viaMcp, viaRest] = await Promise.all([
      callTool('market_keyword_fields', { appId }),
      request(app.getHttpServer())
        .get(`/apps/${appId}/keyword-fields/market`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200),
    ]);

    expect(viaMcp?.isError).toBeUndefined();
    expect(JSON.parse(viaMcp?.content?.[0].text ?? 'null')).toEqual(
      viaRest.body,
    );
  });

  it('reads the keyword fields of another storefront through country', async () => {
    const result = await callTool('market_keyword_fields', {
      appId: await fixtureAppId(),
      country: 'mx',
    });

    expect(result?.isError).toBeUndefined();
    const market = JSON.parse(result?.content?.[0].text ?? '{}') as {
      country: string;
      home: boolean;
    };
    expect(market).toMatchObject({ country: 'mx', home: false });
  });

  it('reports a country that is no storefront as a tool error', async () => {
    const result = await callTool('market_keyword_fields', {
      appId: await fixtureAppId(),
      country: 'zz',
    });

    expect(result?.isError).toBe(true);
    expect(result?.content?.[0].text).toContain('zz');
  });

  it('analyses competitors and reports every gap list with its coverage', async () => {
    const result = await callTool('competitor_analysis', {
      appId: await fixtureAppId(),
    });

    expect(result?.isError).toBeUndefined();
    const analysis = JSON.parse(
      result?.content?.[0].text ?? '{}',
    ) as CompetitorAnalysis;
    expect(Object.keys(analysis.gaps).sort()).toEqual([
      'coverage',
      'keywordGaps',
      'lead',
      'outranked',
      'theyRankYouDont',
      'threats',
      'winnable',
      'youRankTheyDont',
    ]);
    expect(analysis.gaps.coverage).toEqual(
      expect.objectContaining({ delisted: 0 }),
    );
  });

  it('compares keyword positions and honours onlyGaps', async () => {
    const appId = await fixtureAppId();

    const all = await callTool('keyword_comparison', { appId });
    const gaps = await callTool('keyword_comparison', {
      appId,
      onlyGaps: true,
    });

    const rows = (result: typeof all) =>
      (JSON.parse(result?.content?.[0].text ?? '{}') as { rows: unknown[] })
        .rows;
    expect(rows(all).length).toBeGreaterThanOrEqual(rows(gaps).length);
  });

  it('reads category ranks and refuses a window that runs backwards', async () => {
    const appId = await fixtureAppId();

    const ok = await callTool('category_ranks', { appId });
    const backwards = await callTool('category_ranks', {
      appId,
      from: '2026-09-15',
      to: '2026-09-01',
    });

    expect(ok?.isError).toBeUndefined();
    expect(JSON.parse(ok?.content?.[0].text ?? '{}')).toHaveProperty('series');
    expect(backwards?.isError).toBe(true);
    expect(backwards?.content?.[0].text).toContain('must not be before');
  });

  it('names the missing action instead of blaming the api version', async () => {
    const response = await rpc('tools/call', {
      name: 'get_action',
      arguments: { actionId: 'act_missing' },
    }).expect(200);
    const result = sseEnvelope(response).result;

    expect(result?.isError).toBe(true);
    expect(result?.content?.[0].text).toBe('Action not found');
  });

  it('refuses a serp snapshot date that is not on the calendar', async () => {
    const fixture = await prisma.app.findFirstOrThrow({
      where: { storeAppId: '555000111' },
    });
    const keyword = await prisma.keyword.upsert({
      where: {
        text_store_country: {
          text: 'meme maker',
          store: Store.APP_STORE,
          country: 'us',
        },
      },
      update: {},
      create: { text: 'meme maker', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: { appId: fixture.id, keywordId: keyword.id, source: 'MANUAL' },
    });

    const response = await rpc('tools/call', {
      name: 'serp_snapshot',
      arguments: { keywordId: keyword.id, date: '2026-02-30' },
    }).expect(200);
    const result = sseEnvelope(response).result;

    expect(result?.isError).toBe(true);
    expect(result?.content?.[0].text).not.toContain('2026-03-02');
  });

  it('answers the icon and title match of a serp snapshot', async () => {
    const fixture = await prisma.app.findFirstOrThrow({
      where: { storeAppId: '555000111' },
    });
    const keyword = await prisma.keyword.upsert({
      where: {
        text_store_country: {
          text: 'gif maker',
          store: Store.APP_STORE,
          country: 'us',
        },
      },
      update: {},
      create: { text: 'gif maker', store: Store.APP_STORE, country: 'us' },
    });
    await prisma.trackedKeyword.create({
      data: { appId: fixture.id, keywordId: keyword.id, source: 'MANUAL' },
    });
    await prisma.serpEntry.deleteMany({ where: { keywordId: keyword.id } });
    await prisma.serpEntry.create({
      data: {
        keywordId: keyword.id,
        date: new Date('2026-07-01T00:00:00.000Z'),
        position: 1,
        storeAppId: 'gif-store',
        title: 'GIF Maker Studio',
        iconUrl: 'https://is1-ssl.mzstatic.com/image/thumb/g/100x100bb.jpg',
      },
    });

    const result = await callTool('serp_snapshot', { keywordId: keyword.id });
    const snapshot = JSON.parse(
      result?.content?.[0].text ?? '{}',
    ) as SerpSnapshot;

    expect(result?.isError).toBeUndefined();
    expect(snapshot.entries[0]).toMatchObject({
      iconUrl: 'https://is1-ssl.mzstatic.com/image/thumb/g/100x100bb.jpg',
      titleMatch: 'phrase',
      titleSegments: [
        { text: 'GIF', match: 'exact' },
        { text: ' ', match: 'none' },
        { text: 'Maker', match: 'exact' },
        { text: ' Studio', match: 'none' },
      ],
    });
  });

  it('lists the recorded alert events through alert_events', async () => {
    const appId = await fixtureAppId();
    const payload = drop({ app: { id: appId, name: 'Fixture' } });
    const [row] = outboxRows(payload);
    const created = await prisma.alertEvent.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        event: row.event,
        appId: row.appId,
        keywordId: row.keywordId,
        dedupeKey: row.dedupeKey,
        payload: row.payload as unknown as Prisma.InputJsonValue,
      },
    });

    const all = await callTool('alert_events', {});
    const feed = JSON.parse(all?.content?.[0].text ?? '{}') as AlertEventList;
    const charts = await callTool('alert_events', { type: ['chart.entered'] });
    const chartFeed = JSON.parse(
      charts?.content?.[0].text ?? '{}',
    ) as AlertEventList;

    expect(all?.isError).toBeUndefined();
    expect(feed.events.find((event) => event.id === created.id)).toMatchObject({
      event: 'rank.dropped',
      sentence: sentenceOf(payload, false).text,
      payload,
    });
    expect(chartFeed.events.map((event) => event.id)).not.toContain(created.id);
  });

  it('pages and filters the reviews of several apps through workspace_reviews', async () => {
    const ownAppIds = ['reviewed-1', 'reviewed-2', 'reviewed-3'];
    await prisma.app.createMany({
      data: ownAppIds.map((id) => ({
        id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: `com.example.${id}`,
        country: 'us',
        name: id,
      })),
    });
    const at = (day: number) => new Date(Date.UTC(2026, 10, day));
    await prisma.review.createMany({
      data: [
        { id: 'waiting', appId: 'reviewed-1', reviewedAt: at(4) },
        {
          id: 'edited',
          appId: 'reviewed-2',
          reviewedAt: at(3),
          repliedAt: at(2),
        },
        {
          id: 'answered',
          appId: 'reviewed-2',
          reviewedAt: at(1),
          repliedAt: at(2),
        },
        { id: 'elsewhere', appId: 'reviewed-3', reviewedAt: at(5) },
      ].map((review) => ({
        ...review,
        reviewId: `${review.id}-store`,
        score: 1,
        text: review.id,
      })),
    });
    const read = async (input: Record<string, unknown>) => {
      const result = await callTool('workspace_reviews', {
        appId: ['reviewed-1', 'reviewed-2'],
        ...input,
      });
      expect(result?.isError).toBeUndefined();
      return JSON.parse(
        result?.content?.[0].text ?? '{}',
      ) as WorkspaceReviewList;
    };
    const rowsOf = ({ reviews }: WorkspaceReviewList) =>
      reviews.map((review) => [review.id, review.app.name]);
    const waiting = { replyState: ['needs_reply', 'updated'] };

    const all = await read({});
    const first = await read({ ...waiting, limit: 1 });
    const second = await read({
      ...waiting,
      limit: 1,
      cursor: first.nextCursor,
    });

    expect(rowsOf(all)).toEqual([
      ['waiting', 'reviewed-1'],
      ['edited', 'reviewed-2'],
      ['answered', 'reviewed-2'],
    ]);
    expect(rowsOf(first)).toEqual([['waiting', 'reviewed-1']]);
    expect(rowsOf(second)).toEqual([['edited', 'reviewed-2']]);
    expect(second.nextCursor).toBeNull();
    expect(first.counts).toEqual({
      needsReply: 1,
      drafted: 0,
      replied: 1,
      updated: 1,
    });
    expect(all.counts).toEqual(first.counts);
  });

  it('answers keyword_breakdown through the remote endpoint', async () => {
    const appId = await fixtureAppId();
    const keyword = await prisma.keyword.upsert({
      where: {
        text_store_country: {
          text: 'breakdown fixture',
          store: Store.APP_STORE,
          country: 'us',
        },
      },
      update: {},
      create: {
        text: 'breakdown fixture',
        store: Store.APP_STORE,
        country: 'us',
      },
    });
    await prisma.trackedKeyword.upsert({
      where: { appId_keywordId: { appId, keywordId: keyword.id } },
      update: {},
      create: { appId, keywordId: keyword.id, source: 'MANUAL' },
    });

    const result = await callTool('keyword_breakdown', {
      appId,
      keywordId: keyword.id,
    });

    expect(result?.isError).toBeUndefined();
    const breakdown = JSON.parse(result?.content?.[0].text ?? '{}') as {
      apps: Array<{ isYou: boolean }>;
      text: string;
    };
    expect(breakdown.text).toBe('breakdown fixture');
    expect(breakdown.apps[0].isYou).toBe(true);
  });

  it('refuses a ranking history window that runs backwards', async () => {
    const fixture = await prisma.app.findFirstOrThrow({
      where: { storeAppId: '555000111' },
    });

    const response = await rpc('tools/call', {
      name: 'ranking_history',
      arguments: { appId: fixture.id, from: '2026-09-15', to: '2026-09-01' },
    }).expect(200);
    const result = sseEnvelope(response).result;

    expect(result?.isError).toBe(true);
    expect(result?.content?.[0].text).toContain('must not be before');
  });

  it('matches the rest api result for every tool it can call blind', async () => {
    const shared = [
      { tool: 'list_apps', route: '/apps' },
      { tool: 'portfolio', route: '/portfolio' },
      { tool: 'workspace_checklist', route: '/workspace/checklist' },
    ];

    for (const { tool, route } of shared) {
      const [viaMcp, viaRest] = await Promise.all([
        rpc('tools/call', { name: tool, arguments: {} }).expect(200),
        request(app.getHttpServer())
          .get(route)
          .set('Authorization', `Bearer ${TOKEN}`)
          .expect(200),
      ]);
      const payload = JSON.parse(
        sseEnvelope(viaMcp).result?.content?.[0].text ?? 'null',
      ) as unknown;

      expect(payload).toEqual(viaRest.body);
    }
  });

  it('does not offer the daily request budget', async () => {
    const listed = await rpc('tools/list').expect(200);
    const names = (sseEnvelope(listed).result?.tools ?? []).map(
      (tool) => tool.name,
    );

    expect(names).not.toContain('daily_budget');
  });

  it('lists no tool that changes anything to a read scoped token', async () => {
    const response = await rpc('tools/list').expect(200);

    for (const tool of sseEnvelope(response).result?.tools ?? []) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true });
    }
    expect(MCP_TOOLS.every((tool) => tool.request({}).path.length > 0)).toBe(
      true,
    );
  });
});
