import './helpers/enable-billing';
import './helpers/enable-stripe';
import {
  PLAN_LIMITS,
  SESSION_COOKIE,
  type ApiErrorEnvelope,
  type RateLimitDetail,
  type WorkspaceTeam,
} from '@asobeast/shared';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service';
import { sha256 } from '../src/auth/password-hash';
import {
  resetBillingState,
  startBillingHarness,
  stopBillingHarness,
  WORKSPACE,
  type BillingHarness,
} from './helpers/billing-harness';
import {
  awaitBurnHeadroom,
  SHORT_BURN_HEADROOM_SECONDS,
} from './helpers/burn-headroom';
import { OWNER, sessionCookieOf } from './helpers/session';
import {
  holdPlaces,
  spendDayBudget,
  spendReadBudget,
  spendWriteBudget,
} from './obliterate-queues';

const DAY_MS = 24 * 60 * 60 * 1000;
const REQUESTS_PER_DAY = PLAN_LIMITS.indie.apiRequestsPerDay as number;
const READS_PER_MINUTE = PLAN_LIMITS.indie.apiRequestsPerMinute as number;
const WRITES_PER_MINUTE = PLAN_LIMITS.indie.apiWritesPerMinute as number;
const PARALLEL_PLACES = PLAN_LIMITS.indie.apiConcurrentRequests as number;
const OWNER_TOKEN = `asob_${'dayowner'.padEnd(48, '3')}`;
const BILLING_READS = ['/auth/me', '/auth/plan', '/billing/catalog'];
const BILLING_WRITES = [
  '/billing/checkout',
  '/billing/portal',
  '/billing/reconcile',
];

