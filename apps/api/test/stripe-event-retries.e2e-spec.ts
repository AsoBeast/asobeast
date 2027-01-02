import {
  TEST_STRIPE_SECRET_KEY,
  TEST_STRIPE_WEBHOOK_SECRET,
} from './helpers/enable-stripe';
import { execSync } from 'child_process';
import { readFileSync } from 'fs';
import { join } from 'path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Job, Queue } from 'bullmq';
import Stripe from 'stripe';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { BillingWebhookService } from '../src/billing/billing-webhook.service';
import {
  STRIPE_API_VERSION,
  STRIPE_CLIENT,
} from '../src/billing/stripe.client';
import { QUEUES } from '../src/jobs/jobs.types';
import { restoreAuthEnv } from './helpers/auth-env';
import { fakeStripe, type FakeStripe } from './helpers/fake-stripe';
import { testDb } from './helpers/test-db';
import { isolateQueues, obliterateQueues } from './obliterate-queues';

const WORKSPACE = 'ws_stripe_fixture';
const CUSTOMER = 'cus_TestWorkspace1';
const SETTLE_DEADLINE_MS = 10_000;
const SETTLE_POLL_MS = 25;
const TWO_HOURS_MS = 2 * 60 * 60_000;
const UNKNOWN_PRICE = 'price_mystery';

const event = JSON.parse(
  readFileSync(
    join(__dirname, 'fixtures', 'stripe', 'customer.subscription.created.json'),
    'utf8',
  ),
) as Stripe.Event;
const subscription = event.data.object as Stripe.Subscription;
const JOB_ID = `billing~${event.id}`;

function onPrice(priceId: string): Stripe.Subscription {
  const moved = structuredClone(subscription);
  moved.items.data[0].price = {
    ...moved.items.data[0].price,
    id: priceId,
    lookup_key: null,
    metadata: {},
  };
  return moved;
}

async function eventually<T>(read: () => Promise<T | false>): Promise<T> {
  const deadline = Date.now() + SETTLE_DEADLINE_MS;
  while (Date.now() < deadline) {
    const settled = await read();
    if (settled) return settled;
    await new Promise((resolve) => setTimeout(resolve, SETTLE_POLL_MS));
  }
  throw new Error('the billing job never settled');
}

