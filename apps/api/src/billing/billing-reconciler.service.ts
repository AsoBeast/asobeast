import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Workspace } from '@prisma/client';
import { Queue } from 'bullmq';
import type Stripe from 'stripe';
import {
  FREE_PLAN,
  isPaidPlan,
  planOf,
  type BillingReconcileReport,
} from '@asobeast/shared';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { LAST_BILLING_RECONCILE_KEY, QUEUES } from '../jobs/jobs.types';
import { PrismaService } from '../prisma/prisma.service';
import { leavesDunning, NO_DUNNING } from './dunning';
import { PriceCatalog } from './price-catalog';
import {
  ScheduledPlans,
  scheduledPlanChange,
  type ScheduledPlanChange,
} from './scheduled-plan';
import { isMissingResource } from './stripe-errors';
import {
  heldForWorkspace,
  projectionOf,
  stateFrom,
  subscriptionIdOfSession,
  type SubscriptionState,
} from './subscription-state';
import { StripeService } from './stripe.service';
import { UnpaidRecovery } from './unpaid-recovery';
import { effectOf } from './subscription-status';
import { FirstPayment } from './first-payment';
import { TrialStarts, isRefusedTrial, notRefusedTrial } from './trial-starts';
import { belongsToWorkspace } from './workspace-link';

const RECONCILE_JUSTIFICATION =
  'reconciliation compares every workspace against the billing provider';

type Outcome = 'corrected' | 'agreed' | 'unreachable';

const nothingReconciled = (): BillingReconcileReport => ({
  checked: 0,
  corrected: 0,
  orphanSubscriptions: [],
  unreconciled: [],
});

@Injectable()
export class BillingReconciler {
  private readonly logger = new Logger(BillingReconciler.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prices: PriceCatalog,
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
    @InjectQueue(QUEUES.BILLING) private readonly queue: Queue,
    private readonly trialStarts: TrialStarts,
    private readonly firstPayment: FirstPayment,
    private readonly unpaidRecovery: UnpaidRecovery,
    private readonly scheduledPlans: ScheduledPlans,
  ) {}

