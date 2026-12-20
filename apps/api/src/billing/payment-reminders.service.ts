import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { NEVER_HELD_A_PLAN } from '../auth/entry-step';
import { TrialOffers } from '../auth/trial-offers';
import { OWNER_ROLE } from '../auth/workspace-roles';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AccountNotifier, noticeSettled } from './account-notifier.service';
import {
  declinedChargeReminder,
  signupReminder,
  type AccountMail,
} from './account-mail';
import { dueDeclineReminder, UNPAID_STATUSES } from './dunning';

const SWEEP_JUSTIFICATION =
  'unfinished payments are found across every workspace before reminding each';

const DAY_MS = 24 * 60 * 60 * 1000;

const SIGNUP_REMINDER_AFTER_MS = DAY_MS;

const SIGNUP_REMINDER_UNTIL_MS = 7 * DAY_MS;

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
    private readonly offers: TrialOffers,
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
    const due = [
      ...(await this.declinedCharges(now)),
      ...(await this.unfinishedSignups(now)),
    ];
    for (const reminder of due) {
      if (await this.remind(reminder)) delivered += 1;
    }
    if (delivered > 0) this.logger.log(`sent ${delivered} payment reminders`);
    return delivered;
  }

  private async declinedCharges(now: Date): Promise<Reminder[]> {
    const declined = await this.prisma.workspace.findMany({
      where: {
        ...STILL_OPEN,
        subscriptionStatus: { in: UNPAID_STATUSES },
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

  private async unfinishedSignups(now: Date): Promise<Reminder[]> {
    const owners = await this.prisma.user.findMany({
      where: {
        role: OWNER_ROLE,
        emailVerifiedAt: {
          gt: new Date(now.getTime() - SIGNUP_REMINDER_UNTIL_MS),
          lte: new Date(now.getTime() - SIGNUP_REMINDER_AFTER_MS),
        },
        workspace: {
          ...STILL_OPEN,
          ...NEVER_HELD_A_PLAN,
          signupRemindedAt: null,
        },
      },
      include: { workspace: true },
    });
    const reminders: Reminder[] = [];
    for (const owner of owners) {
      const offer = await this.offers.offerFor(owner, now);
      if (offer === null) continue;
      reminders.push({
        workspaceId: owner.workspaceId,
        event: 'signup.reminder',
        mail: signupReminder(offer.days),
        sent: { signupRemindedAt: now },
      });
    }
    return reminders;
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
