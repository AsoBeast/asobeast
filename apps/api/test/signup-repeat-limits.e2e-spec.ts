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
import {
  SignupLimitRefusedError,
  SignupMailFailedError,
} from '../src/auth/signup-watch';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { Env } from '../src/config/env';
import { applyTrustedProxy } from '../src/config/trusted-proxy';
import { ErrorTracking } from '../src/observability/error-tracking.service';
import { FailFastRedis } from '../src/redis/fail-fast-redis';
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

  it('leaves no count behind without an expiry', async () => {
    const signup = await signUp('fresh@example.com', VISITOR);
    await post('/auth/verify/resend')
      .set('Cookie', signup.get('Set-Cookie') ?? [])
      .expect(204);

    const lifetimes = await app.get(FailFastRedis).run(async (client) => {
      const keys = (await client.keys('asobeast:signup:*')).sort();
      return Promise.all(
        keys.map(async (key) => [
          /:(created|link):/.exec(key)?.[1],
          await client.ttl(key),
        ]),
      );
    });

    expect(new Map(lifetimes as [string, number][])).toEqual(
      new Map([
        ['link', expect.closeTo(86_400, -2)],
        ['created', expect.closeTo(3_600, -2)],
      ]),
    );
  });

  describe('asking for another confirmation link', () => {
    const LINKS_REFUSED =
      /^Too many confirmation emails were requested for this account\. Use the newest one you received\. Try again in /;

    const cookieOf = async (email: string): Promise<string[]> =>
      (await signUp(email)).get('Set-Cookie') ?? [];

    const resend = async (cookie: string[]) => {
      await clearThrottleCounters(app);
      return post('/auth/verify/resend').set('Cookie', cookie);
    };

    const resendTimes = async (
      times: number,
      cookie: string[],
      status: number,
    ): Promise<void> => {
      for (let attempt = 1; attempt <= times; attempt += 1) {
        const response = await resend(cookie);
        expect({ attempt, status: response.status }).toEqual({
          attempt,
          status,
        });
      }
    };

    it('stops one account after five links and never another', async () => {
      const cookie = await cookieOf('fresh@example.com');
      const neighbour = await cookieOf('neighbour@example.com');
      await resendTimes(5, cookie, 204);

      const refused = await resend(cookie);

      expect(refused.status).toBe(429);
      expect((refused.body as { message: string }).message).toMatch(
        LINKS_REFUSED,
      );
      expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
      expect(sent.filter(({ to }) => to === 'fresh@example.com')).toHaveLength(
        6,
      );
      await resendTimes(1, neighbour, 204);
      await post('/auth/verify')
        .send({ token: linkFor('fresh@example.com') })
        .expect(200);
    });

    it('sends one link when requests race for the last one', async () => {
      const cookie = await cookieOf('fresh@example.com');
      await resendTimes(4, cookie, 204);
      await clearThrottleCounters(app);

      const answers = await Promise.all(
        [1, 2, 3].map(() => post('/auth/verify/resend').set('Cookie', cookie)),
      );

      expect(answers.map(({ status }) => status).sort()).toEqual([
        204, 429, 429,
      ]);
      expect(sent.filter(({ to }) => to === 'fresh@example.com')).toHaveLength(
        6,
      );
    });

    it('never counts a link that did not leave', async () => {
      const cookie = await cookieOf('fresh@example.com');
      refuseDelivery = true;
      await resendTimes(6, cookie, 500);
      refuseDelivery = false;

      await resendTimes(5, cookie, 204);
      expect((await resend(cookie)).status).toBe(429);
    });

    it.each([
      [
        'a paying owner',
        {
          workspace: {
            update: {
              plan: 'indie',
              subscriptionId: 'sub_paying',
              subscriptionStatus: 'active',
            },
          },
        },
      ],
      ['a member', { role: 'member' }],
    ])('never limits %s', async (_case, data) => {
      const cookie = await cookieOf('settled@example.com');
      await prisma.user.update({
        where: { email: 'settled@example.com' },
        data,
      });

      await resendTimes(7, cookie, 204);
    });
  });

  describe('telling the operator', () => {
    const reports = (kind: new () => Error): number =>
      capture.mock.calls.filter(([error]) => error instanceof kind).length;

    let capture: jest.SpyInstance<void, Parameters<ErrorTracking['capture']>>;

    beforeEach(() => {
      capture = jest.spyOn(app.get(ErrorTracking), 'capture');
    });

    it('reports a refused visitor once', async () => {
      await signUpTimes(
        SIGNUPS_PER_HOUR,
        201,
        (attempt) => `visitor-${attempt}@example.com`,
        () => VISITOR,
      );
      expect(reports(SignupLimitRefusedError)).toBe(0);

      await signUpTimes(
        2,
        429,
        (attempt) => `refused-${attempt}@example.com`,
        () => VISITOR,
      );

      expect(reports(SignupLimitRefusedError)).toBe(1);
    });

    it('reports confirmation email that did not leave once, and keeps the accounts', async () => {
      refuseDelivery = true;

      await signUpTimes(
        2,
        201,
        (attempt) => `unsent-${attempt}@example.com`,
        () => VISITOR,
      );

      expect(reports(SignupMailFailedError)).toBe(1);
      await expect(accountOf('unsent-2@example.com')).resolves.not.toBeNull();
    });
  });
});
