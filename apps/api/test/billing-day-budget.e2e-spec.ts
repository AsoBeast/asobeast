import './helpers/enable-billing';
import './helpers/enable-stripe';
import {
  PLAN_LIMITS,
  SESSION_COOKIE,
  type ApiErrorEnvelope,
} from '@asobeast/shared';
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
import { OWNER } from './helpers/session';
import {
  spendDayBudget,
  spendReadBudget,
  spendWriteBudget,
} from './obliterate-queues';

const DAY_MS = 24 * 60 * 60 * 1000;
const REQUESTS_PER_DAY = PLAN_LIMITS.indie.apiRequestsPerDay as number;
const READS_PER_MINUTE = PLAN_LIMITS.indie.apiRequestsPerMinute as number;
const WRITES_PER_MINUTE = PLAN_LIMITS.indie.apiWritesPerMinute as number;
const OWNER_TOKEN = `asob_${'dayowner'.padEnd(48, '3')}`;
const BILLING_READS = ['/auth/me', '/auth/plan', '/billing/catalog'];
const BILLING_WRITES = [
  '/billing/checkout',
  '/billing/portal',
  '/billing/reconcile',
];

describe('Billing and sign out past the day budget (e2e)', () => {
  jest.setTimeout(30_000);

  let harness: BillingHarness;

  const spendTheDay = async () => {
    await harness.owner.get('/apps').expect(200);
    expect(await spendDayBudget(harness.app, REQUESTS_PER_DAY)).toBe(1);
  };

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

  const expectDayRefusal = (response: request.Response) => {
    expect(response.status).toBe(429);
    expect((response.body as ApiErrorEnvelope).rateLimit).toMatchObject({
      window: 'day',
      limit: REQUESTS_PER_DAY,
      upgradeTo: 'ultimate',
    });
  };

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

  it('opens the billing portal', async () => {
    await spendTheDay();

    await harness.owner.post('/billing/portal').expect(200);
  });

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

    const served = await harness.owner.get('/auth/me').expect(200);
    expect(served.headers['ratelimit-remaining']).toBe('0');
  });

  it('still holds the billing reads to the minute', async () => {
    await awaitBurnHeadroom(SHORT_BURN_HEADROOM_SECONDS);
    await spendTheDay();
    await spendReadBudget(harness.app, READS_PER_MINUTE);

    const refused = await harness.owner.get('/auth/me').expect(429);

    expect((refused.body as ApiErrorEnvelope).rateLimit).toMatchObject({
      window: 'minute',
      rateClass: 'read',
      limit: READS_PER_MINUTE,
    });
  });
});
