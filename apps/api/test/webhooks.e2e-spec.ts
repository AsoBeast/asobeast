import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import {
  ApiErrorEnvelope,
  FUNNEL_SPIKE_EVENTS,
  WebhookItem,
  WebhookTestResult,
} from '@asobeast/shared';
import { App } from 'supertest/types';

import { AppModule } from '../src/app.module';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  obliterateQueues,
  settleBootRegistration,
} from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { ownerAgent, useCookies } from './helpers/session';

const mockFetch = jest.fn<Promise<unknown>, unknown[]>();
jest.mock('undici', () => ({
  ...jest.requireActual<Record<string, unknown>>('undici'),
  fetch: (...args: unknown[]) => mockFetch(...args),
}));

describe('WebhooksController (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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
    mockFetch.mockReset();
    await clearRateLimitCounters(app);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "Webhook" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('runs the full crud round trip and masks the secret', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['metadata.changed', 'rank.dropped'],
        secret: 'supersecret',
      })
      .expect(201);

    const webhook = created.body as WebhookItem;
    expect(webhook.hasSecret).toBe(true);
    expect(webhook).not.toHaveProperty('secret');
    expect(webhook.active).toBe(true);
    expect(webhook.events).toEqual(['metadata.changed', 'rank.dropped']);
    expect(webhook.channel).toBe('generic');

    const listed = await api.get('/webhooks').expect(200);
    expect(listed.body as WebhookItem[]).toHaveLength(1);
    expect((listed.body as WebhookItem[])[0].channel).toBe('generic');

    const patched = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ active: false, secret: '' })
      .expect(200);
    const updated = patched.body as WebhookItem;
    expect(updated.active).toBe(false);
    expect(updated.hasSecret).toBe(false);

    await api.delete(`/webhooks/${webhook.id}`).expect(204);
    const empty = await api.get('/webhooks').expect(200);
    expect(empty.body as WebhookItem[]).toHaveLength(0);
  });

  it('answers the chat tool a webhook url reaches', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.slack.com/services/T1/B2/x',
        events: ['rank.dropped'],
      })
      .expect(201);
    expect((created.body as WebhookItem).channel).toBe('slack');

    const listed = await api.get('/webhooks').expect(200);
    expect((listed.body as WebhookItem[])[0].channel).toBe('slack');

    const moved = await api
      .patch(`/webhooks/${(created.body as WebhookItem).id}`)
      .send({ url: 'https://discord.com/api/webhooks/123/abc' })
      .expect(200);
    expect((moved.body as WebhookItem).channel).toBe('discord');
  });

  it.each([
    [
      'https://api.telegram.org/bot123:ABC/sendMessage',
      'a telegram url needs the chat to post to: add ?chat_id=<id> after sendMessage',
    ],
    [
      'https://contoso.webhook.office.com/webhookb2/abc',
      'office 365 connector urls stopped delivering in may 2026; create a workflow with the "send webhook alerts to a channel" template and paste its url',
    ],
  ])('refuses %s with the fix in the message', async (url, message) => {
    const response = await api
      .post('/webhooks')
      .send({ url, events: ['rank.dropped'] })
      .expect(400);

    expect((response.body as { message: string }).message).toBe(message);
  });

  it('accepts the milestone, first rank and overtake events', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.milestone', 'rank.first', 'rank.overtaken'],
      })
      .expect(201);

    expect((created.body as WebhookItem).events).toEqual([
      'rank.milestone',
      'rank.first',
      'rank.overtaken',
    ]);
  });

  it('accepts, keeps and replaces the star filter of a new review webhook', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['review.new'],
        reviewScores: [2, 1],
      })
      .expect(201);
    const webhook = created.body as WebhookItem;
    expect(webhook).toMatchObject({
      events: ['review.new'],
      reviewScores: [1, 2],
    });

    const listed = await api.get('/webhooks').expect(200);
    expect((listed.body as WebhookItem[])[0].reviewScores).toEqual([1, 2]);

    const kept = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ events: ['review.new', 'rank.dropped'] })
      .expect(200);
    expect((kept.body as WebhookItem).reviewScores).toEqual([1, 2]);

    const replaced = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ reviewScores: [5] })
      .expect(200);
    expect((replaced.body as WebhookItem).reviewScores).toEqual([5]);

    const everyStar = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ reviewScores: [5, 4, 3, 2, 1] })
      .expect(200);
    expect((everyStar.body as WebhookItem).reviewScores).toEqual([]);

    const narrowed = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ reviewScores: [3] })
      .expect(200);
    expect((narrowed.body as WebhookItem).reviewScores).toEqual([3]);
    const cleared = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ reviewScores: [] })
      .expect(200);
    expect((cleared.body as WebhookItem).reviewScores).toEqual([]);
  });

  it('stores every star for a webhook created without a filter', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['review.new'],
      })
      .expect(201);

    expect((created.body as WebhookItem).reviewScores).toEqual([]);
  });

  it('refuses a star outside one to five with a 400 envelope', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['review.new'],
      })
      .expect(201);
    const webhook = created.body as WebhookItem;

    const response = await api
      .patch(`/webhooks/${webhook.id}?token=secret`)
      .send({ reviewScores: [9] })
      .expect(400);
    const body = response.body as ApiErrorEnvelope;
    expect(body.path).toBe(`/webhooks/${webhook.id}`);
    expect(JSON.stringify(body.message)).toContain('reviewScores');
    await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['review.new'],
        reviewScores: '5',
      })
      .expect(400);
  });

  it('replaces only the events of a signed webhook', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['metadata.changed'],
        secret: 'supersecret',
      })
      .expect(201);
    const webhook = created.body as WebhookItem;

    const patched = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ events: ['rank.milestone'] })
      .expect(200);

    expect(patched.body as WebhookItem).toMatchObject({
      events: ['rank.milestone'],
      hasSecret: true,
    });
    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(stored.secret).toBe('supersecret');
    expect(stored.url).toBe('https://hooks.example.com/asobeast');
  });

  it('subscribes to the store availability events', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['app.delisted', 'app.unlisted_market'],
      })
      .expect(201);
    const webhook = created.body as WebhookItem;
    expect(webhook.events).toEqual(['app.delisted', 'app.unlisted_market']);
    const listed = await api.get('/webhooks').expect(200);
    expect(listed.body as WebhookItem[]).toContainEqual(
      expect.objectContaining({ id: webhook.id }),
    );
    const patched = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ events: ['app.delisted'] })
      .expect(200);
    expect((patched.body as WebhookItem).events).toEqual(['app.delisted']);
  });

  it('subscribes to the store funnel spikes', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: FUNNEL_SPIKE_EVENTS,
      })
      .expect(201);

    expect(created.body).toMatchObject({ events: FUNNEL_SPIKE_EVENTS });
  });

  it('subscribes to competitor rating jumps', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['competitor.rating_spike'],
      })
      .expect(201);

    expect(created.body).toMatchObject({ events: ['competitor.rating_spike'] });
  });

  it('subscribes to rating drops and review spikes', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rating.dropped', 'review.spike'],
        ratingDropTenths: 2,
      })
      .expect(201);
    const webhook = created.body as WebhookItem;
    expect(webhook).toMatchObject({
      events: ['rating.dropped', 'review.spike'],
      ratingDropTenths: 2,
    });
    const listed = await api.get('/webhooks').expect(200);
    expect(listed.body as WebhookItem[]).toContainEqual(
      expect.objectContaining({
        id: webhook.id,
        events: ['rating.dropped', 'review.spike'],
      }),
    );

    const patched = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ events: ['review.spike'] })
      .expect(200);
    expect(patched.body as WebhookItem).toMatchObject({
      events: ['review.spike'],
      ratingDropTenths: 2,
    });
    await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rating.vanished'],
      })
      .expect(400);
  });

  it('settles the default alerts marker on the first creation only', async () => {
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: { defaultAlertsAt: null },
    });
    const marker = async () =>
      (
        await prisma.workspace.findUniqueOrThrow({
          where: { id: DEFAULT_WORKSPACE_ID },
        })
      ).defaultAlertsAt;

    const first = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
      })
      .expect(201);
    const settled = await marker();
    expect(settled).not.toBeNull();

    await api.delete(`/webhooks/${(first.body as WebhookItem).id}`).expect(204);
    await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.first'],
      })
      .expect(201);
    expect(await marker()).toEqual(settled);
  });

  it('stores, answers, patches and clears the rank drop threshold', async () => {
    const plain = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
      })
      .expect(201);
    expect((plain.body as WebhookItem).rankDropThreshold).toBeNull();

    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
        rankDropThreshold: 10,
      })
      .expect(201);
    const webhook = created.body as WebhookItem;
    expect(webhook.rankDropThreshold).toBe(10);
    const listed = await api.get('/webhooks').expect(200);
    expect(listed.body as WebhookItem[]).toContainEqual(
      expect.objectContaining({ id: webhook.id, rankDropThreshold: 10 }),
    );

    const path = `/webhooks/${webhook.id}`;
    const changed = await api
      .patch(path)
      .send({ rankDropThreshold: 3 })
      .expect(200);
    expect(changed.body as WebhookItem).toMatchObject({
      rankDropThreshold: 3,
      events: ['rank.dropped'],
    });
    const kept = await api
      .patch(path)
      .send({ events: ['rank.first'] })
      .expect(200);
    expect((kept.body as WebhookItem).rankDropThreshold).toBe(3);
    const cleared = await api
      .patch(path)
      .send({ rankDropThreshold: null })
      .expect(200);
    expect((cleared.body as WebhookItem).rankDropThreshold).toBeNull();
    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(stored.rankDropThreshold).toBeNull();

    for (const rankDropThreshold of [0, 201, 1.5]) {
      await api
        .post('/webhooks')
        .send({
          url: 'https://hooks.example.com/asobeast',
          events: ['rank.dropped'],
          rankDropThreshold,
        })
        .expect(400);
      await api.patch(path).send({ rankDropThreshold }).expect(400);
    }
  });

  it('stores, answers and patches the rating drop threshold', async () => {
    const plain = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
      })
      .expect(201);
    expect((plain.body as WebhookItem).ratingDropTenths).toBe(1);
    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: (plain.body as WebhookItem).id },
    });
    expect(stored.ratingDropTenths).toBeNull();

    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
        ratingDropTenths: 3,
      })
      .expect(201);
    const webhook = created.body as WebhookItem;
    expect(webhook.ratingDropTenths).toBe(3);
    const listed = await api.get('/webhooks').expect(200);
    expect(listed.body as WebhookItem[]).toContainEqual(
      expect.objectContaining({ id: webhook.id, ratingDropTenths: 3 }),
    );

    const changed = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ ratingDropTenths: 2 })
      .expect(200);
    expect((changed.body as WebhookItem).ratingDropTenths).toBe(2);
    const kept = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ events: ['rank.first'] })
      .expect(200);
    expect((kept.body as WebhookItem).ratingDropTenths).toBe(2);

    for (const ratingDropTenths of [0, 11]) {
      await api
        .patch(`/webhooks/${webhook.id}`)
        .send({ ratingDropTenths })
        .expect(400);
    }
    const after = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(after.ratingDropTenths).toBe(2);
  });

  it('creates a webhook without confirmed drops by default', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
      })
      .expect(201);
    const webhook = created.body as WebhookItem;

    expect(webhook.confirmDrops).toBe(false);
    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(stored.confirmDrops).toBe(false);
  });

  it('keeps confirmed drops through the list and an events patch', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
        confirmDrops: true,
      })
      .expect(201);
    const webhook = created.body as WebhookItem;
    expect(webhook.confirmDrops).toBe(true);

    const listed = await api.get('/webhooks').expect(200);
    expect(listed.body as WebhookItem[]).toEqual([
      expect.objectContaining({ id: webhook.id, confirmDrops: true }),
    ]);

    const patched = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ events: ['rank.milestone'] })
      .expect(200);
    expect(patched.body as WebhookItem).toMatchObject({
      events: ['rank.milestone'],
      confirmDrops: true,
    });
  });

  it('turns confirmed drops off and keeps the url, events and secret', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['rank.dropped'],
        secret: 'supersecret',
        confirmDrops: true,
      })
      .expect(201);
    const webhook = created.body as WebhookItem;

    const patched = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ confirmDrops: false })
      .expect(200);

    expect(patched.body as WebhookItem).toMatchObject({
      url: 'https://hooks.example.com/asobeast',
      events: ['rank.dropped'],
      hasSecret: true,
      confirmDrops: false,
    });
    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(stored.secret).toBe('supersecret');
    expect(stored.confirmDrops).toBe(false);
  });

  it.each([null, 'yes'])(
    'refuses confirmDrops %p on create and on patch',
    async (confirmDrops) => {
      await api
        .post('/webhooks')
        .send({
          url: 'https://hooks.example.com/asobeast',
          events: ['rank.dropped'],
          confirmDrops,
        })
        .expect(400);
      const created = await api
        .post('/webhooks')
        .send({
          url: 'https://hooks.example.com/asobeast',
          events: ['rank.dropped'],
          confirmDrops: true,
        })
        .expect(201);
      const webhook = created.body as WebhookItem;

      await api
        .patch(`/webhooks/${webhook.id}`)
        .send({ confirmDrops })
        .expect(400);

      const stored = await prisma.webhook.findUniqueOrThrow({
        where: { id: webhook.id },
      });
      expect(stored.confirmDrops).toBe(true);
    },
  );

  it('rejects an invalid url', async () => {
    await api
      .post('/webhooks')
      .send({ url: 'not-a-url', events: ['metadata.changed'] })
      .expect(400);
  });

  it.each([
    'http://127.0.0.1/hook',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/hook',
    'http://[::ffff:169.254.169.254]/hook',
    'http://10.0.0.5:8080/hook',
  ])('refuses %s as a webhook target', async (url) => {
    const response = await api
      .post('/webhooks')
      .send({ url, events: ['metadata.changed'] })
      .expect(400);
    expect((response.body as ApiErrorEnvelope).message).toMatch(
      /private|reserved|inside this network/,
    );
    expect(await prisma.webhook.count()).toBe(0);
  });

  it.each(['http://localhost:4000/webhooks', 'http://printer.local/hook'])(
    'refuses the local hostname %s as a webhook target',
    async (url) => {
      await api
        .post('/webhooks')
        .send({ url, events: ['metadata.changed'] })
        .expect(400);
      expect(await prisma.webhook.count()).toBe(0);
    },
  );

  it.each([
    'http://hooks:8080/x',
    'http://n8n:5678/webhook/asobeast',
    'http://my_hooks:8080/x',
    'http://LOCALHOST:8080/x',
    'http://0.0.0.0:8080/x',
    'http://printer.local。/x',
  ])('explains that %s stays inside the network', async (url) => {
    const response = await api
      .post('/webhooks')
      .send({ url, events: ['metadata.changed'] })
      .expect(400);
    const { message } = response.body as ApiErrorEnvelope;
    expect(message).toMatch(/private|reserved|inside this network/);
    expect(message).not.toMatch(/must be a URL address/);
    expect(await prisma.webhook.count()).toBe(0);
  });

  it('refuses to move an existing webhook onto a bare hostname', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['metadata.changed'],
      })
      .expect(201);
    const webhook = created.body as WebhookItem;

    const response = await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ url: 'http://hooks:8080/x' })
      .expect(400);
    expect((response.body as ApiErrorEnvelope).message).toMatch(
      /inside this network/,
    );

    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(stored.url).toBe('https://hooks.example.com/asobeast');
  });

  it('refuses to move an existing webhook onto a private target', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['metadata.changed'],
      })
      .expect(201);
    const webhook = created.body as WebhookItem;

    await api
      .patch(`/webhooks/${webhook.id}`)
      .send({ url: 'http://169.254.169.254/latest/meta-data/' })
      .expect(400);

    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(stored.url).toBe('https://hooks.example.com/asobeast');
  });

  it.each([{ url: null }, { events: null }, { active: null }])(
    'rejects a null field when updating a webhook: %o',
    async (patch) => {
      const created = await api
        .post('/webhooks')
        .send({
          url: 'https://hooks.example.com/asobeast',
          events: ['metadata.changed'],
        })
        .expect(201);
      const webhook = created.body as WebhookItem;

      const response = await api
        .patch(`/webhooks/${webhook.id}`)
        .send(patch)
        .expect(400);
      expect((response.body as ApiErrorEnvelope).statusCode).toBe(400);

      const stored = await prisma.webhook.findUniqueOrThrow({
        where: { id: webhook.id },
      });
      expect(stored.url).toBe('https://hooks.example.com/asobeast');
      expect(stored.events).toEqual(['metadata.changed']);
      expect(stored.active).toBe(true);
    },
  );

  it('rejects an unknown event name', async () => {
    await api
      .post('/webhooks')
      .send({ url: 'https://hooks.example.com', events: ['nope'] })
      .expect(400);
  });

  it('returns a 404 envelope for an unknown webhook id', async () => {
    const response = await api
      .patch('/webhooks/missing')
      .send({ active: false })
      .expect(404);
    const body = response.body as ApiErrorEnvelope;
    expect(body.statusCode).toBe(404);
  });

  it('delivers a sample payload through the test endpoint', async () => {
    const created = await api
      .post('/webhooks')
      .send({
        url: 'https://hooks.example.com/asobeast',
        events: ['metadata.changed'],
      })
      .expect(201);
    const webhook = created.body as WebhookItem;

    mockFetch.mockResolvedValue({ ok: true, status: 200 });
    const response = await api.post(`/webhooks/${webhook.id}/test`).expect(201);
    expect(response.body as WebhookTestResult).toEqual({
      delivered: true,
      status: 200,
    });
    const [target] = mockFetch.mock.calls[0] as [URL];
    expect(target.toString()).toBe('https://hooks.example.com/asobeast');
  });

  it.each([
    [
      'https://prod-21.westeurope.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?sig=SECRET',
      'attachments',
    ],
    [
      'https://api.telegram.org/bot123:SECRET/sendMessage?chat_id=-100',
      'chat_id',
    ],
  ])(
    'tests %s with its own body and keeps its token for delivery',
    async (url, key) => {
      const created = await api
        .post('/webhooks')
        .send({ url, events: ['metadata.changed'] })
        .expect(201);
      mockFetch.mockResolvedValue({ ok: true, status: 202 });

      await api
        .post(`/webhooks/${(created.body as WebhookItem).id}/test`)
        .expect(201);

      const [target, init] = mockFetch.mock.calls[0] as [URL, { body: string }];
      expect(target.toString()).toContain('SECRET');
      expect(JSON.parse(init.body)).toHaveProperty(key);
    },
  );

  it('stores an empty star filter for a webhook created without one', async () => {
    const webhook = await prisma.webhook.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        url: 'https://hooks.example.com/asobeast',
        events: ['review.negative'],
      },
    });

    const stored = await prisma.webhook.findUniqueOrThrow({
      where: { id: webhook.id },
    });
    expect(stored.reviewScores).toEqual([]);
  });

  it('reports a private target as undelivered without reaching the network', async () => {
    const webhook = await prisma.webhook.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        url: 'http://169.254.169.254/latest/meta-data/',
        events: ['metadata.changed'],
      },
    });

    const response = await api.post(`/webhooks/${webhook.id}/test`).expect(201);
    expect(response.body as WebhookTestResult).toEqual({
      delivered: false,
      status: null,
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
