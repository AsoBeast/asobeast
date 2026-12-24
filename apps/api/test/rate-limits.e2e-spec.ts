import './helpers/enable-billing';
import './helpers/enable-trusted-proxy';
import { execSync } from 'child_process';
import { join } from 'path';
import { get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import {
  API_TOKEN_PREFIX,
  KEYWORD_BULK_CHANGE_LIMIT,
  PLAN_LIMITS,
  type ApiErrorEnvelope,
} from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import type { Env } from '../src/config/env';
import { applyTrustedProxy } from '../src/config/trusted-proxy';
import { sha256 } from '../src/auth/password-hash';
import { CREDENTIAL_FAILURES_PER_MINUTE } from '../src/auth/rate-limit/credential-rate.limiter';
import { RequestRateLimiter } from '../src/auth/rate-limit/request-rate.limiter';
import { FailFastRedis } from '../src/redis/fail-fast-redis';
import { restoreAuthEnv, TEST_AUTH_SECRET } from './helpers/auth-env';
import {
  awaitBurnHeadroom,
  SHORT_BURN_HEADROOM_SECONDS,
} from './helpers/burn-headroom';
import { testDb } from './helpers/test-db';
import {
  clearOnDemandCounters,
  clearRateLimitCounters,
  obliterateQueues,
  pauseQueues,
  spendCredentialBudget,
} from './obliterate-queues';

const PASSWORD = 'supersecret1';
const WRITES_PER_MINUTE = PLAN_LIMITS.indie.apiWritesPerMinute as number;
const READS_PER_MINUTE = PLAN_LIMITS.indie.apiRequestsPerMinute as number;
const LOGIN_ATTEMPTS_PER_MINUTE = 10;
const ROTATING_SUBNET = '2001:db8:4a1:7';

function sessionCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((entry) => entry.startsWith('asobeast_session='));
  if (!cookie) throw new Error('no session cookie set');
  return cookie.split(';')[0];
}

