import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AccountNotifier, noticeSettled } from './account-notifier.service';
import { declinedChargeReminder, type AccountMail } from './account-mail';
import { dueDeclineReminder } from './dunning';

const SWEEP_JUSTIFICATION =
  'unfinished payments are found across every workspace before reminding each';

const STILL_OPEN = {
  suspendedAt: null,
  deletionRequestedAt: null,
} satisfies Prisma.WorkspaceWhereInput;

interface Reminder {
  workspaceId: string;
  event: string;
  mail: AccountMail;
  sent: Prisma.WorkspaceUpdateInput;
}

@Injectable()
export class PaymentReminders {
  private readonly logger = new Logger(PaymentReminders.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
    private readonly notifier: AccountNotifier,
    private readonly config: ConfigService<Env, true>,
  ) {}

  sweep(now = new Date()): Promise<number> {
    if (!this.config.get('BILLING_ENABLED', { infer: true })) {
      return Promise.resolve(0);
    }
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      SWEEP_JUSTIFICATION,
      () => this.remindDue(now),
    );
  }

  private async remindDue(now: Date): Promise<number> {
    let delivered = 0;
    for (const reminder of await this.declinedCharges(now)) {
      if (await this.remind(reminder)) delivered += 1;
    }
    if (delivered > 0) this.logger.log(`sent ${delivered} payment reminders`);
    return delivered;
  }

  private async declinedCharges(now: Date): Promise<Reminder[]> {
    const declined = await this.prisma.workspace.findMany({
      where: {
        ...STILL_OPEN,
        subscriptionStatus: 'past_due',
        firstPaidAt: null,
        cancelAtPeriodEnd: false,
        dunningNotifiedAt: { not: null },
      },
      select: { id: true, dunningNotifiedAt: true, declineReminderDay: true },
    });
    return declined.flatMap((workspace) => {
      const day = dueDeclineReminder(workspace, now);
      if (day === null) return [];
      return {
        workspaceId: workspace.id,
        event: `billing.trial_charge_reminder_day${day}`,
        mail: declinedChargeReminder(day),
        sent: { declineReminderDay: day },
      };
    });
  }

  private async remind({
    workspaceId,
    event,
    mail,
    sent,
  }: Reminder): Promise<boolean> {
    const outcome = await this.notifier.notify(workspaceId, event, mail);
    if (!noticeSettled(outcome)) return false;
    await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: sent,
    });
    return outcome === 'delivered';
  }
}