  reconcile(): Promise<BillingReconcileReport> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      RECONCILE_JUSTIFICATION,
      () => this.sweep(),
    );
  }

  reconcileOne(
    workspaceId: string,
    sessionId?: string,
  ): Promise<BillingReconcileReport> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      RECONCILE_JUSTIFICATION,
      async () => {
        const workspace = await this.prisma.workspace.findUnique({
          where: { id: workspaceId },
        });
        if (!workspace) throw new NotFoundException('Workspace not found');
        await this.prices.refreshIfStale();

        const outcome = this.stripe.enabled
          ? await this.attempt(workspace, sessionId)
          : 'agreed';
        if (outcome === 'unreachable') {
          throw new ServiceUnavailableException(
            'Stripe could not be reached, so this workspace keeps the plan it already has. Try again shortly.',
          );
        }
        return {
          checked: 1,
          corrected: outcome === 'corrected' ? 1 : 0,
          orphanSubscriptions: [],
          unreconciled: [],
        };
      },
    );
  }

  private async sweep(): Promise<BillingReconcileReport> {
    if (!this.stripe.enabled) return nothingReconciled();

    const known = await this.prisma.workspace.findMany({
      where: {
        OR: [
          { subscriptionId: { not: null } },
          { plan: { not: FREE_PLAN } },
          { billingCustomerId: { not: null }, subscriptionId: null },
        ],
      },
    });

    let corrected = 0;
    const unreconciled: string[] = [];
    for (const workspace of known) {
      const outcome = await this.attempt(workspace);
      if (outcome === 'corrected') corrected += 1;
      if (outcome === 'unreachable') unreconciled.push(workspace.id);
    }

    const orphanSubscriptions = await this.orphans();
    this.logger.log(
      `reconciled ${known.length} workspaces, corrected ${corrected}, left ${unreconciled.length} unreconciled, found ${orphanSubscriptions.length} orphan subscriptions`,
    );
    const report = {
      checked: known.length,
      corrected,
      orphanSubscriptions,
      unreconciled,
    };
    await this.keep(report);
    return report;
  }

  private async keep(report: BillingReconcileReport): Promise<void> {
    try {
      const client = await this.queue.getBackend().client;
      await client.set(
        LAST_BILLING_RECONCILE_KEY,
        JSON.stringify({ ...report, finishedAt: new Date().toISOString() }),
      );
    } catch (error) {
      this.logger.warn(
        'the billing reconciliation report could not be kept for the operator metrics',
        error,
      );
    }
  }

  private async attempt(
    workspace: Workspace,
    sessionId?: string,
  ): Promise<Outcome> {
    try {
      const subscription = await this.desiredSubscription(workspace, sessionId);
      const corrected = subscription
        ? await this.correct(workspace, subscription)
        : await this.revokeUnknownSubscription(workspace);
      return corrected ? 'corrected' : 'agreed';
    } catch (error) {
      this.logger.error(
        `workspace ${workspace.id} could not be reconciled against Stripe, so it keeps ${workspace.plan}`,
        error,
      );
      return 'unreachable';
    }
  }

  private async correct(
    workspace: Workspace,
    held: Stripe.Subscription,
  ): Promise<boolean> {
    if (isRefusedTrial(workspace, held)) return false;
    const subscription = await this.unpaidRecovery.settled(held);
    const drifted = await this.align(workspace, subscription);
    const settlement = await this.trialStarts.settle(workspace, subscription);
    return drifted || settlement.outcome === 'refused';
  }

  private async align(
    workspace: Workspace,
    subscription: Stripe.Subscription,
  ): Promise<boolean> {
    const firstPaidAt = await this.firstPayment.record(workspace, subscription);
    const desired = stateFrom(subscription, this.prices, firstPaidAt !== null);
    const rescheduled = await this.scheduledPlans.changeFor(
      workspace,
      subscription,
      new Date(),
    );
    const drifted = !matches(workspace, desired);
    if (!drifted && !rescheduled) return false;
    this.logger.error(
      `workspace ${workspace.id} drifted from Stripe: local ${standing(workspace.plan, workspace.subscriptionStatus, workspace.pendingPlan)}, Stripe ${standing(desired.plan, desired.status, (rescheduled ?? workspace).pendingPlan)}`,
    );
    if (drifted) await this.project(workspace, desired);
    const recorded =
      rescheduled !== null &&
      (await this.reschedule(workspace, desired.subscriptionId, rescheduled));
    return drifted || recorded;
  }

  private async reschedule(
    workspace: Workspace,
    subscriptionId: string,
    change: ScheduledPlanChange,
  ): Promise<boolean> {
    const { count } = await this.prisma.workspace.updateMany({
      where: {
        id: workspace.id,
        subscriptionId,
        pendingPlan: workspace.pendingPlan,
      },
      data: change,
    });
    if (count === 0) {
      this.logger.warn(
        `workspace ${workspace.id} changed while its scheduled plan was being reconciled; leaving it for the next run`,
      );
    }
    return count > 0;
  }

  private async project(
    workspace: Workspace,
    desired: SubscriptionState,
  ): Promise<void> {
    const { count } = await this.prisma.workspace.updateMany({
      where: { id: workspace.id, ...notRefusedTrial(desired.subscriptionId) },
      data: {
        ...projectionOf(desired, workspace, new Date()),
        ...(leavesDunning(workspace, desired.status) && NO_DUNNING),
      },
    });
    if (count === 0) {
      this.logger.warn(
        `workspace ${workspace.id} was not projected onto subscription ${desired.subscriptionId}, because its trial was refused or the row is gone`,
      );
    }
  }

  private async desiredSubscription(
    workspace: Workspace,
    sessionId?: string,
  ): Promise<Stripe.Subscription | null> {
    const completed = sessionId
      ? await this.completedSubscription(workspace, sessionId)
      : null;
    const stored = completed ?? (await this.storedSubscription(workspace));
    if (stillHeld(stored)) return stored;
    return (await this.adoptableSubscription(workspace)) ?? stored;
  }

  private async completedSubscription(
    workspace: Workspace,
    sessionId: string,
  ): Promise<Stripe.Subscription | null> {
    const session = await this.stripe
      .retrieveCheckoutSession(sessionId)
      .catch((error: unknown) => {
        if (!isMissingResource(error)) throw error;
        this.logger.warn(
          `stripe does not know checkout session ${sessionId}; reconciling workspace ${workspace.id} from its customer instead`,
        );
        return null;
      });
    if (!session) return null;
    if (session.client_reference_id !== workspace.id) {
      this.logger.warn(
        `checkout session ${sessionId} references ${session.client_reference_id ?? 'nobody'}, not workspace ${workspace.id}; ignoring it`,
      );
      return null;
    }
    const subscriptionId = subscriptionIdOfSession(session);
    if (!subscriptionId) return null;

    const subscription = await this.stripe.retrieveSubscription(subscriptionId);
    return belongsToWorkspace(subscription, workspace.id) ? subscription : null;
  }

  private async storedSubscription(
    workspace: Workspace,
  ): Promise<Stripe.Subscription | null> {
    if (!workspace.subscriptionId) return null;

    try {
      return await this.stripe.retrieveSubscription(workspace.subscriptionId);
    } catch (error) {
      if (!isMissingResource(error)) throw error;
      this.logger.error(
        `workspace ${workspace.id} holds subscription ${workspace.subscriptionId} that Stripe has no record of`,
        error,
      );
      return null;
    }
  }

  private async adoptableSubscription(
    workspace: Workspace,
  ): Promise<Stripe.Subscription | null> {
    if (!workspace.billingCustomerId) return null;

    const adopted = heldForWorkspace(
      await this.customerSubscriptions(
        workspace.id,
        workspace.billingCustomerId,
      ),
      workspace.id,
    );
    if (!adopted) return null;

    this.logger.error(
      `workspace ${workspace.id} is billed for stripe subscription ${adopted.id} (${adopted.status}) that no webhook recorded; adopting it`,
    );
    return adopted;
  }

  private async customerSubscriptions(
    workspaceId: string,
    customerId: string,
  ): Promise<Stripe.Subscription[]> {
    try {
      return await this.stripe.listCustomerSubscriptions(customerId);
    } catch (error) {
      if (!isMissingResource(error)) throw error;
      this.logger.error(
        `workspace ${workspaceId} names stripe customer ${customerId} that Stripe has no record of`,
        error,
      );
      return [];
    }
  }

  private async revokeUnknownSubscription(
    workspace: Workspace,
  ): Promise<boolean> {
    if (!claimsSubscription(workspace)) return false;
    const revoked = await this.prisma.workspace.updateMany({
      where: {
        id: workspace.id,
        plan: workspace.plan,
        subscriptionId: workspace.subscriptionId,
      },
      data: {
        plan: FREE_PLAN,
        subscriptionId: null,
        subscriptionStatus: null,
        cancelAtPeriodEnd: false,
        ...scheduledPlanChange(workspace, null),
      },
    });
    if (revoked.count === 0) {
      this.logger.warn(
        `workspace ${workspace.id} changed while it was being reconciled; leaving it for the next run`,
      );
      return false;
    }

    this.logger.error(
      `workspace ${workspace.id} claimed ${workspace.plan} with no subscription Stripe recognises; revoked it`,
    );
    return true;
  }

  private async orphans(): Promise<string[]> {
    const owned = await this.ownedSubscriptions();
    const orphans: string[] = [];
    for await (const subscription of this.stripe.listActiveSubscriptions()) {
      if (owned.has(subscription.id)) continue;
      if (!ACTIVE_ENOUGH.has(subscription.status)) continue;
      orphans.push(subscription.id);
      this.logger.error(
        `stripe subscription ${subscription.id} (${subscription.status}) belongs to no workspace`,
      );
    }
    return orphans;
  }

  private async ownedSubscriptions(): Promise<Set<string>> {
    const rows = await this.prisma.workspace.findMany({
      where: { subscriptionId: { not: null } },
      select: { subscriptionId: true },
    });
    return new Set(
      rows.flatMap((row) => (row.subscriptionId ? [row.subscriptionId] : [])),
    );
  }
}

const ACTIVE_ENOUGH = new Set<Stripe.Subscription.Status>([
  'trialing',
  'active',
  'past_due',
]);

function stillHeld(subscription: Stripe.Subscription | null): boolean {
  return (
    subscription !== null && effectOf(subscription.status, true) !== 'gone'
  );
}

function claimsSubscription(workspace: Workspace): boolean {
  return (
    workspace.subscriptionId !== null || isPaidPlan(planOf(workspace.plan))
  );
}

function matches(workspace: Workspace, desired: SubscriptionState): boolean {
  return (
    workspace.subscriptionId === desired.subscriptionId &&
    workspace.plan === desired.plan &&
    workspace.subscriptionStatus === desired.status &&
    workspace.cancelAtPeriodEnd === desired.cancelAtPeriodEnd &&
    sameMoment(workspace.planExpiresAt, desired.planExpiresAt)
  );
}

function standing(
  plan: string,
  status: string | null,
  pendingPlan: string | null,
): string {
  const held = `${plan}/${status ?? 'none'}`;
  return pendingPlan ? `${held} switching to ${pendingPlan}` : held;
}

function sameMoment(left: Date | null, right: Date | null): boolean {
  if (left === null || right === null) return left === right;
  return left.getTime() === right.getTime();
}