describe('Session routes past the budgets of the workspace (e2e)', () => {
  jest.setTimeout(30_000);

  let harness: BillingHarness;

  const spendTheDay = async () => {
    await harness.owner.get('/apps').expect(200);
    expect(await spendDayBudget(harness.app, REQUESTS_PER_DAY)).toBe(1);
  };

  const spendTheMinute = async () => {
    await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
    await harness.owner.get('/apps').expect(200);
    await harness.owner.post('/apps').send({}).expect(400);
    expect(
      await spendReadBudget(harness.app, READS_PER_MINUTE, WORKSPACE),
    ).toBe(1);
    expect(
      await spendWriteBudget(harness.app, WRITES_PER_MINUTE, WORKSPACE),
    ).toBe(1);
  };

  const holdEveryPlace = () =>
    holdPlaces(harness.app, PARALLEL_PLACES, WORKSPACE);

  const LIMITS = [
    { window: 'day', limit: REQUESTS_PER_DAY, spend: spendTheDay },
    { window: 'minute', limit: READS_PER_MINUTE, spend: spendTheMinute },
    { window: 'concurrent', limit: PARALLEL_PLACES, spend: holdEveryPlace },
  ] as const;

  const withToken = (call: request.Test) =>
    call.set('Authorization', `Bearer ${OWNER_TOKEN}`);

  const sessionOf = async (role: 'owner' | 'member'): Promise<string> => {
    const user = await harness.prisma.user.findFirstOrThrow({
      where: { role },
    });
    const token = await harness.app.get(AuthService).openSession(user);
    return `${SESSION_COOKIE}=${token}`;
  };

  const signOut = (cookie: string) =>
    request(harness.app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie);

  const expectRefusal = (
    response: request.Response,
    detail: Partial<RateLimitDetail>,
  ) => {
    expect(response.status).toBe(429);
    expect((response.body as ApiErrorEnvelope).rateLimit).toMatchObject({
      ...detail,
      upgradeTo: 'ultimate',
    });
  };

  const expectDayRefusal = (response: request.Response) =>
    expectRefusal(response, { window: 'day', limit: REQUESTS_PER_DAY });

  beforeAll(async () => {
    harness = await startBillingHarness();
    const owner = await harness.prisma.user.findUniqueOrThrow({
      where: { email: OWNER.email },
      select: { id: true },
    });
    await harness.prisma.apiToken.create({
      data: {
        userId: owner.id,
        name: 'day budget e2e',
        scope: 'write',
        tokenHash: sha256(OWNER_TOKEN),
        prefix: OWNER_TOKEN.slice(0, 12),
      },
    });
  }, 60_000);

  beforeEach(() =>
    resetBillingState(harness, {
      plan: 'indie',
      planExpiresAt: new Date(Date.now() + 30 * DAY_MS),
      billingCustomerId: 'cus_test_stored',
    }),
  );

  afterAll(() => stopBillingHarness(harness));

  it.each(BILLING_READS)('answers the owner on %s', async (path) => {
    await spendTheDay();

    const served = await harness.owner.get(path).expect(200);

    expect(served.headers['ratelimit-limit']).toBe(String(READS_PER_MINUTE));
  });

  it.each(LIMITS)(
    'opens the billing portal past the $window limit',
    async ({ spend }) => {
      await spend();

      await harness.owner.post('/billing/portal').expect(200);
    },
  );

  it('starts a checkout for a workspace that never paid', async () => {
    await resetBillingState(harness);
    await spendTheDay();

    await harness.owner
      .post('/billing/checkout')
      .send({ priceId: 'price_TestUltimateMonthly' })
      .expect(200);
  });

  it('reconciles the workspace after a checkout', async () => {
    await spendTheDay();

    await harness.owner.post('/billing/reconcile').expect(200);
  });

  it('keeps refusing every other route of the same session', async () => {
    await spendTheDay();

    expectDayRefusal(await harness.owner.get('/apps'));
  });

  it('serves the app again once the plan allows more', async () => {
    await spendTheDay();
    await harness.prisma.workspace.update({
      where: { id: WORKSPACE },
      data: { plan: 'ultimate' },
    });

    await harness.owner.get('/apps').expect(200);
  });

  it('never counts the billing routes of a session towards the day', async () => {
    for (const path of BILLING_READS) await harness.owner.get(path).expect(200);
    await harness.owner.post('/billing/portal').expect(200);
    await harness.owner.post('/billing/reconcile').expect(200);

    expect(await spendDayBudget(harness.app, REQUESTS_PER_DAY)).toBe(0);
  });

  it.each(BILLING_READS)(
    'holds an api token to the day on %s',
    async (path) => {
      await spendTheDay();

      expectDayRefusal(
        await withToken(request(harness.app.getHttpServer()).get(path)),
      );
    },
  );

  it('holds an api token that reconciles to the day', async () => {
    await spendTheDay();

    expectDayRefusal(
      await withToken(
        request(harness.app.getHttpServer()).post('/billing/reconcile'),
      ),
    );
  });

  it.each(['/billing/portal', '/billing/checkout'])(
    'opens %s for a session and never for an api token',
    async (path) => {
      const body = { priceId: 'price_TestUltimateMonthly' };

      const refused = await withToken(
        request(harness.app.getHttpServer()).post(path).send(body),
      ).expect(403);

      expect((refused.body as ApiErrorEnvelope).message).toContain(
        'needs a signed in session',
      );
      await harness.owner.post(path).send(body).expect(200);
    },
  );

  it('still reconciles for an api token with write scope', async () => {
    await withToken(
      request(harness.app.getHttpServer()).post('/billing/reconcile'),
    ).expect(200);
  });

  it('serves a token that comes beside a session as the session', async () => {
    await spendTheDay();

    await withToken(harness.owner.get('/auth/me')).expect(200);
  });

  it('lets a member read the plan but not change it', async () => {
    const cookie = await sessionOf('member');
    await spendTheDay();
    const server = harness.app.getHttpServer();

    for (const path of BILLING_READS) {
      await request(server).get(path).set('Cookie', cookie).expect(200);
    }
    for (const path of BILLING_WRITES) {
      await request(server).post(path).set('Cookie', cookie).expect(403);
    }
  });

  it.each(['owner', 'member'] as const)(
    'signs the %s out and ends the session',
    async (role) => {
      const cookie = await sessionOf(role);
      await spendTheDay();

      const signedOut = await signOut(cookie).expect(204);

      expect(signedOut.headers['set-cookie']).toEqual([
        expect.stringContaining(`${SESSION_COOKIE}=;`),
      ]);
      await request(harness.app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', cookie)
        .expect(401);
    },
  );

  it('never counts a sign out of a session towards the day', async () => {
    await signOut(await sessionOf('owner')).expect(204);

    expect(await spendDayBudget(harness.app, REQUESTS_PER_DAY)).toBe(0);
  });

  it('holds an api token that signs out to the day', async () => {
    await spendTheDay();

    expectDayRefusal(
      await withToken(
        request(harness.app.getHttpServer()).post('/auth/logout'),
      ),
    );
  });

  it('still holds a sign out to the minute', async () => {
    await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
    const cookie = await sessionOf('owner');
    await harness.owner.post('/billing/reconcile').expect(200);
    await spendTheDay();
    expect(await spendWriteBudget(harness.app, WRITES_PER_MINUTE)).toBe(1);

    const refused = await signOut(cookie).expect(429);

    expect((refused.body as ApiErrorEnvelope).rateLimit).toMatchObject({
      window: 'minute',
      rateClass: 'write',
      limit: WRITES_PER_MINUTE,
    });
  });

  it('keeps the minute free while a script keeps sending', async () => {
    await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
    await spendTheDay();
    await spendReadBudget(harness.app, READS_PER_MINUTE - 1);

    for (let sent = 0; sent < 5; sent += 1) {
      expectDayRefusal(
        await withToken(request(harness.app.getHttpServer()).get('/apps')),
      );
    }

    await spendDayBudget(harness.app, 0);
    const served = await harness.owner.get('/apps').expect(200);
    expect(served.headers['ratelimit-remaining']).toBe('0');
  });

  it('still holds the billing reads to the minute', async () => {
    await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
    await harness.owner.get('/auth/plan').expect(200);
    await spendTheDay();
    await spendReadBudget(harness.app, READS_PER_MINUTE);

    const refused = await harness.owner.get('/auth/me').expect(429);

    expect((refused.body as ApiErrorEnvelope).rateLimit).toMatchObject({
      window: 'minute',
      rateClass: 'read',
      limit: READS_PER_MINUTE,
    });
  });

  describe('stopping an api token', () => {
    const PASSWORD = 'the current password';
    const NEXT_PASSWORD = 'the password after it';
    const PASSWORD_ATTEMPTS_PER_MINUTE = 10;
    const LEAKED_TOKEN = `asob_${'leaked'.padEnd(48, '5')}`;
    const ROLES = ['owner', 'member'] as const;

    const seedPerson = async (role: (typeof ROLES)[number]) => {
      const user = await harness.prisma.user.create({
        data: {
          workspaceId: WORKSPACE,
          email: `leaked-${role}@billing.example.com`,
          passwordHash: await argon2.hash(PASSWORD),
          role,
          tokens: {
            create: {
              name: 'leaked',
              scope: 'write',
              tokenHash: sha256(LEAKED_TOKEN),
              prefix: LEAKED_TOKEN.slice(0, 12),
            },
          },
        },
        include: { tokens: true },
      });
      const auth = harness.app.get(AuthService);
      return {
        id: user.id,
        tokenId: user.tokens[0].id,
        cookie: `${SESSION_COOKIE}=${await auth.openSession(user)}`,
        secondCookie: `${SESSION_COOKIE}=${await auth.openSession(user)}`,
      };
    };

    const seedColleague = () =>
      harness.prisma.user.create({
        data: {
          workspaceId: WORKSPACE,
          email: 'leaked-colleague@billing.example.com',
          passwordHash: 'password-login-unused',
          role: 'member',
        },
      });

    const as = (cookie: string) => {
      const server = harness.app.getHttpServer();
      return {
        get: (path: string) => request(server).get(path).set('Cookie', cookie),
        post: (path: string) =>
          request(server).post(path).set('Cookie', cookie),
        delete: (path: string) =>
          request(server).delete(path).set('Cookie', cookie),
      };
    };

    const withLeakedToken = () => {
      const server = harness.app.getHttpServer();
      const authorization = `Bearer ${LEAKED_TOKEN}`;
      return {
        get: (path: string) =>
          request(server).get(path).set('Authorization', authorization),
        post: (path: string) =>
          request(server).post(path).set('Authorization', authorization),
        delete: (path: string) =>
          request(server).delete(path).set('Authorization', authorization),
      };
    };

    const changePassword = (cookie: string, current = PASSWORD) =>
      as(cookie).post('/auth/password').send({ current, next: NEXT_PASSWORD });

    afterEach(() =>
      harness.prisma.user.deleteMany({
        where: { email: { startsWith: 'leaked-' } },
      }),
    );

    describe.each(LIMITS)(
      'past the $window limit of the workspace',
      ({ window, limit, spend }) => {
        it.each(ROLES)('lets the %s find and revoke it', async (role) => {
          const { cookie, tokenId } = await seedPerson(role);
          await spend();

          const listed = await as(cookie).get('/auth/tokens').expect(200);
          expect(listed.body).toEqual([
            expect.objectContaining({ id: tokenId }),
          ]);
          await as(cookie).delete(`/auth/tokens/${tokenId}`).expect(204);

          await withLeakedToken().get('/apps').expect(401);
        });

        it.each(ROLES)(
          'lets the %s change the password, which ends every token and session',
          async (role) => {
            const { cookie } = await seedPerson(role);
            await spend();

            const changed = await changePassword(cookie).expect(200);

            await withLeakedToken().get('/apps').expect(401);
            await as(cookie).get('/auth/me').expect(401);
            await as(sessionCookieOf(changed)).get('/auth/me').expect(200);
          },
        );

        it('lets the owner remove the member it belongs to', async () => {
          const { id } = await seedPerson('member');
          await spend();

          const team = await harness.owner.get('/workspace/team').expect(200);
          expect((team.body as WorkspaceTeam).members).toContainEqual(
            expect.objectContaining({ id }),
          );
          await harness.owner.delete(`/workspace/members/${id}`).expect(204);

          await withLeakedToken().get('/apps').expect(401);
        });

        it.each(ROLES)('signs the %s out', async (role) => {
          const { cookie } = await seedPerson(role);
          await spend();

          await signOut(cookie).expect(204);
        });

        it.each(BILLING_READS)('answers a member on %s', async (path) => {
          const { cookie } = await seedPerson('member');
          await spend();

          await as(cookie).get(path).expect(200);
        });

        it('serves the token as the person when a session comes with it', async () => {
          const { cookie } = await seedPerson('member');
          await spend();

          await as(cookie)
            .get('/auth/me')
            .set('Authorization', `Bearer ${LEAKED_TOKEN}`)
            .expect(200);
        });

        it('refuses the token itself and every other route of a session', async () => {
          const { cookie } = await seedPerson('owner');
          const ended = await sessionOf('owner');
          await signOut(ended).expect(204);
          await spend();

          const refused = await Promise.all([
            withLeakedToken().get('/auth/tokens'),
            withLeakedToken().get('/workspace/team'),
            withLeakedToken().get('/auth/me').set('Cookie', ended),
            as(cookie).get('/apps'),
          ]);

          for (const response of refused) {
            expectRefusal(response, { window, limit });
          }
        });
      },
    );

    it('never counts these routes of a session towards the day', async () => {
      const { cookie, tokenId } = await seedPerson('owner');
      const colleague = await seedColleague();

      await as(cookie).get('/auth/tokens').expect(200);
      await as(cookie).delete(`/auth/tokens/${tokenId}`).expect(204);
      await as(cookie).get('/workspace/team').expect(200);
      await as(cookie).delete(`/workspace/members/${colleague.id}`).expect(204);
      await changePassword(cookie).expect(200);

      expect(await spendDayBudget(harness.app, REQUESTS_PER_DAY)).toBe(0);
    });

    it('never lets the token revoke itself or remove a member', async () => {
      const { id, tokenId } = await seedPerson('owner');
      await spendTheDay();

      await withLeakedToken().delete(`/auth/tokens/${tokenId}`).expect(403);
      await withLeakedToken().delete(`/workspace/members/${id}`).expect(403);
    });

    it('never lets a member remove another person', async () => {
      const { cookie } = await seedPerson('member');
      const colleague = await seedColleague();
      await spendTheDay();

      await as(cookie).delete(`/workspace/members/${colleague.id}`).expect(403);
    });

    it('keeps refusing a new token and an invitation', async () => {
      await spendTheDay();

      expectDayRefusal(
        await harness.owner.post('/auth/tokens').send({ name: 'another' }),
      );
      expectDayRefusal(
        await harness.owner
          .post('/workspace/invites')
          .send({ email: 'invited@billing.example.com' }),
      );
    });

    it('survives a token that keeps sending until the minute refuses it', async () => {
      await awaitBurnHeadroom();
      const { cookie, tokenId } = await seedPerson('owner');
      const write = () => withLeakedToken().post('/apps').send({});
      for (let sent = 0; sent < WRITES_PER_MINUTE; sent += 1) {
        await write().expect(400);
      }
      expectRefusal(await write(), {
        window: 'minute',
        limit: WRITES_PER_MINUTE,
      });

      await as(cookie).delete(`/auth/tokens/${tokenId}`).expect(204);

      await write().expect(401);
    });

    it('holds each person to a minute of their own', async () => {
      await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
      const { id, cookie, secondCookie } = await seedPerson('member');
      await as(cookie).get('/auth/tokens').expect(200);
      await as(cookie).delete('/auth/tokens/unknown').expect(204);
      const person = `person:${id}`;
      expect(await spendReadBudget(harness.app, READS_PER_MINUTE, person)).toBe(
        1,
      );
      expect(
        await spendWriteBudget(harness.app, WRITES_PER_MINUTE, person),
      ).toBe(1);

      for (const session of [cookie, secondCookie]) {
        expectRefusal(await as(session).get('/auth/me'), {
          window: 'minute',
          rateClass: 'read',
          limit: READS_PER_MINUTE,
        });
        expectRefusal(await as(session).delete('/auth/tokens/unknown'), {
          window: 'minute',
          rateClass: 'write',
          limit: WRITES_PER_MINUTE,
        });
      }

      await harness.owner.get('/workspace/team').expect(200);
      await harness.owner.delete(`/workspace/members/${id}`).expect(204);
    });

    it('holds each person to parallel places of their own', async () => {
      const { id, cookie } = await seedPerson('member');
      await holdPlaces(harness.app, PARALLEL_PLACES, `person:${id}`);

      expectRefusal(await as(cookie).get('/auth/me'), {
        window: 'concurrent',
        limit: PARALLEL_PLACES,
      });

      await harness.owner.delete(`/workspace/members/${id}`).expect(204);
    });

    it('never counts these routes of a session towards the minute of the workspace', async () => {
      const { cookie } = await seedPerson('owner');

      await as(cookie).get('/auth/tokens').expect(200);
      await as(cookie).delete('/auth/tokens/unknown').expect(204);

      expect(
        await spendReadBudget(harness.app, READS_PER_MINUTE, WORKSPACE),
      ).toBe(0);
      expect(
        await spendWriteBudget(harness.app, WRITES_PER_MINUTE, WORKSPACE),
      ).toBe(0);
    });

    it('still limits the guesses at the current password', async () => {
      const { cookie } = await seedPerson('owner');
      await spendTheDay();

      for (let sent = 0; sent < PASSWORD_ATTEMPTS_PER_MINUTE; sent += 1) {
        await changePassword(cookie, 'a wrong password').expect(401);
      }

      await changePassword(cookie).expect(429);
    });
  });
});
