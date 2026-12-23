import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PLANS,
  billingIntervalOf,
  effectivePlan,
  formatUtcDate,
  paidPlanOf,
  planRenewalTerms,
  utcDayOf,
} from '@asobeast/shared';
import { isEntitled } from '../auth/entitlement';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AccountNotifier, noticeSettled } from './account-notifier.service';
import {
  trialNotice,
  trialRefused,
  type TrialNoticeContext,
} from './account-mail';
import { declineNoticesEnded, FIRST_CHARGE_OWED, leftUnpaid } from './dunning';
import {
  TRIAL_ENDED_NOTICE,
  dueTrialNotice,
  timeLeftLabel,
  type TrialNoticeDay,
} from './trial-notices';

const SWEEP_JUSTIFICATION =
  'trial milestones are counted across every workspace before notifying each';

const DAY_MS = 24 * 60 * 60 * 1000;

const TRIAL_SELECT = {
  id: true,
  plan: true,
  trialStartedAt: true,
  trialEndsAt: true,
  trialNoticeDay: true,
  billingInterval: true,
  cancelAtPeriodEnd: true,
  subscriptionId: true,
  subscriptionStatus: true,
  firstPaidAt: true,
  planExpiresAt: true,
  dunningNotifiedAt: true,
  apps: {
    where: { isCompetitor: false },
    orderBy: { createdAt: 'asc' },
    take: 1,
    select: { id: true },
  },
} as const;

interface TrialRow {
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

@Injectable()
export class TrialNotifier {
  private readonly logger = new Logger(TrialNotifier.name);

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
      () => this.notifyDue(now),
    );
  }

  private async notifyDue(now: Date): Promise<number> {
    const trials: TrialRow[] = await this.prisma.workspace.findMany({
      where: {
        trialStartedAt: { not: null },
        OR: [
          { trialNoticeDay: null },
          { trialNoticeDay: { lt: TRIAL_ENDED_NOTICE } },
        ],
        AND: [
          { OR: [{ subscriptionId: null }, { trialClaimedAt: { not: null } }] },
        ],
      },
      select: TRIAL_SELECT,
    });

    let sent = 0;
    for (const workspace of trials) {
      sent += await this.countSent(workspace.id, () =>
        this.notifyTrial(workspace, now),
      );
    }

    sent += await this.notifyRefused();
    if (sent > 0) this.logger.log(`sent ${sent} trial notices`);
    return sent;
  }

  private async countSent(
    workspaceId: string,
    notify: () => Promise<boolean>,
  ): Promise<number> {
    try {
      return (await notify()) ? 1 : 0;
    } catch (error) {
      this.logger.error(
        `trial notice for workspace ${workspaceId} failed`,
        error,
      );
      return 0;
    }
  }

  private async notifyTrial(workspace: TrialRow, now: Date): Promise<boolean> {
    const day = noticeDayOf(workspace, now);
    if (day === null) return false;
    if (
      day === TRIAL_ENDED_NOTICE &&
      (isEntitled(workspace, now) ||
        declineAlreadyMailed(workspace) ||
        endedTooLongAgo(workspace, now))
    ) {
      await this.record(workspace.id, { trialNoticeDay: TRIAL_ENDED_NOTICE });
      return false;
    }

    const outcome = await this.notifier.notify(
      workspace.id,
      `trial.day${day}`,
      trialNotice(day, this.contextOf(workspace, now)),
    );
    if (!noticeSettled(outcome)) return false;

    if (day === TRIAL_ENDED_NOTICE && firstChargeFailed(workspace)) {
      await this.startDeclineReminders(workspace.id, now);
    }
    await this.record(workspace.id, { trialNoticeDay: day });
    return outcome === 'delivered';
  }

  private async notifyRefused(): Promise<number> {
    const refused = await this.prisma.workspace.findMany({
      where: {
        trialRefusedSubscriptionId: { not: null },
        trialNoticeDay: null,
        subscriptionId: null,
      },
      select: { id: true },
    });

    let sent = 0;
    for (const { id } of refused) {
      sent += await this.countSent(id, () => this.notifyRefusal(id));
    }
    return sent;
  }

  private async notifyRefusal(workspaceId: string): Promise<boolean> {
    const outcome = await this.notifier.notify(
      workspaceId,
      'trial.refused',
      trialRefused(),
    );
    if (!noticeSettled(outcome)) return false;
    await this.record(workspaceId, { trialNoticeDay: TRIAL_ENDED_NOTICE });
    return outcome === 'delivered';
  }

  private startDeclineReminders(workspaceId: string, now: Date) {
    return this.prisma.workspace.updateMany({
      where: { id: workspaceId, ...FIRST_CHARGE_OWED, dunningNotifiedAt: null },
      data: { dunningNotifiedAt: now },
    });
  }

  private record(
    workspaceId: string,
    data: { trialNoticeDay: TrialNoticeDay },
  ) {
    return this.prisma.workspace.update({ where: { id: workspaceId }, data });
  }

  private contextOf(workspace: TrialRow, now: Date): TrialNoticeContext {
    const paid = paidPlanOf(workspace.plan);
    return {
      card: workspace.subscriptionId !== null,
      days: this.lengthOf(workspace),
      plan: PLANS[paid ?? effectivePlan(workspace, now)].displayName,
      price: priceOf(workspace),
      endsOn: formatDay(workspace.trialEndsAt),
      timeLeft: timeLeftLabel(workspace.trialEndsAt ?? now, now),
      cancelling: workspace.cancelAtPeriodEnd,
      chargeFailed: firstChargeFailed(workspace),
      firstAppId: workspace.apps[0]?.id ?? null,
    };
  }

  private lengthOf({ trialStartedAt, trialEndsAt }: TrialRow): number {
    if (!trialStartedAt || !trialEndsAt) {
      return this.config.get('TRIAL_DAYS', { infer: true });
    }
    return Math.round(
      (trialEndsAt.getTime() - trialStartedAt.getTime()) / DAY_MS,
    );
  }
}

function firstChargeFailed(workspace: TrialRow): boolean {
  return (
    leftUnpaid(workspace.subscriptionStatus) && workspace.firstPaidAt === null
  );
}

function declineAlreadyMailed(workspace: TrialRow): boolean {
  return firstChargeFailed(workspace) && workspace.dunningNotifiedAt !== null;
}

function endedTooLongAgo({ trialEndsAt }: TrialRow, now: Date): boolean {
  return trialEndsAt !== null && declineNoticesEnded(trialEndsAt, now);
}

function noticeDayOf(workspace: TrialRow, now: Date): TrialNoticeDay | null {
  const due = dueTrialNotice(workspace, now);
  if (due === null) return null;
  const stillTrialing = workspace.subscriptionStatus === 'trialing';
  if (due === TRIAL_ENDED_NOTICE && stillTrialing) return null;
  const cardTrialEnded = workspace.subscriptionId !== null && !stillTrialing;
  return cardTrialEnded ? TRIAL_ENDED_NOTICE : due;
}

function priceOf(workspace: TrialRow): string | null {
  if (workspace.subscriptionId === null) return null;
  const plan = paidPlanOf(workspace.plan);
  const interval = billingIntervalOf(workspace.billingInterval);
  return plan && interval ? planRenewalTerms(plan, interval) : null;
}

function formatDay(endsAt: Date | null): string {
  return endsAt ? formatUtcDate(utcDayOf(endsAt)) : 'the end of the trial';
}
