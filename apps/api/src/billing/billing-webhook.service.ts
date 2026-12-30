import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Workspace } from '@prisma/client';
import { UnrecoverableError } from 'bullmq';
import type Stripe from 'stripe';
import {
  isPaidPlan,
  PLANS,
  planPriceLabel,
  type PlanName,
} from '@asobeast/shared';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AccountNotifier, noticeSettled } from './account-notifier.service';
import {
  paymentFailed,
  trialChargeFailed,
  type OwedCharge,
} from './account-mail';
import { type BillingEventOutcome } from './billing-event-outcome';
import { BillingEventQueue } from './billing-event-queue';
import { entersDunning, leavesDunning, NO_DUNNING } from './dunning';
import { PriceCatalog, UnknownPriceError } from './price-catalog';
import { nextPhasePlan, scheduleIdOf } from './scheduled-plan';
import type { SubscriptionStatus } from './subscription-status';
import { projectionOf, stateFrom } from './subscription-state';
import { FirstPayment } from './first-payment';
import { TrialStarts, isRefusedTrial, notRefusedTrial } from './trial-starts';
import { StripeService } from './stripe.service';
import { UnpaidRecovery } from './unpaid-recovery';
import {
  customerIdOfEvent,
  isHandled,
  subscriptionIdOf,
  workspaceIdOf,
} from './webhook-events';
import { WORKSPACE_METADATA_KEY, workspaceNamedBy } from './workspace-link';

const RECEIPT_JUSTIFICATION =
  'a stripe delivery names its workspace in metadata, not in the request scope';

const AWAITS_REPLAY = 'It will not be retried until an operator replays it.';

export interface WebhookReceipt {
  received: true;
  pending: boolean;
}

@Injectable()
export class BillingWebhookService {
  private readonly logger = new Logger(BillingWebhookService.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prices: PriceCatalog,
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
    private readonly notifier: AccountNotifier,
    private readonly config: ConfigService<Env, true>,
    private readonly events: BillingEventQueue,
    private readonly trialStarts: TrialStarts,
    private readonly firstPayment: FirstPayment,
    private readonly unpaidRecovery: UnpaidRecovery,
  ) {}

  verify(payload: Buffer, signature: string | undefined): Stripe.Event {
    const secret = this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    if (!this.stripe.enabled || !secret) {
      throw new ServiceUnavailableException('Billing is not configured');
    }
    if (!signature) {
      throw new BadRequestException('Missing stripe-signature header');
    }
    try {
      return this.stripe.constructEvent(payload, signature, secret);
    } catch (error) {
      this.logger.warn('rejected a webhook delivery', error);
      throw new BadRequestException('Invalid stripe signature');
    }
  }

