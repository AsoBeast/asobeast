import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import type {
  AuthUser,
  RankDroppedPayload,
  WorkspaceInviteCreated,
} from '@asobeast/shared';
import type { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AlertsWorker } from '../src/alerts/alerts.worker';
import { InstantDeliveries } from '../src/alerts/instant-deliveries';
import { MailerService } from '../src/alerts/mailer.service';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { type DeliverEmailPayload, QUEUES } from '../src/jobs/jobs.types';
import { OWNER, sessionCookieOf, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  closeWorkers,
  obliterateQueues,
  settleBootRegistration,
} from './obliterate-queues';

const WARSAW = 'asobeast_tz=Europe%2FWarsaw';
const TOKYO = 'asobeast_tz=Asia%2FTokyo';
const OTHER_WORKSPACE = 'ws_time_zone_other';

const drop: RankDroppedPayload = {
  event: 'rank.dropped',
  occurredAt: '2026-07-11T08:05:00.000Z',
  app: { id: 'app_1', name: 'Habits' },
  keyword: { id: 'kw_1', text: 'habit', store: 'APP_STORE', country: 'us' },
  from: 3,
  to: 40,
  fromDepth: 200,
  toDepth: 200,
  threshold: 5,
};

describe('alert email time zone (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  const send = jest.fn<Promise<void>, [{ to: string; text: string }]>();

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailerService)
      .useValue({ enabled: true, send, origin: null })
      .compile();
    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await settleBootRegistration(app);
    await closeWorkers(app);
    prisma = testDb();
    for (const id of [DEFAULT_WORKSPACE_ID, OTHER_WORKSPACE]) {
      await prisma.workspace.upsert({
        where: { id },
        update: {},
        create: { id, name: id },
      });
    }
  });

  beforeEach(async () => {
    send.mockReset().mockResolvedValue(undefined);
    await clearRateLimitCounters(app);
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User", "WorkspaceInvite", "EmailAlert" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.workspace.delete({ where: { id: OTHER_WORKSPACE } });
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const register = async (cookie = ''): Promise<string> =>
    sessionCookieOf(
      await http()
        .post('/auth/register')
        .set('Cookie', cookie)
        .send(OWNER)
        .expect(201),
    );

  const me = async (...cookies: string[]): Promise<AuthUser> =>
    (await http().get('/auth/me').set('Cookie', cookies.join('; ')).expect(200))
      .body as AuthUser;

  const detected = async (email = OWNER.email): Promise<string | null> =>
    (await prisma.user.findUniqueOrThrow({ where: { email } }))
      .detectedTimeZone;

  const mailedTime = async (email: string): Promise<string | undefined> => {
    const { id } = await prisma.emailAlert.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        email,
        events: ['rank.dropped'],
        confirmedAt: new Date(),
      },
    });
    await app
      .get(WorkspaceContext)
      .runScope({ workspaceId: DEFAULT_WORKSPACE_ID }, () =>
        app.get(InstantDeliveries).enqueue(drop),
      );
    const jobs = await app
      .get<Queue<DeliverEmailPayload>>(getQueueToken(QUEUES.ALERTS), {
        strict: false,
      })
      .getJobs(['wait']);
    const job = jobs.find(({ data }) => data.emailAlertId === id);
    if (!job) throw new Error('no email was queued');
    await app.get(AlertsWorker).process(job);
    await job.remove();
    expect(send.mock.calls[0][0].to).toBe(email);
    return send.mock.calls[0][0].text
      .split('\n')
      .find((line) => line.startsWith('11 Jul 2026'));
  };

  describe('the time an instant alert reads', () => {
    it('follows the zone and the clock a member chose', async () => {
      const session = await register(TOKYO);
      await http()
        .patch('/auth/me/preferences')
        .set('Cookie', session)
        .send({ timeZone: 'Europe/Warsaw', clockFormat: '12h' })
        .expect(200);

      await expect(mailedTime(OWNER.email)).resolves.toBe(
        '11 Jul 2026, 10:05 AM UTC+2 · Days in UTC',
      );
    });

    it('follows the detected zone of a member on automatic', async () => {
      await register(TOKYO);

      await expect(mailedTime('Owner@Example.com')).resolves.toBe(
        '11 Jul 2026, 17:05 UTC+9 · Days in UTC',
      );
    });

    it('stays in UTC for a member who chose UTC', async () => {
      const session = await register(TOKYO);
      await http()
        .patch('/auth/me/preferences')
        .set('Cookie', session)
        .send({ timeZone: 'UTC' })
        .expect(200);

      await expect(mailedTime(OWNER.email)).resolves.toBe(
        '11 Jul 2026, 08:05 UTC',
      );
    });

    it('stays in UTC for an address outside the workspace', async () => {
      await register(TOKYO);

      await expect(mailedTime('client@example.com')).resolves.toBe(
        '11 Jul 2026, 08:05 UTC',
      );
    });

    it('never reads the settings of a member of another workspace', async () => {
      await prisma.user.create({
        data: {
          workspaceId: OTHER_WORKSPACE,
          email: 'stranger@example.com',
          passwordHash: 'x',
          timeZone: 'Asia/Tokyo',
        },
      });

      await expect(mailedTime('stranger@example.com')).resolves.toBe(
        '11 Jul 2026, 08:05 UTC',
      );
    });
  });

  describe('the detected zone', () => {
    it('is stored at registration and never answered', async () => {
      const session = await register(WARSAW);

      await expect(detected()).resolves.toBe('Europe/Warsaw');
      const answer = await me(session);
      expect(answer.timeZone).toBeNull();
      expect(answer).not.toHaveProperty('detectedTimeZone');
    });

    it('is stored when an invitation is accepted', async () => {
      const session = await register();
      const invited = await http()
        .post('/workspace/invites')
        .set('Cookie', session)
        .send({ email: 'teammate@example.com' })
        .expect(201);
      const { acceptPath } = invited.body as WorkspaceInviteCreated;
      await http()
        .post('/workspace/invites/accept')
        .set('Cookie', TOKYO)
        .send({
          token: new URLSearchParams(acceptPath.split('?')[1]).get('token'),
          password: 'anothersecret1',
        })
        .expect(201);

      await expect(detected('teammate@example.com')).resolves.toBe(
        'Asia/Tokyo',
      );
      await expect(detected()).resolves.toBeNull();
    });

    it('is replaced at sign in', async () => {
      await register(WARSAW);

      await http()
        .post('/auth/login')
        .set('Cookie', TOKYO)
        .send(OWNER)
        .expect(200);

      await expect(detected()).resolves.toBe('Asia/Tokyo');
    });

    it('is left alone by a sign in that fails', async () => {
      await register(WARSAW);

      await http()
        .post('/auth/login')
        .set('Cookie', TOKYO)
        .send({ ...OWNER, password: 'wrong-password-1' })
        .expect(401);

      await expect(detected()).resolves.toBe('Europe/Warsaw');
    });

    it('follows the browser during a session and writes only a change', async () => {
      const session = await register(WARSAW);
      const row = () =>
        prisma.user.findUniqueOrThrow({ where: { email: OWNER.email } });

      await me(session, TOKYO);
      const moved = await row();
      expect(moved.detectedTimeZone).toBe('Asia/Tokyo');

      await me(session, TOKYO);
      await me(session);
      await me(session, 'asobeast_tz=Mars%2FOlympus');
      await me(session, 'asobeast_tz=j%3A%5B%22a%2Fb%22%5D');
      await expect(row()).resolves.toEqual(moved);
    });

    it('never takes a zone from a token request', async () => {
      const session = await register(WARSAW);
      const created = await http()
        .post('/auth/tokens')
        .set('Cookie', session)
        .send({ name: 'ci' })
        .expect(201);

      await http()
        .get('/auth/me')
        .set(
          'Authorization',
          `Bearer ${(created.body as { token: string }).token}`,
        )
        .set('Cookie', TOKYO)
        .expect(200);

      await expect(detected()).resolves.toBe('Europe/Warsaw');
    });
  });
});