describe('Rate limits (billing mode)', () => {
  jest.setTimeout(45_000);

  let app: INestApplication<App>;
  let prisma: PrismaClient;

  const register = async (email: string): Promise<string> => {
    const created = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: PASSWORD })
      .expect(201);
    return sessionCookie(created);
  };

  const mintToken = async (
    email: string,
    suffix: string,
    scope = 'write',
  ): Promise<string> => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });
    const token = `${API_TOKEN_PREFIX}${suffix}`;
    await prisma.apiToken.create({
      data: {
        userId: user.id,
        name: suffix,
        tokenHash: sha256(token),
        prefix: token.slice(0, 12),
        scope,
      },
    });
    return token;
  };

  const write = (cookie: string) =>
    request(app.getHttpServer())
      .patch('/actions/missing')
      .set('Cookie', cookie)
      .send({ status: 'DONE' });

  const read = (cookie: string) =>
    request(app.getHttpServer()).get('/apps').set('Cookie', cookie);

  interface Burst {
    send: (cookie: string) => request.Test;
    limit: number;
    admitted: number;
  }

  const writes: Burst = {
    send: write,
    limit: WRITES_PER_MINUTE,
    admitted: 404,
  };
  const reads: Burst = { send: read, limit: READS_PER_MINUTE, admitted: 200 };

  const burn = async (
    { send, limit, admitted }: Burst,
    cookie: string,
    times: number,
  ): Promise<void> => {
    await awaitBurnHeadroom();
    for (let spent = 1; spent <= times; spent += 1) {
      const response = await send(cookie);
      expect({
        spent,
        status: response.status,
        remaining: response.headers['ratelimit-remaining'],
      }).toEqual({
        spent,
        status: spent > limit ? 429 : admitted,
        remaining: String(Math.max(limit - spent, 0)),
      });
    }
  };

  const burnWrites = (cookie: string, times: number): Promise<void> =>
    burn(writes, cookie, times);

  const burnReads = (cookie: string, times: number): Promise<void> =>
    burn(reads, cookie, times);

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const nest = moduleFixture.createNestApplication<NestExpressApplication>();
    nest.use(cookieParser());
    applyTrustedProxy(
      nest,
      nest.get(ConfigService<Env, true>).get('TRUST_PROXY', { infer: true }),
    );
    await nest.listen(0);
    app = nest;
    await pauseQueues(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await clearRateLimitCounters(app);
    await clearOnDemandCounters(app);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User" RESTART IDENTITY CASCADE',
    );
    await prisma.workspace.deleteMany({
      where: { id: { not: DEFAULT_WORKSPACE_ID } },
    });
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: {
        plan: 'indie',
        planExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        suspendedAt: null,
        suspendedReason: null,
      },
    });
  });

  afterAll(async () => {
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: {
        plan: 'free',
        planExpiresAt: null,
        suspendedAt: null,
        suspendedReason: null,
      },
    });
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User" RESTART IDENTITY CASCADE',
    );
    await obliterateQueues(app);
    await app.close();
    delete process.env.TRUST_PROXY;
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('admits reads a workspace has budget for', async () => {
    const cookie = await register('reader@example.com');

    const served = await request(app.getHttpServer())
      .get('/apps')
      .set('Cookie', cookie)
      .expect(200);

    expect(served.headers['ratelimit-limit']).toBe(String(READS_PER_MINUTE));
    expect(Number(served.headers['ratelimit-remaining'])).toBeLessThan(
      READS_PER_MINUTE,
    );
    expect(Number(served.headers['ratelimit-reset'])).toBeGreaterThan(0);
  });

  it('refuses a write burst past the plan allowance', async () => {
    const cookie = await register('writer@example.com');
    await burnWrites(cookie, WRITES_PER_MINUTE);

    const refused = await write(cookie).expect(429);
    const envelope = refused.body as ApiErrorEnvelope;

    expect(envelope.error).toBe('Too Many Requests');
    expect(envelope.message).toContain('per minute');
    expect(envelope.message).toContain('retrying before then will fail');
    expect(envelope.rateLimit).toMatchObject({
      window: 'minute',
      rateClass: 'write',
      plan: 'indie',
      limit: WRITES_PER_MINUTE,
      upgradeTo: 'ultimate',
    });
    expect(envelope.quota).toBeUndefined();
    expect(refused.headers['retry-after']).toBe(
      String(envelope.rateLimit?.resetSeconds),
    );
    expect(refused.headers['ratelimit-remaining']).toBe('0');
    expect(refused.headers['ratelimit-limit']).toBe(String(WRITES_PER_MINUTE));
  });

  it('spends one write unit on a bulk keyword change of the most ids', async () => {
    const cookie = await register('bulk@example.com');
    await awaitBurnHeadroom();
    const before = await write(cookie).expect(404);

    const bulk = await request(app.getHttpServer())
      .post('/apps/app_missing/keywords/bulk')
      .set('Cookie', cookie)
      .send({
        action: 'pause',
        keywordIds: Array.from(
          { length: KEYWORD_BULK_CHANGE_LIMIT },
          (_, index) => `kw-${index}`,
        ),
      })
      .expect(404);

    expect(Number(bulk.headers['ratelimit-remaining'])).toBe(
      Number(before.headers['ratelimit-remaining']) - 1,
    );
  });

  it('refuses a read burst past the plan allowance', async () => {
    const cookie = await register('dashboards@example.com');
    await burnReads(cookie, READS_PER_MINUTE - 1);

    await read(cookie).expect(200);
    const refused = await read(cookie).expect(429);
    const envelope = refused.body as ApiErrorEnvelope;

    expect(envelope.rateLimit).toMatchObject({
      window: 'minute',
      rateClass: 'read',
      plan: 'indie',
      limit: READS_PER_MINUTE,
      upgradeTo: 'ultimate',
    });
    expect(refused.headers['retry-after']).toBe(
      String(envelope.rateLimit?.resetSeconds),
    );
    expect(refused.headers['ratelimit-remaining']).toBe('0');
    expect(refused.headers['ratelimit-limit']).toBe(String(READS_PER_MINUTE));
  });

  it('keeps reads flowing while the write budget is spent', async () => {
    const cookie = await register('mixed@example.com');
    await burnWrites(cookie, WRITES_PER_MINUTE + 1);

    await request(app.getHttpServer())
      .get('/apps')
      .set('Cookie', cookie)
      .expect(200);
  });

  it('does not let a second token buy a second allowance', async () => {
    const cookie = await register('tokens@example.com');
    const first = await mintToken('tokens@example.com', 'first-token');
    const second = await mintToken('tokens@example.com', 'second-token');

    await burnWrites(cookie, WRITES_PER_MINUTE);

    await request(app.getHttpServer())
      .patch('/actions/missing')
      .set('Authorization', `Bearer ${first}`)
      .send({ status: 'DONE' })
      .expect(429);
    await request(app.getHttpServer())
      .patch('/actions/missing')
      .set('Authorization', `Bearer ${second}`)
      .send({ status: 'DONE' })
      .expect(429);
  });

  it('leaves a suspended workspace able to read, export and pay', async () => {
    const cookie = await register('suspended@example.com');
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: {
        suspendedAt: new Date(),
        suspendedReason: 'scraping the service',
      },
    });

    await request(app.getHttpServer())
      .get('/apps')
      .set('Cookie', cookie)
      .expect(200);
    await request(app.getHttpServer())
      .get('/billing/catalog')
      .set('Cookie', cookie)
      .expect(200);

    const refused = await write(cookie).expect(403);
    expect((refused.body as ApiErrorEnvelope).message).toContain(
      'scraping the service',
    );
  });

  it('cuts off api access entirely while a workspace is suspended', async () => {
    await register('cutoff@example.com');
    const token = await mintToken('cutoff@example.com', 'cutoff-token');
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: { suspendedAt: new Date(), suspendedReason: 'abuse' },
    });

    await request(app.getHttpServer())
      .get('/apps')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  describe('a suspended workspace and its api token', () => {
    const suspend = () =>
      prisma.workspace.update({
        where: { id: DEFAULT_WORKSPACE_ID },
        data: { suspendedAt: new Date(), suspendedReason: 'abuse' },
      });

    it.each(['/auth/me', '/auth/plan', '/billing/catalog', '/workspace/team'])(
      'answers 403 on %s, an account route open to the browser',
      async (path) => {
        await register('account-route@example.com');
        const token = await mintToken(
          'account-route@example.com',
          'acct-token',
        );
        await suspend();

        const refused = await request(app.getHttpServer())
          .get(path)
          .set('Authorization', `Bearer ${token}`)
          .expect(403);

        expect((refused.body as ApiErrorEnvelope).message).toContain(
          'This workspace is suspended: abuse',
        );
      },
    );

    it('keeps the browser session reading its own account', async () => {
      const cookie = await register('browser@example.com');
      await suspend();

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', cookie)
        .expect(200);
    });

    it('still exports the workspace data over a token', async () => {
      await register('export@example.com');
      const token = await mintToken('export@example.com', 'export-token');
      await suspend();

      await request(app.getHttpServer())
        .get('/account/export')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });
  });

  it('counts each workspace against its own allowance', async () => {
    const busy = await register('busy@example.com');
    const quiet = await register('quiet@example.com');
    await prisma.workspace.updateMany({
      where: { name: 'quiet@example.com' },
      data: {
        plan: 'indie',
        planExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    await burnWrites(busy, WRITES_PER_MINUTE + 1);

    await write(quiet).expect(404);
  });

  it('spends one per-minute budget on writes and store requests alike', async () => {
    const cookie = await register('store@example.com');
    await burnWrites(cookie, WRITES_PER_MINUTE);

    const refused = await request(app.getHttpServer())
      .post('/apps/missing/refresh')
      .set('Cookie', cookie)
      .expect(429);

    expect((refused.body as ApiErrorEnvelope).rateLimit).toMatchObject({
      window: 'minute',
      rateClass: 'store',
      limit: WRITES_PER_MINUTE,
    });
  });

  it('lets a read-only token reach a store-touching lookup', async () => {
    await register('readonly@example.com');
    const token = await mintToken('readonly@example.com', 'read-token', 'read');

    await request(app.getHttpServer())
      .get('/apps/missing/keywords/suggestions?strategy=metadata')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    await request(app.getHttpServer())
      .patch('/actions/missing')
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'DONE' })
      .expect(403);
  });

  it('shares one login window across every address in an ipv6 /64', async () => {
    const login = (forwardedFor: string) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', forwardedFor)
        .send({ email: 'victim@example.com', password: 'guess' });

    for (let attempt = 1; attempt <= LOGIN_ATTEMPTS_PER_MINUTE; attempt += 1) {
      await login(`${ROTATING_SUBNET}::${attempt.toString(16)}`).expect(401);
    }

    await login(`${ROTATING_SUBNET}:ffff:ffff:ffff:fffe`).expect(429);
    await login('2001:db8:4a1:8::1').expect(401);
  });

  it('holds the second of two callers racing for the last parallel slot until the first is done', async () => {
    const limiter = app.get(RequestRateLimiter, { strict: false });
    const { signal } = new AbortController();
    const scope = {
      workspaceId: 'ws_race',
      plan: 'indie' as const,
      limits: { ...PLAN_LIMITS.indie, apiConcurrentRequests: 2 },
    };
    const held = await limiter.acquire(scope, signal);
    const admitted: (() => Promise<void>)[] = [];

    const racers = [1, 2].map(async () => {
      const release = await limiter.acquire(scope, signal);
      if (release) admitted.push(release);
    });
    await Promise.race(racers);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(admitted).toHaveLength(1);

    await admitted[0]();
    await Promise.all(racers);
    expect(admitted).toHaveLength(2);
    await admitted[1]();
    await held?.();
  });

  it('serves a page that opens more requests at once than the plan allows', async () => {
    const cookie = await register('busy-page@example.com');
    const parallel = PLAN_LIMITS.indie.apiConcurrentRequests as number;

    const answers = await Promise.all(
      Array.from({ length: parallel * 4 }, () => read(cookie)),
    );

    expect(new Set(answers.map(({ status }) => status))).toEqual(
      new Set([200]),
    );
  });

  const heldSlots = async (): Promise<number> => {
    const { client } = app.get(FailFastRedis, { strict: false });
    const keys = await client.keys('asobeast:concurrency:*');
    const counts = await Promise.all(keys.map((key) => client.zcard(key)));
    return counts.reduce((sum, count) => sum + count, 0);
  };

  const leaveEarly = (cookie: string, afterMs: number): Promise<void> =>
    new Promise((resolve) => {
      const server = app.getHttpServer() as Server;
      const { port } = server.address() as AddressInfo;
      const sent = get({ port, path: '/apps', headers: { cookie } }, (res) =>
        res.resume(),
      );
      sent.on('error', () => undefined);
      sent.on('close', resolve);
      setTimeout(() => sent.destroy(), afterMs);
    });

  it('gives back the parallel slots of clients that left early', async () => {
    const cookie = await register('left-early@example.com');

    for (let visit = 0; visit < 60; visit += 1) {
      await leaveEarly(cookie, visit % 12);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));

    expect(await heldSlots()).toBe(0);
    await read(cookie).expect(200);
  });

  it('keeps no slot that redis granted after the api stopped waiting for it', async () => {
    const { client } = app.get(FailFastRedis, { strict: false });
    const limiter = app.get(RequestRateLimiter, { strict: false });
    const scope = {
      workspaceId: 'ws_slow_redis',
      plan: 'indie' as const,
      limits: PLAN_LIMITS.indie,
    };

    await client.call('CLIENT', 'PAUSE', '900', 'ALL');
    const release = await limiter.acquire(scope, new AbortController().signal);
    await new Promise((resolve) => setTimeout(resolve, 1_000));

    expect(release).toBeNull();
    expect(await heldSlots()).toBe(0);
  });

  it('refuses rejected credentials from one address once the budget is spent', async () => {
    const cookie = await register('accepted@example.com');
    const rejected = `${API_TOKEN_PREFIX}${'0'.repeat(48)}`;
    const present = () =>
      request(app.getHttpServer())
        .get('/apps')
        .set('Authorization', `Bearer ${rejected}`);

    for (let i = 0; i < 5; i += 1) {
      await request(app.getHttpServer())
        .get('/apps')
        .set('Cookie', cookie)
        .expect(200);
    }
    await present().expect(401);
    expect(await spendCredentialBudget(app, 1)).toBe(1);
    await present().expect(401);

    await spendCredentialBudget(app, CREDENTIAL_FAILURES_PER_MINUTE);
    const refused = await present().expect(429);
    const envelope = refused.body as ApiErrorEnvelope;

    expect(envelope.message).toContain(
      'rejected credentials from this address',
    );
    expect(refused.headers['retry-after']).toBe(
      String(envelope.retryAfterSeconds),
    );
  });

  it('keeps admitting accepted credentials from an address that spent its rejection budget', async () => {
    const cookie = await register('shared@example.com');
    const token = await mintToken('shared@example.com', 'a'.repeat(48));
    const rejected = `${API_TOKEN_PREFIX}${'2'.repeat(48)}`;
    const presentRejected = () =>
      request(app.getHttpServer())
        .get('/apps')
        .set('Authorization', `Bearer ${rejected}`);

    await presentRejected().expect(401);
    await spendCredentialBudget(app, CREDENTIAL_FAILURES_PER_MINUTE);

    await request(app.getHttpServer())
      .get('/apps')
      .set('Cookie', cookie)
      .expect(200);
    await request(app.getHttpServer())
      .get('/apps')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await presentRejected().expect(429);
  });

  it('counts a rejected token that arrives beside an empty session cookie', async () => {
    const rejected = `${API_TOKEN_PREFIX}${'1'.repeat(48)}`;
    const present = () =>
      request(app.getHttpServer())
        .get('/apps')
        .set('Cookie', 'asobeast_session=')
        .set('Authorization', `Bearer ${rejected}`);

    await present().expect(401);
    expect(
      await spendCredentialBudget(app, CREDENTIAL_FAILURES_PER_MINUTE),
    ).toBe(1);

    await present().expect(429);
  });

  it('never counts a session cookie signed with another secret', async () => {
    await register('rotated@example.com');
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'rotated@example.com' },
      select: { id: true, sessionVersion: true },
    });
    const unverifiable = await new JwtService({
      secret: 'f'.repeat(64),
    }).signAsync({ sub: user.id, sv: user.sessionVersion });
    const present = () =>
      request(app.getHttpServer())
        .get('/apps')
        .set('Cookie', `asobeast_session=${unverifiable}`);

    for (let sent = 0; sent < CREDENTIAL_FAILURES_PER_MINUTE; sent += 1) {
      await present().expect(401);
    }

    await present().expect(401);
    expect(
      await spendCredentialBudget(app, CREDENTIAL_FAILURES_PER_MINUTE),
    ).toBe(0);
  });

  it('never counts a correctly signed session cookie that carries no session id', async () => {
    await register('legacy@example.com');
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'legacy@example.com' },
      select: { id: true, sessionVersion: true },
    });
    const legacy = await new JwtService({
      secret: TEST_AUTH_SECRET,
    }).signAsync(
      { sub: user.id, sv: user.sessionVersion },
      { expiresIn: '7d' },
    );
    const present = () =>
      request(app.getHttpServer())
        .get('/apps')
        .set('Cookie', `asobeast_session=${legacy}`);

    for (let sent = 0; sent < CREDENTIAL_FAILURES_PER_MINUTE; sent += 1) {
      await present().expect(401);
    }

    await present().expect(401);
    expect(
      await spendCredentialBudget(app, CREDENTIAL_FAILURES_PER_MINUTE),
    ).toBe(0);
  });

  it('counts a signed session cookie whose session was ended by logout', async () => {
    const cookie = await register('loggedout@example.com');
    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie)
      .expect(204);
    const present = () =>
      request(app.getHttpServer()).get('/apps').set('Cookie', cookie);

    await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
    await present().expect(401);
    expect(
      await spendCredentialBudget(app, CREDENTIAL_FAILURES_PER_MINUTE),
    ).toBe(1);

    await present().expect(429);
  });

  it('counts a signed session cookie whose session was revoked', async () => {
    const cookie = await register('revoked@example.com');
    await prisma.user.update({
      where: { email: 'revoked@example.com' },
      data: { sessionVersion: { increment: 1 } },
    });
    const present = () =>
      request(app.getHttpServer()).get('/apps').set('Cookie', cookie);

    await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
    await present().expect(401);
    expect(
      await spendCredentialBudget(app, CREDENTIAL_FAILURES_PER_MINUTE),
    ).toBe(1);

    await present().expect(429);
  });
});
