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
import type { ApiErrorEnvelope } from '@asobeast/shared';
import { Queue } from 'bullmq';
import { ReplyError } from 'ioredis';
import Stripe from 'stripe';
import request from 'supertest';
import { App } from 'supertest/types';
import {
  STRIPE_API_VERSION,
  STRIPE_CLIENT,
} from '../src/billing/stripe.client';
import { QUEUES } from '../src/jobs/jobs.types';
import { FailFastRedis } from '../src/redis/fail-fast-redis';
import { restoreAuthEnv } from './helpers/auth-env';
import { fakeStripe } from './helpers/fake-stripe';
import { startRedisOutage, type RedisOutage } from './helpers/redis-outage';
import { testDb } from './helpers/test-db';
import { isolateQueues, obliterateQueues } from './obliterate-queues';

const WORKSPACE = 'ws_stripe_fixture';
const CUSTOMER = 'cus_TestWorkspace1';
const ANSWER_DEADLINE_MS = 3_000;
const RECOVERY_DEADLINE_MS = 15_000;
const RECOVERY_POLL_MS = 250;
const RedisReplyError = ReplyError as new (message: string) => Error;
const REFUSED_WRITE = "OOM command not allowed when used memory > 'maxmemory'.";

const event = JSON.parse(
  readFileSync(
    join(__dirname, 'fixtures', 'stripe', 'customer.subscription.created.json'),
    'utf8',
  ),
) as Stripe.Event;

async function eventually(isDone: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + RECOVERY_DEADLINE_MS;
  while (Date.now() < deadline) {
    if (await isDone()) return;
    await new Promise((resolve) => setTimeout(resolve, RECOVERY_POLL_MS));
  }
  throw new Error('redis came back and the delivery never settled');
}

describe('Stripe webhook during a redis outage (e2e)', () => {
  jest.setTimeout(45_000);

  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let outage: RedisOutage;
  let queue: Queue;
  const signer = new Stripe(TEST_STRIPE_SECRET_KEY, {
    apiVersion: STRIPE_API_VERSION,
  });
  const upstreamPort = Number(process.env.REDIS_PORT);

  const deliver = (signature?: string) => {
    const payload = JSON.stringify(event);
    return request(app.getHttpServer())
      .post('/billing/webhook')
      .set(
        'stripe-signature',
        signature ??
          signer.webhooks.generateTestHeaderString({
            payload,
            secret: TEST_STRIPE_WEBHOOK_SECRET,
          }),
      )
      .set('Content-Type', 'application/json')
      .send(payload)
      .timeout({ response: ANSWER_DEADLINE_MS, deadline: ANSWER_DEADLINE_MS });
  };

  const expectRefused = async (signature?: string) => {
    const response = await deliver(signature).expect(503);
    const { retryAfterSeconds } = response.body as ApiErrorEnvelope;
    expect(retryAfterSeconds).toBeGreaterThan(0);
    expect(response.headers['retry-after']).toBe(String(retryAfterSeconds));
  };

  const isTaken = () =>
    deliver().then(
      ({ status }) => status === 200,
      () => false,
    );

  const storedEvent = () =>
    prisma.billingEvent.findUnique({ where: { id: event.id } });

  const whileRedisIsDown = async (work: () => Promise<void>) => {
    await outage.sever();
    try {
      await work();
    } finally {
      await outage.restore();
    }
  };

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    outage = await startRedisOutage(upstreamPort);
    process.env.REDIS_PORT = String(outage.port);
    const { AppModule } = await import('../src/app.module');

    const stripe = fakeStripe();
    const subscription = event.data.object as Stripe.Subscription;
    stripe.subscriptionStore.set(subscription.id, subscription);
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(STRIPE_CLIENT)
      .useValue(stripe)
      .compile();
    app = moduleFixture.createNestApplication<App>({ rawBody: true });
    await app.init();
    await isolateQueues(app, QUEUES.BILLING);
    queue = app.get<Queue>(getQueueToken(QUEUES.BILLING), { strict: false });
    prisma = testDb();
  }, 60_000);

  beforeEach(async () => {
    await prisma.billingEvent.deleteMany({});
    await prisma.workspace.deleteMany({ where: { id: WORKSPACE } });
    await prisma.workspace.create({
      data: {
        id: WORKSPACE,
        name: 'Stripe during an outage',
        plan: 'free',
        billingCustomerId: CUSTOMER,
        firstPaidAt: new Date('2026-09-01T00:00:00.000Z'),
      },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await outage.restore().catch(() => undefined);
    await prisma.billingEvent.deleteMany({});
    await prisma.workspace.deleteMany({ where: { id: WORKSPACE } });
    await obliterateQueues(app);
    await app.close();
    await outage.stop();
    process.env.REDIS_PORT = String(upstreamPort);
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('refuses a delivery at once and applies its repeat once redis returns', async () => {
    await whileRedisIsDown(async () => {
      await expectRefused();
      await expect(storedEvent()).resolves.toBeNull();
    });

    await eventually(isTaken);
    await eventually(async () => (await storedEvent())?.outcome === 'applied');
    const applied = await storedEvent();
    await deliver().expect(200);

    await expect(storedEvent()).resolves.toEqual(applied);
    await expect(
      prisma.workspace.findUniqueOrThrow({ where: { id: WORKSPACE } }),
    ).resolves.toMatchObject({ plan: 'indie', subscriptionStatus: 'active' });
  });

  it('refuses a forged delivery and one it already applied the same way while redis is down', async () => {
    const applied = await prisma.billingEvent.create({
      data: {
        id: event.id,
        type: event.type,
        createdAt: new Date(event.created * 1000),
        payload: {},
        processedAt: new Date('2026-12-01T00:00:00.000Z'),
        outcome: 'applied',
      },
    });

    await whileRedisIsDown(async () => {
      await expectRefused('t=1,v1=forged');
      await expectRefused();
    });

    await expect(storedEvent()).resolves.toEqual(applied);
  });

  it('refuses a delivery while redis takes no writes', async () => {
    const refused = new RedisReplyError(REFUSED_WRITE);
    jest
      .spyOn(app.get(FailFastRedis, { strict: false }).client, 'set')
      .mockRejectedValue(refused);
    const add = jest.spyOn(queue, 'add').mockRejectedValue(refused);

    await expectRefused();

    await expect(storedEvent()).resolves.toBeNull();
    expect(add).not.toHaveBeenCalled();
  });
});
