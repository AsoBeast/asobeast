import './helpers/enable-billing';
import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient } from '@prisma/client';
import { App } from 'supertest/types';
import { MailerService } from '../src/alerts/mailer.service';
import { AppModule } from '../src/app.module';
import { trialChargeFailed } from '../src/billing/account-mail';
import { PaymentReminders } from '../src/billing/payment-reminders.service';
import { TrialNotifier } from '../src/billing/trial-notifier.service';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { restoreAuthEnv } from './helpers/auth-env';
import { testDb } from './helpers/test-db';
import { trialClaimKey } from './helpers/trial-claim-key';
import { obliterateQueues, pauseQueues } from './obliterate-queues';

const NOW = new Date('2026-08-20T10:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;

const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS);
const daysAgo = (days: number) => hoursAgo(days * 24);

interface Mail {
  to: string;
  subject: string;
}

describe('Payment reminders', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let reminders: PaymentReminders;
  let trials: TrialNotifier;
  const send = jest.fn<Promise<void>, [Mail]>();

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailerService)
      .useValue({ enabled: true, origin: 'https://app.example.test', send })
      .compile();
    app = moduleFixture.createNestApplication<App>();
    await app.init();
    await pauseQueues(app);
    reminders = app.get(PaymentReminders);
    trials = app.get(TrialNotifier);
    prisma = testDb();
  }, 60_000);

  const clear = async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "User", "TrialClaim", "AlertDelivery" RESTART IDENTITY CASCADE',
    );
    await prisma.workspace.deleteMany({
      where: { id: { not: DEFAULT_WORKSPACE_ID } },
    });
  };

  beforeEach(async () => {
    send.mockReset().mockResolvedValue(undefined);
    await clear();
  });

  afterAll(async () => {
    await clear();
    await obliterateQueues(app);
    await prisma.$disconnect();
    await app.close();
    restoreAuthEnv();
  });

  const account = (
    name: string,
    workspace: Omit<Prisma.WorkspaceCreateInput, 'users'>,
    owner: Partial<Prisma.UserCreateWithoutWorkspaceInput> = {},
  ) =>
    prisma.workspace.create({
      data: {
        ...workspace,
        id: `ws_${name}`,
        name,
        users: {
          create: {
            email: `${name}@example.com`,
            passwordHash: 'unused',
            ...owner,
          },
        },
      },
    });

  const recipients = () => send.mock.calls.map(([mail]) => mail.to).sort();

  describe('a declined first charge', () => {
    const declined = {
      plan: 'free',
      subscriptionStatus: 'past_due',
      trialStartedAt: daysAgo(10),
      trialEndsAt: daysAgo(3),
      trialNoticeDay: 8,
      dunningNotifiedAt: daysAgo(3),
    } satisfies Omit<Prisma.WorkspaceCreateInput, 'users'>;

    it('is reminded of on day 3 and day 7, then never again', async () => {
      await account('declined', { ...declined, subscriptionId: 'sub_1' });

      await expect(reminders.sweep(NOW)).resolves.toBe(1);
      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      const later = (days: number) =>
        new Date(NOW.getTime() + days * 24 * HOUR_MS);
      await expect(reminders.sweep(later(4))).resolves.toBe(1);
      await expect(reminders.sweep(later(30))).resolves.toBe(0);

      expect(send.mock.calls.map(([mail]) => mail.subject)).toEqual([
        'Your asobeast plan is waiting for its first payment',
        'Last reminder: your asobeast plan is still unpaid',
      ]);
    });

    it('is still reminded of once Stripe gave up retrying', async () => {
      await account('unpaid', {
        ...declined,
        subscriptionId: 'sub_unpaid',
        subscriptionStatus: 'unpaid',
        dunningNotifiedAt: daysAgo(7),
        declineReminderDay: 3,
      });

      await expect(reminders.sweep(NOW)).resolves.toBe(1);
      expect(recipients()).toEqual(['unpaid@example.com']);
    });

    describe('told of by the day 8 email', () => {
      const untold = {
        ...declined,
        subscriptionId: 'sub_untold',
        trialClaimedAt: daysAgo(10),
        trialNoticeDay: 5,
        dunningNotifiedAt: null,
      };
      const stateOf = () =>
        prisma.workspace.findUniqueOrThrow({
          where: { id: 'ws_untold' },
          select: { trialNoticeDay: true, dunningNotifiedAt: true },
        });

      it('starts the reminders from that email', async () => {
        await account('untold', untold);

        await expect(trials.sweep(NOW)).resolves.toBe(1);

        await expect(stateOf()).resolves.toEqual({
          trialNoticeDay: 8,
          dunningNotifiedAt: NOW,
        });
      });

      it('starts none when the payment lands while the email goes out', async () => {
        await account('untold', untold);
        send.mockImplementationOnce(async () => {
          await prisma.workspace.update({
            where: { id: 'ws_untold' },
            data: { subscriptionStatus: 'active', firstPaidAt: NOW },
          });
        });

        await expect(trials.sweep(NOW)).resolves.toBe(1);

        await expect(stateOf()).resolves.toEqual({
          trialNoticeDay: 8,
          dunningNotifiedAt: null,
        });
      });
    });

    it('is left alone once it is settled, given up or closed', async () => {
      await account('paid', {
        ...declined,
        subscriptionId: 'sub_paid',
        firstPaidAt: daysAgo(1),
      });
      await account('recovered', {
        ...declined,
        subscriptionId: 'sub_recovered',
        subscriptionStatus: 'active',
      });
      await account('cancelled', {
        ...declined,
        subscriptionId: 'sub_cancelled',
        cancelAtPeriodEnd: true,
      });
      await account('suspended', {
        ...declined,
        subscriptionId: 'sub_suspended',
        suspendedAt: daysAgo(1),
      });
      await account('deleting', {
        ...declined,
        subscriptionId: 'sub_deleting',
        deletionRequestedAt: daysAgo(1),
      });

      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      await prisma.workspace.updateMany({ data: { dunningNotifiedAt: null } });
      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(send).not.toHaveBeenCalled();
    });

    describe('that no email told of', () => {
      const untold = {
        ...declined,
        subscriptionId: 'sub_untold',
        dunningNotifiedAt: null,
      };
      const later = (days: number) =>
        new Date(NOW.getTime() + days * 24 * HOUR_MS);
      const notifiedAt = async () =>
        (
          await prisma.workspace.findUniqueOrThrow({
            where: { id: 'ws_untold' },
            select: { dunningNotifiedAt: true },
          })
        ).dunningNotifiedAt;

      it('is told once mail works again, then reminded on day 3 and day 7', async () => {
        await account('untold', {
          ...untold,
          plan: 'indie',
          subscriptionStatus: 'active',
          trialClaimedAt: daysAgo(10),
          trialNoticeDay: 5,
          trialEndsAt: hoursAgo(1),
          planExpiresAt: later(30),
        });
        await expect(trials.sweep(NOW)).resolves.toBe(0);
        await expect(
          prisma.workspace.update({
            where: { id: 'ws_untold' },
            data: {
              plan: 'free',
              subscriptionStatus: 'past_due',
              planExpiresAt: null,
            },
          }),
        ).resolves.toMatchObject({ trialNoticeDay: 8 });

        send.mockRejectedValueOnce(new Error('smtp is down'));
        await expect(reminders.sweep(later(1 / 24))).resolves.toBe(0);
        await expect(notifiedAt()).resolves.toBeNull();

        const told = 2 / 24;
        await expect(reminders.sweep(later(told))).resolves.toBe(1);
        await expect(notifiedAt()).resolves.toEqual(later(told));
        await expect(reminders.sweep(later(told + 3))).resolves.toBe(1);
        await expect(reminders.sweep(later(told + 7))).resolves.toBe(1);
        await expect(reminders.sweep(later(told + 30))).resolves.toBe(0);

        const { subject } = trialChargeFailed(null);
        expect(send.mock.calls.map(([mail]) => mail.subject)).toEqual([
          subject,
          subject,
          'Your asobeast plan is waiting for its first payment',
          'Last reminder: your asobeast plan is still unpaid',
        ]);
      });

      it('is told when only the reconciliation saw the unpaid charge', async () => {
        await account('untold', { ...untold, subscriptionStatus: 'unpaid' });

        await expect(reminders.sweep(NOW)).resolves.toBe(1);
        expect(recipients()).toEqual(['untold@example.com']);
      });

      it('keeps no mark when the payment lands while the first email goes out', async () => {
        await account('untold', untold);
        send.mockImplementationOnce(async () => {
          await prisma.workspace.update({
            where: { id: 'ws_untold' },
            data: { subscriptionStatus: 'active', firstPaidAt: NOW },
          });
        });

        await expect(reminders.sweep(NOW)).resolves.toBe(1);

        await expect(notifiedAt()).resolves.toBeNull();
      });

      it('is not told of a charge declined more than fourteen days ago', async () => {
        await account('untold', { ...untold, trialEndsAt: daysAgo(14) });

        await expect(reminders.sweep(NOW)).resolves.toBe(0);
        expect(send).not.toHaveBeenCalled();
      });

      it('gives up on an address that refuses mail', async () => {
        await account('untold', { ...untold, trialEndsAt: NOW });
        send.mockRejectedValue(new Error('mailbox unavailable'));

        await reminders.sweep(NOW);
        await reminders.sweep(later(13));
        expect(send).toHaveBeenCalledTimes(2);
        await reminders.sweep(later(14));
        expect(send).toHaveBeenCalledTimes(2);
      });
    });

    it('is retried the next hour when the mail server refused', async () => {
      await account('declined', { ...declined, subscriptionId: 'sub_1' });
      send.mockRejectedValueOnce(new Error('smtp is down'));

      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      await expect(reminders.sweep(NOW)).resolves.toBe(1);
    });
  });

  describe('an unfinished sign up', () => {
    it('is reminded of once, from a day after the confirmation to a week', async () => {
      await account('day', {}, { emailVerifiedAt: hoursAgo(24) });
      await account('week', {}, { emailVerifiedAt: hoursAgo(7 * 24 - 1) });
      await account('early', {}, { emailVerifiedAt: hoursAgo(23) });
      await account('old', {}, { emailVerifiedAt: daysAgo(7) });
      await account('unconfirmed', {});

      await expect(reminders.sweep(NOW)).resolves.toBe(2);
      await expect(reminders.sweep(NOW)).resolves.toBe(0);

      expect(recipients()).toEqual(['day@example.com', 'week@example.com']);
    });

    it('is not chased where a plan was held, refused or is out of reach', async () => {
      const confirmed = { emailVerifiedAt: daysAgo(2) };
      await account('trialed', { trialStartedAt: daysAgo(1) }, confirmed);
      await account('subscribed', { subscriptionId: 'sub_2' }, confirmed);
      await account('lapsed', { planExpiresAt: daysAgo(1) }, confirmed);
      await account('granted', { plan: 'indie' }, confirmed);
      await account('declined', { trialDeclinedAt: daysAgo(2) }, confirmed);
      await account('suspended', { suspendedAt: daysAgo(1) }, confirmed);
      await account('deleting', { deletionRequestedAt: daysAgo(1) }, confirmed);
      await account('member', {}, { ...confirmed, role: 'member' });
      await account('claimed', {}, confirmed);
      await prisma.trialClaim.create({
        data: { key: trialClaimKey('claimed@example.com') },
      });

      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(send).not.toHaveBeenCalled();
    });
  });

  it('checks each reminder again right before it is sent', async () => {
    await account('declined', {
      plan: 'free',
      subscriptionId: 'sub_1',
      subscriptionStatus: 'past_due',
      trialStartedAt: daysAgo(10),
      trialEndsAt: daysAgo(3),
      dunningNotifiedAt: daysAgo(3),
    });
    await account('signup', {}, { emailVerifiedAt: daysAgo(2) });
    send.mockImplementationOnce(async ({ to }) => {
      await prisma.workspace.updateMany({
        where: {
          id: { in: ['ws_declined', 'ws_signup'] },
          users: { none: { email: to } },
        },
        data: { suspendedAt: NOW },
      });
    });

    await expect(reminders.sweep(NOW)).resolves.toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    await expect(
      prisma.workspace.findUniqueOrThrow({
        where: { id: DEFAULT_WORKSPACE_ID },
        select: { suspendedAt: true },
      }),
    ).resolves.toEqual({ suspendedAt: null });
  });
});
