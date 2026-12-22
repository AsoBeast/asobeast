import './helpers/enable-billing';
import { MAIN_RELAY, SIGNUP_RELAY } from './helpers/enable-signup-mail';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { MailerService } from '../src/alerts/mailer.service';
import { sha256 } from '../src/auth/password-hash';
import { CrossTenantAccess } from '../src/common/tenancy/cross-tenant-access';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { Env } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { restoreAuthEnv } from './helpers/auth-env';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  obliterateQueues,
  pauseQueues,
} from './obliterate-queues';

const PASSWORD = 'supersecret1';
const INVITATION = { email: 'teammate@example.com' };
const ALERT_RECIPIENT = {
  email: 'inbox@example.com',
  events: ['metadata.changed'],
};
const PAST = new Date('2026-01-01T00:00:00.000Z');

const STANDINGS = {
  'paying owner': {
    role: 'owner',
    workspace: { plan: 'indie', subscriptionId: 'sub_paying' },
  },
  'lapsed owner': {
    role: 'owner',
    workspace: { trialStartedAt: PAST, trialEndsAt: PAST },
  },
  member: { role: 'member', workspace: {} },
};

const withoutSignUpAccount = (
  config: ConfigService<Env, true>,
  prisma: PrismaService,
  crossTenant: CrossTenantAccess,
): MailerService =>
  new MailerService(
    {
      get: (name: keyof Env): unknown =>
        name.startsWith('SIGNUP_SMTP_') ? undefined : config.get<unknown>(name),
    } as unknown as ConfigService<Env, true>,
    prisma,
    crossTenant,
  );

describe.each([
  ['with its own account', true, SIGNUP_RELAY],
  ['with one account for everything', false, MAIN_RELAY],
])('Sign up email %s (e2e)', (_case, hasOwnAccount, signupRelay) => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;

  const post = (path: string, cookie: string[] = []) =>
    request(app.getHttpServer()).post(path).set('Cookie', cookie);

  const accountMail = () =>
    prisma.alertDelivery.findMany({ where: { channel: 'account' } });

  const relayTriedBy = async (
    kind: string,
    work: () => PromiseLike<unknown>,
  ): Promise<string> => {
    await prisma.alertDelivery.deleteMany({ where: { channel: 'account' } });
    await work();
    const deadline = Date.now() + 10_000;
    let rows = await accountMail();
    while (rows.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      rows = await accountMail();
    }
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ event: kind, status: 'failed' });
    return rows[0].detail ?? '';
  };

  const signUp = async (email: string): Promise<string[]> => {
    const created = await post('/auth/register')
      .send({ email, password: PASSWORD })
      .expect(201);
    return created.get('Set-Cookie') ?? [];
  };

  const signUpAs = async (
    standing: keyof typeof STANDINGS,
    email: string,
  ): Promise<string[]> => {
    const cookie = await signUp(email);
    const { role, workspace } = STANDINGS[standing];
    await prisma.user.update({
      where: { email },
      data: { role, workspace: { update: workspace } },
    });
    return cookie;
  };

  const recover = (email: string) =>
    post('/auth/password/forgot').send({ email }).expect(204);

  beforeAll(async () => {
    const testing = Test.createTestingModule({ imports: [AppModule] });
    if (!hasOwnAccount) {
      testing.overrideProvider(MailerService).useFactory({
        factory: withoutSignUpAccount,
        inject: [ConfigService, PrismaService, CrossTenantAccess],
      });
    }
    const moduleFixture = await testing.compile();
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

  const clearAccounts = async (): Promise<void> => {
    await prisma.alertDelivery.deleteMany({ where: { channel: 'account' } });
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User" RESTART IDENTITY CASCADE',
    );
    await prisma.workspace.deleteMany({
      where: { id: { not: DEFAULT_WORKSPACE_ID } },
    });
  };

  beforeEach(async () => {
    await clearRateLimitCounters(app);
    await clearAccounts();
    await signUp('operator@example.com');
  });

  afterAll(async () => {
    await clearAccounts();
    await obliterateQueues(app);
    await app.close();
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('sends the confirmation of a sign up, a resent one and a recovery link the same way', async () => {
    const email = 'fresh@example.com';
    let cookie: string[] = [];

    await expect(
      relayTriedBy('verification', async () => {
        cookie = await signUp(email);
      }),
    ).resolves.toContain(signupRelay);
    await expect(
      relayTriedBy('verification', () => post('/auth/verify/resend', cookie)),
    ).resolves.toContain(signupRelay);
    await expect(
      relayTriedBy('recovery', () => recover(email)),
    ).resolves.toContain(signupRelay);

    await prisma.user.update({
      where: { email },
      data: { verificationHash: sha256('a'.repeat(48)) },
    });
    await post('/auth/verify')
      .send({ token: 'a'.repeat(48) })
      .expect(200);
    await expect(
      relayTriedBy('recovery', () => recover(email)),
    ).resolves.toContain(signupRelay);
  });

  it.each(Object.keys(STANDINGS) as (keyof typeof STANDINGS)[])(
    'keeps the email of a %s on the main account',
    async (standing) => {
      const email = 'settled@example.com';
      const cookie = await signUpAs(standing, email);

      await expect(
        relayTriedBy('verification', () => post('/auth/verify/resend', cookie)),
      ).resolves.toContain(MAIN_RELAY);
      await expect(
        relayTriedBy('recovery', () => recover(email)),
      ).resolves.toContain(MAIN_RELAY);
    },
  );

  it('keeps an invitation and an alert confirmation on the main account', async () => {
    const cookie = await signUpAs('paying owner', 'settled@example.com');

    await expect(
      relayTriedBy('invitation', () =>
        post('/workspace/invites', cookie).send(INVITATION),
      ),
    ).resolves.toContain(MAIN_RELAY);
    await expect(
      relayTriedBy('alert-confirmation', () =>
        post('/email-alerts', cookie).send(ALERT_RECIPIENT),
      ),
    ).resolves.toContain(MAIN_RELAY);
  });

  it('keeps customer email on the main account', async () => {
    await expect(
      app.get(MailerService).send({
        to: 'owner@example.com',
        subject: 's',
        text: 't',
        html: '<p>t</p>',
      }),
    ).rejects.toThrow(MAIN_RELAY);
  });

  it('refuses an invitation and an alert recipient before a plan is chosen', async () => {
    const cookie = await signUp('fresh@example.com');

    await post('/workspace/invites', cookie).send(INVITATION).expect(402);
    await post('/email-alerts', cookie).send(ALERT_RECIPIENT).expect(402);
  });

  it('answers a recovery request for an unknown address the same way', async () => {
    await recover('stranger@example.com');
  });
});
