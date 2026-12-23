import './helpers/enable-billing';
import { execSync } from 'child_process';
import { createHash } from 'crypto';
import { join } from 'path';
import { INestApplication, Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import { AuthUser, LOCALE_HEADER } from '@asobeast/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { MailerService } from '../src/alerts/mailer.service';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { PrismaService } from '../src/prisma/prisma.service';
import { restoreAuthEnv } from './helpers/auth-env';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  obliterateQueues,
  pauseQueues,
} from './obliterate-queues';

const ENGLISH_SUBJECT = 'Confirm your asobeast email';
const PSEUDO_SUBJECT = '[Cóñfírm yóûr ášóbéášţ émáíl one two]';

interface SentMail {
  to: string;
  subject: string;
  text: string;
}

function sessionCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((entry) => entry.startsWith('asobeast_session='));
  if (!cookie) throw new Error('no session cookie set');
  return cookie.split(';')[0];
}

async function waitFor(done: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!done() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe('Email verification', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let sent: SentMail[];
  let refuseDelivery = false;
  let duringDelivery: (() => Promise<unknown>) | null = null;

  const register = (email: string) =>
    request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: 'supersecret1' });

  const me = (cookie: string) =>
    request(app.getHttpServer()).get('/auth/me').set('Cookie', cookie);

  const confirm = (token: string) =>
    request(app.getHttpServer()).post('/auth/verify').send({ token });

  const workspaceRow = () =>
    prisma.workspace.findUniqueOrThrow({
      where: { id: DEFAULT_WORKSPACE_ID },
    });

  const subscribed = (plan: string) =>
    prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: {
        plan,
        subscriptionId: 'sub_paid',
        subscriptionStatus: 'active',
        billingCustomerId: 'cus_paid',
        planExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

  const tokenFrom = (mail: SentMail): string =>
    /token=([0-9a-f]+)/.exec(mail.text)?.[1] ?? '';

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    sent = [];
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailerService)
      .useValue({
        enabled: true,
        sendAccountMail: async ({ to, subject, text }: SentMail) => {
          if (refuseDelivery) {
            throw new Error('smtp is unreachable');
          }
          sent.push({ to, subject, text });
          await duringDelivery?.();
        },
      })
      .compile();
    app = moduleFixture.createNestApplication<App>();
    app.use(cookieParser());
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  }, 60_000);

  beforeEach(async () => {
    await clearRateLimitCounters(app);
    sent.length = 0;
    refuseDelivery = false;
    duringDelivery = null;
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User", "TrialClaim" RESTART IDENTITY CASCADE',
    );
    await prisma.workspace.deleteMany({
      where: { id: { not: DEFAULT_WORKSPACE_ID } },
    });
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: {
        plan: 'free',
        trialStartedAt: null,
        trialDeclinedAt: null,
        trialEndsAt: null,
        planExpiresAt: null,
        subscriptionId: null,
        subscriptionStatus: null,
        billingCustomerId: null,
      },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User", "TrialClaim" RESTART IDENTITY CASCADE',
    );
    await obliterateQueues(app);
    await app.close();
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('tells a visitor that a new address will be confirmed', async () => {
    const status = await request(app.getHttpServer())
      .get('/auth/status')
      .expect(200);

    expect(status.body).toMatchObject({ billing: true, confirmsEmail: true });
  });

  it('marks the address and withholds the trial', async () => {
    const created = await register('owner@example.com').expect(201);
    const account = created.body as AuthUser;

    expect(account.emailVerified).toBe(false);
    expect(account.entitled).toBe(false);
    expect(account.trialEndsAt).toBeNull();
    expect(account.trialAwaitsConfirmation).toBe(true);
    expect(account.trialAwaitsCheckout).toBe(true);

    const confirmed = await confirm(tokenFrom(sent[0])).expect(200);
    const after = confirmed.body as AuthUser;

    expect(after.emailVerified).toBe(true);
    expect(after.entitled).toBe(false);
    expect(after.trialEndsAt).toBeNull();
    expect(after.trialAwaitsConfirmation).toBe(false);
    expect(after.trialAwaitsCheckout).toBe(true);
    await expect(workspaceRow()).resolves.toMatchObject({
      plan: 'free',
      trialStartedAt: null,
      trialEndsAt: null,
    });
  });

  it('tells an account whose trial waits on its email that it does', async () => {
    const created = await register('owner@example.com').expect(201);

    expect((created.body as AuthUser).trialAwaitsConfirmation).toBe(true);
    const current = await me(sessionCookie(created)).expect(200);
    expect((current.body as AuthUser).trialAwaitsConfirmation).toBe(true);
  });

  it('sends an unconfirmed owner to confirm the address first', async () => {
    const created = await register('owner@example.com').expect(201);

    expect((created.body as AuthUser).entryStep).toBe('confirm-email');
    const current = await me(sessionCookie(created)).expect(200);
    expect((current.body as AuthUser).entryStep).toBe('confirm-email');
  });

  it('sends a confirmed owner on to choose a plan', async () => {
    const created = await register('owner@example.com').expect(201);

    const confirmed = await confirm(tokenFrom(sent[0])).expect(200);

    expect((confirmed.body as AuthUser).entryStep).toBe('choose-plan');
    const current = await me(sessionCookie(created)).expect(200);
    expect((current.body as AuthUser).entryStep).toBe('choose-plan');
  });

  it('opens a fresh session for the account that confirms while signed in', async () => {
    const created = await register('owner@example.com').expect(201);

    const confirmed = await confirm(tokenFrom(sent[0]))
      .set('Cookie', sessionCookie(created))
      .expect(200);

    expect(sessionCookie(confirmed)).not.toBe(sessionCookie(created));
    const current = await me(sessionCookie(confirmed)).expect(200);
    expect((current.body as AuthUser).entryStep).toBe('choose-plan');
  });

  it('confirms without opening a session for a visitor who has none', async () => {
    await register('owner@example.com').expect(201);

    const confirmed = await confirm(tokenFrom(sent[0])).expect(200);

    expect(confirmed.body).toMatchObject({
      emailVerified: true,
      entryStep: 'choose-plan',
    });
    expect(confirmed.headers).not.toHaveProperty('set-cookie');
    await expect(prisma.session.count()).resolves.toBe(1);
  });

  it.each([
    [
      'signed out',
      (cookie: string) =>
        request(app.getHttpServer())
          .post('/auth/logout')
          .set('Cookie', cookie)
          .expect(204),
    ],
    [
      'expired',
      () =>
        prisma.session.updateMany({
          data: { expiresAt: new Date(Date.now() - 1000) },
        }),
    ],
  ])(
    'confirms without opening a session for a cookie that is %s',
    async (_state, end) => {
      const created = await register('owner@example.com').expect(201);
      const cookie = sessionCookie(created);
      await end(cookie);

      const confirmed = await confirm(tokenFrom(sent[0]))
        .set('Cookie', cookie)
        .expect(200);

      expect((confirmed.body as AuthUser).emailVerified).toBe(true);
      expect(confirmed.headers).not.toHaveProperty('set-cookie');
    },
  );

  it('keeps the session of the sign up until a recovery link is redeemed', async () => {
    const created = await register('owner@example.com').expect(201);
    const cookie = sessionCookie(created);
    await confirm(tokenFrom(sent[0])).expect(200);
    await me(cookie).expect(200);

    await request(app.getHttpServer())
      .post('/auth/password/forgot')
      .send({ email: 'owner@example.com' })
      .expect(204);
    await waitFor(() => sent.length === 2);
    await request(app.getHttpServer())
      .post('/auth/password/reset')
      .send({ token: tokenFrom(sent[1]), password: 'brandnewsecret2' })
      .expect(204);

    await me(cookie).expect(401);
  });

  it('stops saying so once the address is confirmed', async () => {
    await register('owner@example.com').expect(201);

    const confirmed = await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token: tokenFrom(sent[0]) })
      .expect(200);

    expect((confirmed.body as AuthUser).trialAwaitsConfirmation).toBe(false);
  });

  it('does not ask a customer who already pays to confirm before a trial', async () => {
    const created = await register('payer@example.com').expect(201);
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: { plan: 'indie' },
    });

    const current = await me(sessionCookie(created)).expect(200);

    expect((current.body as AuthUser).entitled).toBe(true);
    expect((current.body as AuthUser).trialAwaitsConfirmation).toBe(false);
  });

  it('never asks a member of a lapsed workspace to confirm a trial it already had', async () => {
    const created = await register('owner@example.com').expect(201);
    await confirm(tokenFrom(sent[0])).expect(200);
    const ownerCookie = sessionCookie(created);
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: {
        plan: 'indie',
        trialStartedAt: new Date(),
        planExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    await request(app.getHttpServer())
      .post('/workspace/invites')
      .set('Cookie', ownerCookie)
      .send({ email: 'member@example.com' })
      .expect(201);
    const accepted = await request(app.getHttpServer())
      .post('/workspace/invites/accept')
      .send({
        token: tokenFrom(sent[sent.length - 1]),
        password: 'supersecret1',
      })
      .expect(201);
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: { planExpiresAt: new Date(Date.now() - 1000) },
    });

    const member = await me(sessionCookie(accepted)).expect(200);

    expect((member.body as AuthUser).emailVerified).toBe(false);
    expect((member.body as AuthUser).entitled).toBe(false);
    expect((member.body as AuthUser).trialAwaitsConfirmation).toBe(false);
    expect((member.body as AuthUser).trialAwaitsCheckout).toBe(false);
  });

  it('emails a confirmation link to the address that registered', async () => {
    await register('owner@example.com').expect(201);

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('owner@example.com');
    expect(tokenFrom(sent[0])).toHaveLength(48);
  });

  it('stores only a hash of the confirmation token', async () => {
    await register('owner@example.com').expect(201);
    const token = tokenFrom(sent[0]);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'owner@example.com' },
      select: { verificationHash: true },
    });
    expect(user.verificationHash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
  });

  it('spends the confirmation token exactly once', async () => {
    await register('owner@example.com').expect(201);
    const token = tokenFrom(sent[0]);

    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token })
      .expect(200);
    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token })
      .expect(404);
  });

  it('confirms once when the same link is redeemed in parallel', async () => {
    const redemptions = 4;
    await register('owner@example.com').expect(201);
    const token = tokenFrom(sent[0]);
    const users = app.get(PrismaService).user;
    const read = users.findUnique.bind(users);
    let arrived = 0;
    let release!: () => void;
    const allRead = new Promise<void>((resolve) => {
      release = resolve;
    });
    jest.spyOn(users, 'findUnique').mockImplementation(((
      args: Parameters<typeof read>[0],
    ) =>
      read(args).then(async (row) => {
        if (!('verificationHash' in args.where)) return row;
        arrived += 1;
        if (arrived === redemptions) release();
        await allRead;
        return row;
      })) as typeof read);
    const warn = jest.spyOn(Logger.prototype, 'warn');

    const statuses = (
      await Promise.all(
        Array.from({ length: redemptions }, () => confirm(token)),
      )
    ).map((response) => response.status);

    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 404)).toHaveLength(
      redemptions - 1,
    );
    expect(
      warn.mock.calls.filter(([message]) =>
        String(message).includes('mailbox already had one'),
      ),
    ).toEqual([]);
    await expect(workspaceRow()).resolves.toMatchObject({
      plan: 'free',
      trialStartedAt: null,
    });
    await expect(prisma.trialClaim.count()).resolves.toBe(0);
  });

  it('refuses a link past its expiry', async () => {
    await register('owner@example.com').expect(201);
    await prisma.user.update({
      where: { email: 'owner@example.com' },
      data: { verificationExpiresAt: new Date(Date.now() - 1000) },
    });

    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token: tokenFrom(sent[0]) })
      .expect(410);
  });

  it('refuses to swap the session of someone already signed in', async () => {
    await register('owner@example.com').expect(201);
    const ownerToken = tokenFrom(sent[0]);

    sent.length = 0;
    const tenant = await register('tenant@example.com').expect(201);
    const tenantCookie = (
      tenant.headers['set-cookie'] as unknown as string[]
    )[0].split(';')[0];

    await request(app.getHttpServer())
      .post('/auth/verify')
      .set('Cookie', tenantCookie)
      .send({ token: ownerToken })
      .expect(409);

    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: 'owner@example.com' },
      include: { workspace: true },
    });
    expect(owner.emailVerifiedAt).toBeNull();
    expect(owner.verificationHash).not.toBeNull();
    expect(owner.workspace.trialStartedAt).toBeNull();

    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token: ownerToken })
      .expect(200);
  });

  it('keeps the account when the confirmation email cannot be sent', async () => {
    refuseDelivery = true;

    const registered = await register('stranded@example.com').expect(201);
    expect(sent).toHaveLength(0);

    refuseDelivery = false;
    await request(app.getHttpServer())
      .post('/auth/verify/resend')
      .set('Cookie', sessionCookie(registered))
      .expect(204);

    expect(sent).toHaveLength(1);
    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token: tokenFrom(sent[0]) })
      .expect(200);
  });

  it('retires the previous link when a new one is sent', async () => {
    const registered = await register('owner@example.com').expect(201);
    const first = tokenFrom(sent[0]);

    await request(app.getHttpServer())
      .post('/auth/verify/resend')
      .set('Cookie', sessionCookie(registered))
      .expect(204);

    expect(sent).toHaveLength(2);
    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token: first })
      .expect(404);
    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token: tokenFrom(sent[1]) })
      .expect(200);
  });

  it('writes in the locale the person signed up in, also when the link is sent again', async () => {
    const created = await register('owner@example.com')
      .set(LOCALE_HEADER, 'en-XA')
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/verify/resend')
      .set('Cookie', sessionCookie(created))
      .expect(204);

    expect(sent.map(({ subject }) => subject)).toEqual([
      PSEUDO_SUBJECT,
      PSEUDO_SUBJECT,
    ]);
  });

  it('writes in English to a person who chose no locale, whatever the resend asks for', async () => {
    const created = await register('owner@example.com').expect(201);

    await request(app.getHttpServer())
      .post('/auth/verify/resend')
      .set('Cookie', sessionCookie(created))
      .set(LOCALE_HEADER, 'en-XA')
      .expect(204);

    expect(sent.map(({ subject }) => subject)).toEqual([
      ENGLISH_SUBJECT,
      ENGLISH_SUBJECT,
    ]);
  });

  it('reports a resend that could not be delivered', async () => {
    const registered = await register('owner@example.com').expect(201);
    refuseDelivery = true;

    await request(app.getHttpServer())
      .post('/auth/verify/resend')
      .set('Cookie', sessionCookie(registered))
      .expect(500);
  });

  it('keeps the link in the inbox when a new one could not be sent', async () => {
    const registered = await register('owner@example.com').expect(201);
    refuseDelivery = true;
    await request(app.getHttpServer())
      .post('/auth/verify/resend')
      .set('Cookie', sessionCookie(registered))
      .expect(500);

    await confirm(tokenFrom(sent[0])).expect(200);
  });

  it('stores no new link for an address confirmed while the mail was sent', async () => {
    const registered = await register('owner@example.com').expect(201);
    duringDelivery = () => confirm(tokenFrom(sent[0])).expect(200);

    await request(app.getHttpServer())
      .post('/auth/verify/resend')
      .set('Cookie', sessionCookie(registered))
      .expect(204);

    duringDelivery = null;
    await confirm(tokenFrom(sent[1])).expect(404);
  });

  it('refuses an anonymous resend', async () => {
    await request(app.getHttpServer()).post('/auth/verify/resend').expect(401);
  });

  it('refuses a token it never issued', async () => {
    await request(app.getHttpServer())
      .post('/auth/verify')
      .send({ token: 'a'.repeat(48) })
      .expect(404);
  });

  it('never grants a trial on a later confirmation', async () => {
    await register('owner@example.com').expect(201);
    const trialStartedAt = new Date('2026-08-01T00:00:00.000Z');
    await prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data: { trialStartedAt },
    });
    await confirm(tokenFrom(sent[0])).expect(200);

    sent.length = 0;
    const tenant = await register('tenant@example.com').expect(201);
    const tenantWorkspace = await prisma.user.findUniqueOrThrow({
      where: { id: (tenant.body as AuthUser).id },
      select: { workspaceId: true },
    });
    await confirm(tokenFrom(sent[0])).expect(200);

    await expect(workspaceRow()).resolves.toMatchObject({ trialStartedAt });
    await expect(
      prisma.workspace.findUniqueOrThrow({
        where: { id: tenantWorkspace.workspaceId },
        select: { trialStartedAt: true, trialEndsAt: true },
      }),
    ).resolves.toEqual({ trialStartedAt: null, trialEndsAt: null });
  });

  describe('a workspace that already pays', () => {
    it('names no trial in a link sent before or after the workspace paid', async () => {
      const registered = await register('owner@example.com').expect(201);
      expect(sent[0].text).not.toMatch(/trial/i);
      await subscribed('indie');

      await request(app.getHttpServer())
        .post('/auth/verify/resend')
        .set('Cookie', sessionCookie(registered))
        .expect(204);

      expect(sent).toHaveLength(2);
      expect(sent[1].text).not.toMatch(/trial/i);
      expect(tokenFrom(sent[1])).toHaveLength(48);
    });

    it.each(['indie', 'ultimate'])(
      'keeps the %s plan when the owner confirms the address afterwards',
      async (plan) => {
        await register('owner@example.com').expect(201);
        await subscribed(plan);

        const confirmed = await confirm(tokenFrom(sent[0])).expect(200);

        const account = confirmed.body as AuthUser;
        expect(account.emailVerified).toBe(true);
        expect(account.plan).toBe(plan);
        expect(account.trialEndsAt).toBeNull();
        await expect(workspaceRow()).resolves.toMatchObject({
          plan,
          subscriptionId: 'sub_paid',
          trialStartedAt: null,
          trialEndsAt: null,
        });
      },
    );

    it('keeps a paid plan that no subscription backs', async () => {
      await register('owner@example.com').expect(201);
      await prisma.workspace.update({
        where: { id: DEFAULT_WORKSPACE_ID },
        data: { plan: 'indie', planExpiresAt: null },
      });

      await confirm(tokenFrom(sent[0])).expect(200);

      await expect(workspaceRow()).resolves.toMatchObject({
        plan: 'indie',
        trialStartedAt: null,
      });
    });

    it('starts no trial for a customer whose subscription already ended', async () => {
      await register('owner@example.com').expect(201);
      await prisma.workspace.update({
        where: { id: DEFAULT_WORKSPACE_ID },
        data: {
          plan: 'free',
          subscriptionId: 'sub_ended',
          subscriptionStatus: 'canceled',
          billingCustomerId: 'cus_paid',
        },
      });

      const confirmed = await confirm(tokenFrom(sent[0])).expect(200);

      const account = confirmed.body as AuthUser;
      expect(account.emailVerified).toBe(true);
      expect(account.entitled).toBe(false);
      await expect(workspaceRow()).resolves.toMatchObject({
        plan: 'free',
        subscriptionId: 'sub_ended',
        trialStartedAt: null,
        trialEndsAt: null,
      });
    });

    it('does not tell a former subscriber that confirming starts a trial', async () => {
      const created = await register('owner@example.com').expect(201);
      await prisma.workspace.update({
        where: { id: DEFAULT_WORKSPACE_ID },
        data: {
          plan: 'free',
          subscriptionId: 'sub_ended',
          subscriptionStatus: 'canceled',
        },
      });

      const current = await me(sessionCookie(created)).expect(200);

      expect((current.body as AuthUser).trialAwaitsConfirmation).toBe(false);
      expect(current.body).not.toHaveProperty('entryStep');
    });

    it('keeps the plan when an invited member confirms into a paying workspace', async () => {
      const owner = await register('owner@example.com').expect(201);
      await subscribed('ultimate');
      await request(app.getHttpServer())
        .post('/workspace/invites')
        .set('Cookie', sessionCookie(owner))
        .send({ email: 'member@example.com' })
        .expect(201);
      const accepted = await request(app.getHttpServer())
        .post('/workspace/invites/accept')
        .send({
          token: tokenFrom(sent[sent.length - 1]),
          password: 'supersecret1',
        })
        .expect(201);
      sent.length = 0;
      await request(app.getHttpServer())
        .post('/auth/verify/resend')
        .set('Cookie', sessionCookie(accepted))
        .expect(204);

      await confirm(tokenFrom(sent[0])).expect(200);

      await expect(workspaceRow()).resolves.toMatchObject({
        plan: 'ultimate',
        trialStartedAt: null,
      });
    });
  });
});
