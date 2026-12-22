import './helpers/enable-billing';
import './helpers/enable-trusted-proxy';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { MailerService } from '../src/alerts/mailer.service';
import { AppModule } from '../src/app.module';
import { SessionStore } from '../src/auth/session-store';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { Env } from '../src/config/env';
import { applyTrustedProxy } from '../src/config/trusted-proxy';
import { restoreAuthEnv } from './helpers/auth-env';
import { testDb } from './helpers/test-db';
import {
  clearRateLimitCounters,
  clearThrottleCounters,
  obliterateQueues,
  pauseQueues,
} from './obliterate-queues';

const SIGNUPS_PER_HOUR = 10;
const SIGNUPS_REFUSED = /^Too many sign ups from your network\. Try again in /;
const VISITOR = '203.0.113.7';
const OTHER_VISITOR = '203.0.113.8';

interface SentMail {
  to: string;
  text: string;
}

describe('Repeated sign ups (e2e)', () => {
  jest.setTimeout(60_000);

  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let refuseDelivery = false;
  const sent: SentMail[] = [];

  const post = (path: string, visitor?: string) => {
    const call = request(app.getHttpServer()).post(path);
    return visitor ? call.set('X-Forwarded-For', visitor) : call;
  };

  const signUp = async (email: string, visitor?: string) => {
    await clearThrottleCounters(app);
    return post('/auth/register', visitor).send({
      email,
      password: 'supersecret1',
    });
  };

  const signUpTimes = async (
    times: number,
    status: number,
    emailOf: (attempt: number) => string,
    visitorOf: (attempt: number) => string | undefined,
  ): Promise<void> => {
    for (let attempt = 1; attempt <= times; attempt += 1) {
      const response = await signUp(emailOf(attempt), visitorOf(attempt));
      expect({ attempt, status: response.status }).toEqual({ attempt, status });
    }
  };

  const accountOf = (email: string) =>
    prisma.user.findUnique({ where: { email } });

  const linkFor = (email: string): string => {
    const mail = sent.filter(({ to }) => to === email).pop();
    return /token=([0-9a-f]+)/.exec(mail?.text ?? '')?.[1] ?? '';
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailerService)
      .useValue({
        enabled: true,
        sendAccountMail: ({ to, text }: SentMail) => {
          if (refuseDelivery) {
            return Promise.reject(new Error('smtp is unreachable'));
          }
          sent.push({ to, text });
          return Promise.resolve();
        },
      })
      .compile();
    app = moduleFixture.createNestApplication<NestExpressApplication>();
    applyTrustedProxy(
      app,
      app
        .get<ConfigService<Env, true>>(ConfigService)
        .get('TRUST_PROXY', { infer: true }),
    );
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
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User", "TrialClaim" RESTART IDENTITY CASCADE',
    );
    await prisma.workspace.deleteMany({
      where: { id: { not: DEFAULT_WORKSPACE_ID } },
    });
  };

  beforeEach(async () => {
    refuseDelivery = false;
    await clearAccounts();
    await clearRateLimitCounters(app);
    await signUp('operator@example.com');
    sent.length = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await clearAccounts();
    await clearRateLimitCounters(app);
    await obliterateQueues(app);
    await app.close();
    restoreAuthEnv();
    await prisma.$disconnect();
  });

  it('refuses one visitor after the limit while another signs up and confirms', async () => {
    await signUpTimes(
      SIGNUPS_PER_HOUR,
      201,
      (attempt) => `visitor-${attempt}@example.com`,
      () => VISITOR,
    );

    const refused = await signUp('one-more@example.com', VISITOR);

    expect(refused.status).toBe(429);
    expect((refused.body as { message: string }).message).toMatch(
      SIGNUPS_REFUSED,
    );
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    await expect(accountOf('one-more@example.com')).resolves.toBeNull();
    expect(linkFor('one-more@example.com')).toBe('');

    expect((await signUp('neighbour@example.com', OTHER_VISITOR)).status).toBe(
      201,
    );
    await post('/auth/verify', OTHER_VISITOR)
      .send({ token: linkFor('neighbour@example.com') })
      .expect(200);
  });

  it('lets sixty visitors sign up in the same hour', async () => {
    await signUpTimes(
      60,
      201,
      (attempt) => `crowd-${attempt}@example.com`,
      (attempt) => `203.0.113.${attempt + 100}`,
    );

    expect(new Set(sent.map(({ to }) => to)).size).toBe(60);
  });

  it('never counts a sign up that a registered address refused', async () => {
    await signUp('taken@example.com', OTHER_VISITOR);
    await signUpTimes(
      SIGNUPS_PER_HOUR,
      409,
      () => 'taken@example.com',
      () => VISITOR,
    );

    await signUpTimes(
      SIGNUPS_PER_HOUR,
      201,
      (attempt) => `visitor-${attempt}@example.com`,
      () => VISITOR,
    );
    expect((await signUp('one-more@example.com', VISITOR)).status).toBe(429);
  });

  it('keeps counting an account whose session could not be opened', async () => {
    const open = jest
      .spyOn(app.get(SessionStore), 'open')
      .mockRejectedValue(new Error('the session could not be stored'));
    await signUpTimes(
      SIGNUPS_PER_HOUR,
      500,
      (attempt) => `visitor-${attempt}@example.com`,
      () => VISITOR,
    );
    open.mockRestore();

    await expect(accountOf('visitor-1@example.com')).resolves.not.toBeNull();
    expect((await signUp('one-more@example.com', VISITOR)).status).toBe(429);
  });

  it('counts nobody when no public address is known', async () => {
    await signUpTimes(
      12,
      201,
      (attempt) => `local-${attempt}@example.com`,
      () => undefined,
    );
  });
});
