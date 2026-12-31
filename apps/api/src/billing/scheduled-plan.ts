import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import type { PaidPlanName } from '@asobeast/shared';
import { PriceCatalog } from './price-catalog';
import { StripeService } from './stripe.service';

export type PriceLookup = (priceId: string) => { plan: PaidPlanName };

const ENDED_SCHEDULES = new Set<Stripe.SubscriptionSchedule.Status>([
  'canceled',
  'completed',
  'released',
]);

export interface ScheduledPlanChange {
  pendingPlan: PaidPlanName | null;
  downgradeWarnedAt: null;
}

@Injectable()
export class ScheduledPlans {
  private readonly logger = new Logger(ScheduledPlans.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prices: PriceCatalog,
  ) {}

  async changeFor(
    workspace: { pendingPlan: string | null },
    subscription: Stripe.Subscription,
    now: Date,
  ): Promise<ScheduledPlanChange | null> {
    const scheduleId = scheduleIdOf(subscription);
    if (!scheduleId) return scheduledPlanChange(workspace, null);

    try {
      const schedule = await this.stripe.retrieveSchedule(scheduleId);
      return scheduledPlanChange(
        workspace,
        nextPhasePlan(schedule, now, (priceId) => this.prices.require(priceId)),
      );
    } catch (error) {
      this.logger.warn(
        `could not resolve the scheduled plan from stripe schedule ${scheduleId}, so the recorded one is kept`,
        error,
      );
      return null;
    }
  }
}

export function scheduledPlanChange(
  workspace: { pendingPlan: string | null },
  pendingPlan: PaidPlanName | null,
): ScheduledPlanChange | null {
  if (pendingPlan === workspace.pendingPlan) return null;
  return { pendingPlan, downgradeWarnedAt: null };
}

export function scheduleIdOf(subscription: Stripe.Subscription): string | null {
  const schedule = subscription.schedule;
  if (typeof schedule === 'string') return schedule;
  return schedule?.id ?? null;
}

export function nextPhasePlan(
  schedule: Stripe.SubscriptionSchedule,
  now: Date,
  lookup: PriceLookup,
): PaidPlanName | null {
  if (ENDED_SCHEDULES.has(schedule.status)) return null;
  const seconds = Math.floor(now.getTime() / 1000);
  const upcoming = schedule.phases.find((phase) => phase.start_date > seconds);
  const priceId = priceIdOf(upcoming?.items[0]);
  return priceId ? lookup(priceId).plan : null;
}

function priceIdOf(
  item: Stripe.SubscriptionSchedule.Phase.Item | undefined,
): string | null {
  const price = item?.price;
  if (typeof price === 'string') return price;
  return price?.id ?? null;
}
