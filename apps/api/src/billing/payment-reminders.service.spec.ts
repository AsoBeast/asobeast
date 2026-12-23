import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import type { AccountUser } from '../auth/auth.types';
import type { TrialOffers } from '../auth/trial-offers';
import { PrismaService } from '../prisma/prisma.service';
import { signupReminder, trialChargeFailed } from './account-mail';
import { AccountNotifier } from './account-notifier.service';
import { FIRST_CHARGE_OWED } from './dunning';
import { PaymentReminders } from './payment-reminders.service';

const NOW = new Date('2026-08-20T10:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

interface DeclinedRow {
  id: string;
  trialEndsAt: Date | null;
  dunningNotifiedAt: Date | null;
  declineReminderDay: number | null;
}

describe('PaymentReminders', () => {
  const build = ({
    billing = true,
    declined = [],
    owners = [],
    offer = { days: 7 },
  }: {
    billing?: boolean;
    declined?: DeclinedRow[];
    owners?: AccountUser[];
    offer?: { days: number } | null;
  }) => {
    const notify = jest.fn().mockResolvedValue('delivered');
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const findWorkspaces = jest.fn().mockResolvedValue(declined);
    const findOwners = jest.fn().mockResolvedValue(owners);
    const offerFor = jest.fn().mockResolvedValue(offer);

    const reminders = new PaymentReminders(
      {
        workspace: { findMany: findWorkspaces, updateMany },
        user: { findMany: findOwners },
      } as unknown as PrismaService,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: <T>(
          _justification: string,
          work: () => Promise<T>,
        ) => work(),
      } as unknown as CrossTenantAccess,
      { notify } as unknown as AccountNotifier,
      { offerFor } as unknown as TrialOffers,
      { get: () => billing } as unknown as ConfigService<Env, true>,
    );

    return {
      reminders,
      notify,
      updateMany,
      findWorkspaces,
      findOwners,
      offerFor,
    };
  };

  it('sends nothing on a self hosted instance', async () => {
    const { reminders, findWorkspaces } = build({ billing: false });

    await expect(reminders.sweep(NOW)).resolves.toBe(0);
    expect(findWorkspaces).not.toHaveBeenCalled();
  });

  describe('after a declined first charge', () => {
    const declinedRow = (over: Partial<DeclinedRow> = {}): DeclinedRow => ({
      id: 'ws_1',
      trialEndsAt: daysAgo(4),
      dunningNotifiedAt: daysAgo(3),
      declineReminderDay: null,
      ...over,
    });

    it.each([
      [3, daysAgo(3), null],
      [7, daysAgo(7), 3],
      [7, daysAgo(10), null],
    ])(
      'sends the day %s reminder once and records it',
      async (day, dunningNotifiedAt, declineReminderDay) => {
        const { reminders, notify, updateMany } = build({
          declined: [declinedRow({ dunningNotifiedAt, declineReminderDay })],
        });

        await expect(reminders.sweep(NOW)).resolves.toBe(1);
        expect(notify).toHaveBeenCalledTimes(1);
        expect(notify).toHaveBeenCalledWith(
          'ws_1',
          `billing.trial_charge_reminder_day${day}`,
          expect.anything(),
        );
        expect(updateMany).toHaveBeenCalledWith({
          where: { id: 'ws_1', ...FIRST_CHARGE_OWED },
          data: { declineReminderDay: day },
        });
      },
    );

    it('sends the first email when the decline was never mailed', async () => {
      const { reminders, notify, updateMany } = build({
        declined: [declinedRow({ dunningNotifiedAt: null })],
      });

      await expect(reminders.sweep(NOW)).resolves.toBe(1);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith(
        'ws_1',
        'billing.trial_charge_failed',
        trialChargeFailed(null),
      );
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: 'ws_1', ...FIRST_CHARGE_OWED },
        data: { dunningNotifiedAt: NOW },
      });
    });

    it('retries a failed send and closes one nobody can receive', async () => {
      const { reminders, notify, updateMany } = build({
        declined: [declinedRow()],
      });

      notify.mockResolvedValueOnce('failed');
      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(updateMany).not.toHaveBeenCalled();

      notify.mockResolvedValueOnce('skipped');
      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(updateMany).toHaveBeenCalledTimes(1);
    });
  });

  it('goes on with the next workspace when one throws', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    const { reminders, notify, findWorkspaces } = build({});
    const rows = ['ws_1', 'ws_2'].map((id) => ({
      id,
      trialEndsAt: daysAgo(4),
      dunningNotifiedAt: daysAgo(3),
      declineReminderDay: null,
    }));
    findWorkspaces.mockImplementation(({ where }: { where: { id?: string } }) =>
      Promise.resolve(rows.filter(({ id }) => !where.id || id === where.id)),
    );
    const failure = new Error('connection lost');
    notify.mockRejectedValueOnce(failure);

    await expect(reminders.sweep(NOW)).resolves.toBe(1);
    expect(notify).toHaveBeenLastCalledWith(
      'ws_2',
      'billing.trial_charge_reminder_day3',
      expect.anything(),
    );
    expect(error).toHaveBeenCalledWith(
      'billing.trial_charge_reminder_day3 for workspace ws_1 failed',
      failure,
    );
  });

  it('sends the declined charge emails before it looks for unfinished sign ups', async () => {
    const { reminders, notify, findOwners } = build({
      declined: [
        {
          id: 'ws_1',
          trialEndsAt: daysAgo(4),
          dunningNotifiedAt: daysAgo(3),
          declineReminderDay: null,
        },
      ],
    });
    findOwners.mockRejectedValue(new Error('connection lost'));

    await expect(reminders.sweep(NOW)).rejects.toThrow('connection lost');
    expect(notify).toHaveBeenCalledTimes(1);
  });

  describe('after an owner stopped at the card step', () => {
    const owner = {
      id: 'user_1',
      role: 'owner',
      workspaceId: 'ws_2',
    } as AccountUser;

    it('reminds once, names the trial on offer and records when', async () => {
      const { reminders, notify, updateMany, offerFor } = build({
        owners: [owner],
      });

      await expect(reminders.sweep(NOW)).resolves.toBe(1);
      expect(offerFor).toHaveBeenCalledWith(owner, NOW);
      expect(notify).toHaveBeenCalledWith(
        'ws_2',
        'signup.reminder',
        signupReminder(7),
      );
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: 'ws_2' },
        data: { signupRemindedAt: NOW },
      });
    });

    it('promises no trial to an owner who is not offered one', async () => {
      const { reminders, notify, updateMany } = build({
        owners: [owner],
        offer: null,
      });

      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(notify).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
    });

    it('keeps the reminder open when the email could not be sent', async () => {
      const { reminders, notify, updateMany } = build({ owners: [owner] });
      notify.mockResolvedValue('failed');

      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(updateMany).not.toHaveBeenCalled();
    });
  });
});
