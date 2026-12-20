import { ConfigService } from '@nestjs/config';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AccountNotifier } from './account-notifier.service';
import { PaymentReminders } from './payment-reminders.service';

const NOW = new Date('2026-08-20T10:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

interface DeclinedRow {
  id: string;
  dunningNotifiedAt: Date | null;
  declineReminderDay: number | null;
}

describe('PaymentReminders', () => {
  const build = ({
    billing = true,
    declined = [],
  }: {
    billing?: boolean;
    declined?: DeclinedRow[];
  }) => {
    const notify = jest.fn().mockResolvedValue('delivered');
    const update = jest.fn().mockResolvedValue({});
    const findWorkspaces = jest.fn().mockResolvedValue(declined);

    const reminders = new PaymentReminders(
      {
        workspace: { findMany: findWorkspaces, update },
      } as unknown as PrismaService,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: <T>(
          _justification: string,
          work: () => Promise<T>,
        ) => work(),
      } as unknown as CrossTenantAccess,
      { notify } as unknown as AccountNotifier,
      { get: () => billing } as unknown as ConfigService<Env, true>,
    );

    return { reminders, notify, update, findWorkspaces };
  };

  it('sends nothing on a self hosted instance', async () => {
    const { reminders, findWorkspaces } = build({ billing: false });

    await expect(reminders.sweep(NOW)).resolves.toBe(0);
    expect(findWorkspaces).not.toHaveBeenCalled();
  });

  describe('after a declined first charge', () => {
    const declinedRow = (over: Partial<DeclinedRow> = {}): DeclinedRow => ({
      id: 'ws_1',
      dunningNotifiedAt: daysAgo(3),
      declineReminderDay: null,
      ...over,
    });

    it.each([
      [3, daysAgo(3), null],
      [7, daysAgo(7), 3],
      [7, daysAgo(30), null],
    ])(
      'sends the day %s reminder once and records it',
      async (day, dunningNotifiedAt, declineReminderDay) => {
        const { reminders, notify, update } = build({
          declined: [declinedRow({ dunningNotifiedAt, declineReminderDay })],
        });

        await expect(reminders.sweep(NOW)).resolves.toBe(1);
        expect(notify).toHaveBeenCalledTimes(1);
        expect(notify).toHaveBeenCalledWith(
          'ws_1',
          `billing.trial_charge_reminder_day${day}`,
          expect.anything(),
        );
        expect(update).toHaveBeenCalledWith({
          where: { id: 'ws_1' },
          data: { declineReminderDay: day },
        });
      },
    );

    it('retries a failed send and closes one nobody can receive', async () => {
      const { reminders, notify, update } = build({
        declined: [declinedRow()],
      });

      notify.mockResolvedValueOnce('failed');
      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(update).not.toHaveBeenCalled();

      notify.mockResolvedValueOnce('skipped');
      await expect(reminders.sweep(NOW)).resolves.toBe(0);
      expect(update).toHaveBeenCalledTimes(1);
    });
  });
});