  receive(event: Stripe.Event): Promise<WebhookReceipt> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      RECEIPT_JUSTIFICATION,
      () => this.record(event),
    );
  }

  private async record(event: Stripe.Event): Promise<WebhookReceipt> {
    try {
      await this.prisma.billingEvent.create({
        data: {
          id: event.id,
          type: event.type,
          workspaceId: workspaceIdOf(event, WORKSPACE_METADATA_KEY),
          createdAt: new Date(event.created * 1000),
          payload: event as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      return { received: true, pending: await this.awaitingWork(event.id) };
    }
    return { received: true, pending: true };
  }

  private async awaitingWork(eventId: string): Promise<boolean> {
    const stored = await this.prisma.billingEvent.findUnique({
      where: { id: eventId },
      select: { processedAt: true, outcome: true, failure: true },
    });
    if (stored?.processedAt) {
      this.logger.log(
        `stripe event ${eventId} was already received and is already settled as ${stored.outcome}`,
      );
      return false;
    }
    const awaitsReplay = stored?.failure?.endsWith(AWAITS_REPLAY) ?? false;
    this.logger.log(
      `stripe event ${eventId} was already received and ${awaitsReplay ? 'waits for an operator to replay it' : 'is still unprocessed'}`,
    );
    return !awaitsReplay;
  }

  process(eventId: string): Promise<void> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      RECEIPT_JUSTIFICATION,
      () => this.apply(eventId),
    );
  }

  replay(eventId: string, workspaceId: string): Promise<void> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      RECEIPT_JUSTIFICATION,
      async () => {
        const [row, workspace] = await Promise.all([
          this.prisma.billingEvent.findUnique({ where: { id: eventId } }),
          this.prisma.workspace.findUnique({ where: { id: workspaceId } }),
        ]);
        if (!row || !workspace || !namesWorkspace(row, workspace)) {
          throw new NotFoundException(
            'No such billing event for this workspace',
          );
        }
        await this.prisma.billingEvent.update({
          where: { id: eventId },
          data: { processedAt: null, outcome: null, failure: null },
        });
        await this.events
          .enqueue(eventId, `replay-${Date.now()}`)
          .catch(async (error: unknown) => {
            await this.prisma.billingEvent.update({
              where: { id: eventId },
              data: {
                processedAt: row.processedAt,
                outcome: row.outcome,
                failure: row.failure,
              },
            });
            throw error;
          });
        this.logger.log(
          `stripe event ${eventId} replayed for workspace ${workspaceId}`,
        );
      },
    );
  }

  private async apply(eventId: string): Promise<void> {
    const row = await this.prisma.billingEvent.findUnique({
      where: { id: eventId },
    });
    if (!row || row.processedAt) return;

    try {
      const outcome = await this.dispatch(
        row.payload as unknown as Stripe.Event,
      );
      await this.prisma.billingEvent.update({
        where: { id: eventId },
        data: { processedAt: new Date(), outcome, failure: null },
      });
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error);
      this.logger.error(`stripe event ${eventId} failed`, error);
      const awaitsReplay = await this.awaitsAnOperator(error);
      const failure = awaitsReplay ? `${cause} ${AWAITS_REPLAY}` : cause;
      await this.prisma.billingEvent.update({
        where: { id: eventId },
        data: { failure },
      });
      if (awaitsReplay) {
        this.logger.error(
          `stripe event ${eventId} will not be retried until an operator replays it`,
        );
        throw new UnrecoverableError(failure);
      }
      throw error;
    }
  }

  private async awaitsAnOperator(error: unknown): Promise<boolean> {
    if (!(error instanceof UnknownPriceError)) return false;
    await this.prices.refresh();
    return this.prices.configured && !this.prices.find(error.priceId);
  }

  private async dispatch(event: Stripe.Event): Promise<BillingEventOutcome> {
    if (!isHandled(event.type)) {
      this.logger.debug(`ignoring unhandled stripe event ${event.type}`);
      return 'ignored';
    }
    const subscriptionId = subscriptionIdOf(event);
    if (!subscriptionId) {
      this.logger.warn(`stripe event ${event.id} names no subscription`);
      return 'ignored';
    }
    const subscription = await this.stripe.retrieveSubscription(subscriptionId);
    return this.applySubscription(event, subscription);
  }

  private async applySubscription(
    event: Stripe.Event,
    received: Stripe.Subscription,
  ): Promise<BillingEventOutcome> {
    const workspace = await this.workspaceFor(event, received);
    if (!workspace) {
      return this.orphaned(
        event,
        received,
        'names no workspace this instance knows',
      );
    }

    const customerId = customerIdOf(received);
    if (
      workspace.billingCustomerId &&
      workspace.billingCustomerId !== customerId
    ) {
      return this.orphaned(
        event,
        received,
        `names workspace ${workspace.id}, which belongs to customer ${workspace.billingCustomerId}`,
      );
    }

    if (isRefusedTrial(workspace, received)) {
      this.logger.log(
        `stripe event ${event.id} names subscription ${received.id}, whose trial on workspace ${workspace.id} was refused, so it is ignored`,
      );
      return 'ignored';
    }

    const subscription = await this.unpaidRecovery.settled(received);
    const firstPaidAt = await this.firstPayment.record(workspace, subscription);
    const eventAt = new Date(event.created * 1000);
    if (
      workspace.subscriptionEventAt &&
      workspace.subscriptionEventAt > eventAt
    ) {
      this.logger.log(
        `stripe event ${event.id} is older than the state workspace ${workspace.id} already holds`,
      );
      return 'ignored';
    }

    const everPaid = firstPaidAt !== null;
    const state = stateFrom(subscription, this.prices, everPaid);
    const projected = await this.prisma.workspace.updateMany({
      where: {
        id: workspace.id,
        billingCustomerId: workspace.billingCustomerId,
        ...notRefusedTrial(subscription.id),
      },
      data: {
        ...projectionOf(state, workspace, new Date()),
        subscriptionEventAt: eventAt,
        billingCustomerId: customerId,
        ...reopenedCapacity(state.plan),
        ...(await this.dunning(
          workspace,
          subscription,
          state.status,
          everPaid,
        )),
        ...(await this.pending(workspace, subscription, eventAt)),
      },
    });
    if (projected.count === 0) {
      throw new Error(
        `workspace ${workspace.id} changed while event ${event.id} was applied; retrying against the stored row`,
      );
    }
    this.logger.log(
      `workspace ${workspace.id} is now ${state.plan} (${state.status})`,
    );
    await this.trialStarts.settle(workspace, subscription);
    return 'applied';
  }

  private orphaned(
    event: Stripe.Event,
    subscription: Stripe.Subscription,
    reason: string,
  ): BillingEventOutcome {
    this.logger.warn(
      `stripe event ${event.id} for subscription ${subscription.id} on customer ${customerIdOf(subscription)} ${reason}; settled as orphaned for the nightly reconciliation to report`,
    );
    return 'orphaned';
  }

  private async pending(
    workspace: Workspace,
    subscription: Stripe.Subscription,
    now: Date,
  ): Promise<{ pendingPlan?: string | null; downgradeWarnedAt?: null }> {
    const scheduleId = scheduleIdOf(subscription);
    if (!scheduleId) return this.settled(workspace, null);

    try {
      const schedule = await this.stripe.retrieveSchedule(scheduleId);
      return this.settled(
        workspace,
        nextPhasePlan(schedule, now, (priceId) => this.prices.find(priceId)),
      );
    } catch (error) {
      this.logger.warn(`could not read stripe schedule ${scheduleId}`, error);
      return {};
    }
  }

  private settled(
    workspace: Workspace,
    pendingPlan: string | null,
  ): { pendingPlan?: string | null; downgradeWarnedAt?: null } {
    if (pendingPlan === workspace.pendingPlan) return {};
    return { pendingPlan, downgradeWarnedAt: null };
  }

  private async dunning(
    workspace: Workspace,
    subscription: Stripe.Subscription,
    status: SubscriptionStatus,
    everPaid: boolean,
  ): Promise<{ dunningNotifiedAt?: Date | null; declineReminderDay?: null }> {
    if (leavesDunning(workspace, status)) return NO_DUNNING;
    if (!entersDunning(workspace, status)) return {};

    const outcome = everPaid
      ? await this.notifier.notify(
          workspace.id,
          'billing.payment_failed',
          paymentFailed(),
        )
      : await this.notifier.notify(
          workspace.id,
          'billing.trial_charge_failed',
          trialChargeFailed(this.owedCharge(subscription)),
        );
    if (!noticeSettled(outcome)) return {};
    return { dunningNotifiedAt: new Date() };
  }

  private owedCharge(subscription: Stripe.Subscription): OwedCharge | null {
    try {
      const plan = this.prices.planOf(subscription);
      return {
        plan: PLANS[plan].displayName,
        price: planPriceLabel(plan, this.prices.intervalOf(subscription)),
      };
    } catch (error) {
      if (error instanceof UnknownPriceError) return null;
      throw error;
    }
  }

  private async workspaceFor(
    event: Stripe.Event,
    subscription: Stripe.Subscription,
  ) {
    const named =
      workspaceIdOf(event, WORKSPACE_METADATA_KEY) ??
      workspaceNamedBy(subscription);
    if (named) {
      return this.prisma.workspace.findUnique({ where: { id: named } });
    }
    const customerId = customerIdOf(subscription);
    if (!customerId) return null;
    return this.prisma.workspace.findUnique({
      where: { billingCustomerId: customerId },
    });
  }
}

function namesWorkspace(
  row: { workspaceId: string | null; payload: Prisma.JsonValue },
  workspace: { id: string; billingCustomerId: string | null },
): boolean {
  if (row.workspaceId !== null) return row.workspaceId === workspace.id;
  const customer = customerIdOfEvent(row.payload as unknown as Stripe.Event);
  return customer !== null && customer === workspace.billingCustomerId;
}

function reopenedCapacity(plan: PlanName) {
  if (!isPaidPlan(plan)) return {};
  return { overLimitSince: null, overLimitNotifiedAt: null };
}

function customerIdOf(subscription: Stripe.Subscription): string {
  return typeof subscription.customer === 'string'
    ? subscription.customer
    : subscription.customer.id;
}

function isDuplicate(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
