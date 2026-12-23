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
  trialChargeFailed,
  type AccountMail,
} from './account-mail';
import {
  type DeclineNotice,
  dueDeclineNotice,
  FIRST_CHARGE_OWED,
} from './dunning';

const SWEEP_JUSTIFICATION =
  'unfinished payments are found across every workspace before reminding each';

const DAY_MS = 24 * 60 * 60 * 1000;

const SIGNUP_REMINDER_AFTER_MS = DAY_MS;

const SIGNUP_REMINDER_UNTIL_MS = 7 * DAY_MS;

const STILL_OPEN = {
  suspendedAt: null,
  deletionRequestedAt: null,
} satisfies Prisma.WorkspaceWhereInput;

const REMINDER_KINDS = ['declined', 'signup'] as const;

type ReminderKind = (typeof REMINDER_KINDS)[number];

interface Reminder {
  kind: ReminderKind;
  workspaceId: string;
  event: string;
  mail: AccountMail;
  sent: Prisma.WorkspaceUpdateManyMutationInput;
}

const declineNotice = (
  notice: DeclineNotice,
  now: Date,
): Pick<Reminder, 'event' | 'mail' | 'sent'> =>
  notice === 'first'
    ? {
        event: 'billing.trial_charge_failed',
        mail: trialChargeFailed(null),
        sent: { dunningNotifiedAt: now },
      }
    : {
        event: `billing.trial_charge_reminder_day${notice}`,
        mail: declinedChargeReminder(notice),
        sent: { declineReminderDay: notice },
      };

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
    for (const kind of REMINDER_KINDS) {
      for (const reminder of await this.dueOf(kind, now)) {
        try {
          if (!(await this.stillDue(reminder, now))) continue;
          if (await this.remind(reminder)) delivered += 1;
        } catch (error) {
          this.logger.error(
            `${reminder.event} for workspace ${reminder.workspaceId} failed`,
            error,
          );
        }
      }
    }
    if (delivered > 0) this.logger.log(`sent ${delivered} payment reminders`);
    return delivered;
  }

  private async stillDue(reminder: Reminder, now: Date): Promise<boolean> {
    const again = await this.dueOf(reminder.kind, now, reminder.workspaceId);
    return again.some(({ event }) => event === reminder.event);
  }

  private dueOf(
    kind: ReminderKind,
    now: Date,
    workspaceId?: string,
  ): Promise<Reminder[]> {
    return kind === 'declined'
      ? this.declinedCharges(now, workspaceId)
      : this.unfinishedSignups(now, workspaceId);
  }

  private async declinedCharges(
    now: Date,
    workspaceId?: string,
  ): Promise<Reminder[]> {
    const declined = await this.prisma.workspace.findMany({
      where: {
        ...(workspaceId && { id: workspaceId }),
        ...STILL_OPEN,
        ...FIRST_CHARGE_OWED,
        cancelAtPeriodEnd: false,
      },
      select: {
        id: true,
        trialEndsAt: true,
        dunningNotifiedAt: true,
        declineReminderDay: true,
      },
    });
    return declined.flatMap<Reminder>((workspace) => {
      const notice = dueDeclineNotice(workspace, now);
      if (notice === null) return [];
      return {
        kind: 'declined',
        workspaceId: workspace.id,
        ...declineNotice(notice, now),
      };
    });
  }

  private async unfinishedSignups(
    now: Date,
    workspaceId?: string,
  ): Promise<Reminder[]> {
    const owners = await this.prisma.user.findMany({
      where: {
        role: OWNER_ROLE,
        emailVerifiedAt: {
          gt: new Date(now.getTime() - SIGNUP_REMINDER_UNTIL_MS),
          lte: new Date(now.getTime() - SIGNUP_REMINDER_AFTER_MS),
        },
        workspace: {
          ...(workspaceId && { id: workspaceId }),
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
        kind: 'signup',
        workspaceId: owner.workspaceId,
        event: 'signup.reminder',
        mail: signupReminder(offer.days),
        sent: { signupRemindedAt: now },
      });
    }
    return reminders;
  }

  private async remind({
    kind,
    workspaceId,
    event,
    mail,
    sent,
  }: Reminder): Promise<boolean> {
    const outcome = await this.notifier.notify(workspaceId, event, mail);
    if (!noticeSettled(outcome)) return false;
    await this.prisma.workspace.updateMany({
      where: {
        id: workspaceId,
        ...(kind === 'declined' && FIRST_CHARGE_OWED),
      },
      data: sent,
    });
    return outcome === 'delivered';
  }
}