describe('Stripe event retries (e2e)', () => {
  jest.setTimeout(45_000);

  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let queue: Queue;
  let fake: FakeStripe;
  const signer = new Stripe(TEST_STRIPE_SECRET_KEY, {
    apiVersion: STRIPE_API_VERSION,
  });

  const deliver = async () => {
    const payload = JSON.stringify(event);
    await request(app.getHttpServer())
      .post('/billing/webhook')
      .set(
        'stripe-signature',
        signer.webhooks.generateTestHeaderString({
          payload,
          secret: TEST_STRIPE_WEBHOOK_SECRET,
        }),
      )
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(200);
  };

  const stripeIsDown = () =>
    jest
      .spyOn(fake.subscriptions, 'retrieve')
      .mockRejectedValue(new Error('stripe is unreachable'));

  const storedEvent = () =>
    prisma.billingEvent.findUniqueOrThrow({ where: { id: event.id } });

  const plan = async () =>
    (await prisma.workspace.findUniqueOrThrow({ where: { id: WORKSPACE } }))
      .plan;

  const jobAfterAttempt = (attempt: number, jobId = JOB_ID): Promise<Job> =>
    eventually(async () => {
      const job = (await queue.getJob(jobId)) as Job | undefined;
      if (job?.attemptsMade !== attempt) return false;
      return ((await job.isDelayed()) || (await job.isFailed())) && job;
    });

  const retryUntilGivenUp = async (jobId = JOB_ID): Promise<number> => {
    let waited = 0;
    for (let attempt = 1; ; attempt += 1) {
      const job = await jobAfterAttempt(attempt, jobId);
      if (await job.isFailed()) return waited;
      waited += job.delay;
      await job.promote();
    }
  };

  const replay = async (): Promise<string> => {
    await app.get(BillingWebhookService).replay(event.id, WORKSPACE);
    const replayed = (await queue.getJobs()).find(({ id }) =>
      id?.startsWith(`${JOB_ID}~replay-`),
    );
    if (!replayed?.id) throw new Error('the replay queued no job');
    return replayed.id;
  };

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    fake = fakeStripe();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(STRIPE_CLIENT)
      .useValue(fake)
      .compile();
    app = moduleFixture.createNestApplication<App>({ rawBody: true });
    await app.init();
    await isolateQueues(app, QUEUES.BILLING);
    queue = app.get<Queue>(getQueueToken(QUEUES.BILLING), { strict: false });
    prisma = testDb();
  }, 60_000);

  beforeEach(async () => {
    await isolateQueues(app, QUEUES.BILLING);
    await prisma.billingEvent.deleteMany({});
    await prisma.workspace.deleteMany({ where: { id: WORKSPACE } });
    await prisma.workspace.create({
      data: {
        id: WORKSPACE,
        name: 'Stripe event retries',
        plan: 'free',
        billingCustomerId: CUSTOMER,
        firstPaidAt: new Date('2026-09-01T00:00:00.000Z'),
      },
    });
    fake.reset();
    fake.subscriptionStore.set(subscription.id, subscription);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.billingEvent.deleteMany({});
    await prisma.workspace.deleteMany({ where: { id: WORKSPACE } });
    await obliterateQueues(app);
    await app.close();
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('retries an event for hours while stripe is down', async () => {
    const outage = stripeIsDown();
    await deliver();

    const waited = await retryUntilGivenUp();

    expect(waited).toBeGreaterThan(TWO_HOURS_MS);
    await expect(storedEvent()).resolves.toMatchObject({
      processedAt: null,
      failure: 'stripe is unreachable',
    });
    outage.mockRestore();
  });

  it('applies a resend of an event it gave up on', async () => {
    const outage = stripeIsDown();
    await deliver();
    await retryUntilGivenUp();
    outage.mockRestore();

    await deliver();

    await eventually(async () => (await storedEvent()).outcome === 'applied');
    await expect(storedEvent()).resolves.toMatchObject({ failure: null });
    await expect(plan()).resolves.toBe('indie');
  });

  it('leaves an event that waits for its next attempt alone when it is sent again', async () => {
    stripeIsDown();
    await deliver();
    const waiting = await jobAfterAttempt(1);

    await deliver();

    const after = await jobAfterAttempt(1);
    expect(after.timestamp).toBe(waiting.timestamp);
    await expect(after.isDelayed()).resolves.toBe(true);
    await expect(queue.getJobCounts('waiting', 'active')).resolves.toEqual({
      waiting: 0,
      active: 0,
    });
  });

  it('keeps an event on an unknown price waiting for the replay when it is sent again', async () => {
    fake.subscriptionStore.set(subscription.id, onPrice(UNKNOWN_PRICE));
    await deliver();
    const refused = await jobAfterAttempt(1);
    await expect(refused.isFailed()).resolves.toBe(true);
    fake.subscriptionStore.set(subscription.id, subscription);

    await deliver();

    const after = await jobAfterAttempt(1);
    expect(after.timestamp).toBe(refused.timestamp);
    await expect(storedEvent()).resolves.toMatchObject({
      processedAt: null,
      failure: expect.stringContaining(UNKNOWN_PRICE) as string,
    });

    await replay();

    await eventually(async () => (await storedEvent()).outcome === 'applied');
    await expect(plan()).resolves.toBe('indie');
  });

  it('applies a resend of an event whose replay it gave up on', async () => {
    fake.subscriptionStore.set(subscription.id, onPrice(UNKNOWN_PRICE));
    await deliver();
    await jobAfterAttempt(1);
    fake.subscriptionStore.set(subscription.id, subscription);
    const outage = stripeIsDown();
    await retryUntilGivenUp(await replay());
    outage.mockRestore();

    await deliver();

    await eventually(async () => (await storedEvent()).outcome === 'applied');
    await expect(plan()).resolves.toBe('indie');
  });
});
