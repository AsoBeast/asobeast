import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AccountNotifier } from './account-notifier.service';
import { TrialNotifier } from './trial-notifier.service';

const START = new Date('2026-08-01T00:00:00.000Z');
const ENDS = new Date('2026-08-08T00:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

interface Row {
  id: string;
  plan: string;
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  trialNoticeDay: number | null;
  billingInterval: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionId: string | null;
  subscriptionStatus: string | null;
  firstPaidAt: Date | null;
  planExpiresAt: Date | null;
  dunningNotifiedAt: Date | null;
  apps: { id: string }[];
}

describe('TrialNotifier', () => {
  const build = (
    billing: boolean,
    rows: Row[],
    refused: { id: string }[] = [],
  ) => {
    const notify = jest.fn().mockResolvedValue('delivered');
    const update = jest.fn().mockResolvedValue({});
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const findMany = jest.fn(
      (args: { where: { trialStartedAt?: unknown } }): Promise<unknown[]> =>
        Promise.resolve(args.where.trialStartedAt ? rows : refused),
    );

    const notifier = new TrialNotifier(
      {
        workspace: { findMany, update, updateMany },
      } as unknown as PrismaService,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: <T>(
          _justification: string,
          work: () => Promise<T>,
        ) => work(),
      } as unknown as CrossTenantAccess,
      {
        notify,
      } as unknown as AccountNotifier,
      {
        get: (key: string) => (key === 'BILLING_ENABLED' ? billing : 7),
      } as unknown as ConfigService<Env, true>,
    );

    return { notifier, notify, update, updateMany, findMany };
  };

  const row = (over: Partial<Row> = {}): Row => ({
    id: 'ws_1',
    plan: 'trial',
    trialStartedAt: START,
    trialEndsAt: ENDS,
    trialNoticeDay: null,
    billingInterval: null,
    cancelAtPeriodEnd: false,
    subscriptionId: null,
    subscriptionStatus: null,
    firstPaidAt: null,
    planExpiresAt: null,
    dunningNotifiedAt: null,
    apps: [],
    ...over,
  });

  const cardTrial = (over: Partial<Row> = {}): Row =>
    row({
      plan: 'indie',
      billingInterval: 'month',
      subscriptionId: 'sub_1',
      subscriptionStatus: 'trialing',
      planExpiresAt: ENDS,
      ...over,
    });

  const mailOf = (notify: jest.Mock) =>
    notify.mock.calls[0] as [
      string,
      string,
      { body: string[]; action?: { label: string; path: string } },
    ];

  const at = (days: number) => new Date(START.getTime() + days * DAY_MS);

  it('says nothing on a self hosted instance', async () => {
    const { notifier, findMany } = build(false, [row()]);

    await expect(notifier.sweep(START)).resolves.toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('welcomes a workspace the day its trial opens', async () => {
    const { notifier, notify, update } = build(true, [row()]);

    await expect(notifier.sweep(START)).resolves.toBe(1);
    expect(notify).toHaveBeenCalledWith(
      'ws_1',
      'trial.day0',
      expect.objectContaining({
        subject: 'Your asobeast trial has started',
      }) as Record<string, unknown>,
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 0 },
    });
  });

  it('leads the day three message with what the trial collected', async () => {
    const { notifier, notify } = build(true, [row({ trialNoticeDay: 0 })]);

    await notifier.sweep(new Date(START.getTime() + 3 * DAY_MS));

    const [, event, mail] = notify.mock.calls[0] as [
      string,
      string,
      { subject: string; body: string[] },
    ];
    expect(event).toBe('trial.day3');
    expect(mail.subject).toContain('first asobeast rankings');
    expect(mail.body.join(' ')).toContain('action center');
  });

  it('leaves the milestone open when the email could not be sent', async () => {
    const { notifier, notify, update } = build(true, [row()]);
    notify.mockResolvedValue('failed');

    await expect(notifier.sweep(START)).resolves.toBe(0);
    expect(update).not.toHaveBeenCalled();
  });

  it('goes on with every other workspace when one cannot be recorded', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    const { notifier, notify, update } = build(
      true,
      [row({ id: 'ws_broken' }), row({ id: 'ws_next' })],
      [{ id: 'ws_refused_broken' }, { id: 'ws_refused' }],
    );
    update.mockImplementation(({ where }: { where: { id: string } }) =>
      where.id.endsWith('broken')
        ? Promise.reject(new Error('row is locked'))
        : Promise.resolve({}),
    );

    await expect(notifier.sweep(START)).resolves.toBe(2);

    expect(notify.mock.calls.map(([id]: string[]) => id)).toEqual([
      'ws_broken',
      'ws_next',
      'ws_refused_broken',
      'ws_refused',
    ]);
    expect(error).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith(
      'trial notice for workspace ws_broken failed',
      expect.any(Error),
    );
    error.mockRestore();
  });

  it('closes the milestone when there is nobody to email, so it stops retrying', async () => {
    const { notifier, notify, update } = build(true, [row()]);
    notify.mockResolvedValue('skipped');

    await expect(notifier.sweep(START)).resolves.toBe(0);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 0 },
    });
  });

  it('sends nothing twice for the same milestone', async () => {
    const { notifier, notify } = build(true, [row({ trialNoticeDay: 0 })]);

    await expect(notifier.sweep(START)).resolves.toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('tells a lapsed trial its data is still there', async () => {
    const { notifier, notify } = build(true, [row({ trialNoticeDay: 7 })]);

    await notifier.sweep(new Date(START.getTime() + 8 * DAY_MS));

    const [, , mail] = notify.mock.calls[0] as [
      string,
      string,
      { body: string[] },
    ];
    expect(mail.body.join(' ')).toContain('nothing has been deleted');
  });

  it('asks for legacy trials and card trials, never a plain purchase', async () => {
    const { notifier, findMany } = build(true, []);

    await notifier.sweep(START);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          trialStartedAt: { not: null },
          OR: [{ trialNoticeDay: null }, { trialNoticeDay: { lt: 8 } }],
          AND: [
            {
              OR: [{ subscriptionId: null }, { trialClaimedAt: { not: null } }],
            },
          ],
        },
      }) as Record<string, unknown>,
    );
  });

  it('notifies a card trial with its plan, its length and its price', async () => {
    const { notifier, notify } = build(true, [cardTrial()]);

    await notifier.sweep(START);

    const [, event, mail] = mailOf(notify);
    expect(event).toBe('trial.day0');
    expect(mail.body[0]).toBe(
      'Your 7 day trial of Indie runs until 8 Aug 2026.',
    );
    expect(mail.body.join(' ')).toContain(
      'your card is charged $10 per month plus any VAT or sales tax, renewing monthly until you cancel',
    );
  });

  it('links the welcome to the oldest own app once one is imported', async () => {
    const { notifier, notify, findMany } = build(true, [
      cardTrial({ apps: [{ id: 'app_1' }] }),
    ]);

    await notifier.sweep(START);

    expect(mailOf(notify)[2].action?.path).toBe('/apps/app_1');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          apps: {
            where: { isCompetitor: false },
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: { id: true },
          },
        }) as Record<string, unknown>,
      }) as Record<string, unknown>,
    );
  });

  it('notifies a legacy trial with the copy it started with', async () => {
    const { notifier, notify } = build(true, [row()]);

    await notifier.sweep(START);

    expect(mailOf(notify)[2].body[0]).toBe(
      'Your trial runs until 8 Aug 2026, with the full Indie limits.',
    );
  });

  it('tells a cancelled card trial that nothing is charged', async () => {
    const { notifier, notify } = build(true, [
      cardTrial({ cancelAtPeriodEnd: true, trialNoticeDay: 3 }),
    ]);

    await notifier.sweep(new Date(ENDS.getTime() - 74 * HOUR_MS));

    expect(mailOf(notify)[2].body.join(' ')).toContain('nothing is charged');
  });

  it('sends the charge reminder 74 hours ahead and states the time left', async () => {
    const { notifier, notify, update } = build(true, [
      cardTrial({ trialNoticeDay: 3 }),
    ]);

    await notifier.sweep(new Date(ENDS.getTime() - 74 * HOUR_MS));

    const [, event, mail] = notify.mock.calls[0] as [
      string,
      string,
      { subject: string; body: string[] },
    ];
    expect(event).toBe('trial.day5');
    expect(mail.subject).toBe('3 days left on your asobeast trial');
    expect(mail.body[0]).toContain('plus any VAT or sales tax');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 5 },
    });
  });

  it('waits for stripe to report the end of a trial that is still trialing', async () => {
    const { notifier, notify, update } = build(true, [
      cardTrial({ trialNoticeDay: 5 }),
    ]);

    await expect(notifier.sweep(at(7))).resolves.toBe(0);
    expect(notify).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('emails a refused trial once and retries a failed send', async () => {
    const { notifier, notify, update, findMany } = build(
      true,
      [],
      [{ id: 'ws_refused' }],
    );

    await expect(notifier.sweep(START)).resolves.toBe(1);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        trialRefusedSubscriptionId: { not: null },
        trialNoticeDay: null,
        subscriptionId: null,
      },
      select: { id: true },
    });
    expect(notify).toHaveBeenCalledWith(
      'ws_refused',
      'trial.refused',
      expect.objectContaining({
        subject: 'Your asobeast free trial could not start',
      }) as Record<string, unknown>,
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_refused' },
      data: { trialNoticeDay: 8 },
    });

    update.mockClear();
    notify.mockResolvedValue('failed');
    await expect(notifier.sweep(START)).resolves.toBe(0);
    expect(update).not.toHaveBeenCalled();
  });

  it('skips day 8 for a workspace that is still entitled and records it', async () => {
    const { notifier, notify, update } = build(true, [
      cardTrial({
        subscriptionStatus: 'active',
        planExpiresAt: at(40),
        trialNoticeDay: 5,
      }),
    ]);

    await expect(notifier.sweep(at(8))).resolves.toBe(0);
    expect(notify).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 8 },
    });
  });

  it('closes the notices of a trial that bought or converted early', async () => {
    const { notifier, notify, update } = build(true, [
      cardTrial({
        subscriptionStatus: 'active',
        planExpiresAt: at(40),
        trialNoticeDay: 0,
      }),
    ]);

    await notifier.sweep(at(3));

    expect(notify).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 8 },
    });
  });

  it('sends day 8 to a cancelled trial with a plan to choose', async () => {
    const { notifier, notify } = build(true, [
      cardTrial({
        plan: 'free',
        subscriptionStatus: 'canceled',
        trialNoticeDay: 5,
      }),
    ]);

    await notifier.sweep(at(8));

    const [, event, mail] = mailOf(notify);
    expect(event).toBe('trial.day8');
    expect(mail.action?.label).toBe('Choose a plan');
  });

  it('sends the card variant of day 8 once the first charge was declined', async () => {
    const { notifier, notify } = build(true, [
      cardTrial({
        plan: 'free',
        subscriptionStatus: 'past_due',
        trialNoticeDay: 5,
      }),
    ]);

    await notifier.sweep(new Date(at(7).getTime() + 60 * 60 * 1000));

    const [, event, mail] = mailOf(notify);
    expect(event).toBe('trial.day8');
    expect(mail.action?.label).toBe('Finish the payment');
  });

  it('starts the decline reminders from a day 8 that told of the decline', async () => {
    const { notifier, update, updateMany } = build(true, [
      cardTrial({
        plan: 'free',
        subscriptionStatus: 'past_due',
        trialNoticeDay: 5,
      }),
    ]);

    await notifier.sweep(at(8));

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'ws_1',
        subscriptionStatus: { in: ['past_due', 'unpaid'] },
        firstPaidAt: null,
        dunningNotifiedAt: null,
      },
      data: { dunningNotifiedAt: at(8) },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 8 },
    });
  });

  it('treats a plan Stripe stopped retrying as a failed first charge', async () => {
    const { notifier, notify } = build(true, [
      cardTrial({
        plan: 'free',
        subscriptionStatus: 'unpaid',
        trialNoticeDay: 5,
      }),
    ]);

    await notifier.sweep(at(8));

    expect(mailOf(notify)[2].action?.label).toBe('Finish the payment');
  });

  it('records no decline when a cancelled trial ends', async () => {
    const { notifier, update, updateMany } = build(true, [
      cardTrial({
        plan: 'free',
        subscriptionStatus: 'canceled',
        trialNoticeDay: 5,
      }),
    ]);

    await notifier.sweep(at(8));

    expect(updateMany).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 8 },
    });
  });

  it('records day 8 without a second email once the declined charge was mailed', async () => {
    const { notifier, notify, update } = build(true, [
      cardTrial({
        plan: 'free',
        subscriptionStatus: 'past_due',
        trialNoticeDay: 5,
        dunningNotifiedAt: at(7),
      }),
    ]);

    await notifier.sweep(new Date(at(7).getTime() + 60 * 60 * 1000));

    expect(notify).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({
      where: { id: 'ws_1' },
      data: { trialNoticeDay: 8 },
    });
  });

  it.each([
    [13, ['trial.day8']],
    [14, []],
  ])(
    'tries the end of trial email for fourteen days, %i days after it',
    async (days, events) => {
      const { notifier, notify, update } = build(true, [
        cardTrial({
          plan: 'free',
          subscriptionStatus: 'past_due',
          trialNoticeDay: 5,
        }),
      ]);

      await notifier.sweep(new Date(ENDS.getTime() + days * DAY_MS));

      expect(notify.mock.calls.map(([, event]: unknown[]) => event)).toEqual(
        events,
      );
      expect(update).toHaveBeenCalledWith({
        where: { id: 'ws_1' },
        data: { trialNoticeDay: 8 },
      });
    },
  );
});
