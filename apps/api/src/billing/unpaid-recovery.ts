import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { isRefusedRequest } from './stripe-errors';
import { StripeService, VOIDING_METADATA_KEY } from './stripe.service';

const PERIOD_INVOICES: ReadonlySet<Stripe.Invoice.BillingReason | null> =
  new Set(['subscription_create', 'subscription_cycle', 'subscription_update']);

const isOfAPeriod = ({ billing_reason }: Stripe.Invoice): boolean =>
  PERIOD_INVOICES.has(billing_reason);

const wasLeftBehind = (invoice: Stripe.Invoice): boolean =>
  invoice.billing_reason === 'subscription_cycle' &&
  invoice.auto_advance === false &&
  (invoice.status === 'draft' ||
    (invoice.status === 'open' &&
      invoice.metadata?.[VOIDING_METADATA_KEY] !== undefined));

const isPaidCharge = (invoice: Stripe.Invoice): boolean =>
  invoice.status === 'paid' && invoice.amount_paid > 0;

export const newestCharge = (
  invoices: readonly Stripe.Invoice[],
): Stripe.Invoice | undefined =>
  invoices.find(
    (invoice) =>
      isOfAPeriod(invoice) &&
      invoice.status !== 'void' &&
      invoice.status !== 'draft' &&
      !wasLeftBehind(invoice),
  );

const spendsCredit = (invoice: Stripe.Invoice): boolean =>
  invoice.status === 'draft' && invoice.starting_balance < 0;

@Injectable()
export class UnpaidRecovery {
  private readonly logger = new Logger(UnpaidRecovery.name);

  constructor(private readonly stripe: StripeService) {}

  async settled(
    subscription: Stripe.Subscription,
  ): Promise<Stripe.Subscription> {
    if (subscription.status !== 'unpaid' || subscription.pause_collection) {
      return subscription;
    }
    const invoices = await this.stripe.listInvoices(subscription.id);
    const left = invoices.filter(wasLeftBehind);
    const charge = newestCharge(invoices);
    const owes = invoices.some(
      (invoice) => invoice.status === 'open' && !wasLeftBehind(invoice),
    );
    if (left.length === 0 || owes || !charge || !isPaidCharge(charge)) {
      return subscription;
    }

    const paidAt = charge.status_transitions.paid_at ?? 0;
    if (paidAt < left[0].created) {
      if (left.some(({ created }) => created <= paidAt)) {
        this.reportStuck(subscription, null);
      }
      return subscription;
    }

    if (left.some(spendsCredit)) {
      this.logger.error(
        `subscription ${subscription.id} was paid but stays unpaid, because voiding the draft invoices stripe never collected would spend the account credit of its customer; remove the credit in the dashboard, let the nightly check run, then add it again`,
      );
      return subscription;
    }

    const refusal = await this.voidAll(left);
    const settled = await this.stripe.retrieveSubscription(subscription.id);
    if (settled.status === 'unpaid') this.reportStuck(subscription, refusal);
    else if (!refusal) {
      this.logger.log(
        `subscription ${subscription.id} was paid after stripe gave up, so the ${left.length} invoices it never collected are void`,
      );
    }
    return settled;
  }

  private async voidAll(invoices: Stripe.Invoice[]): Promise<Error | null> {
    try {
      for (const invoice of invoices) await this.stripe.voidLeftBehind(invoice);
      return null;
    } catch (error) {
      if (isRefusedRequest(error)) return error;
      throw error;
    }
  }

  private reportStuck({ id }: Stripe.Subscription, refusal: Error | null) {
    this.logger.error(
      `subscription ${id} was paid but stays unpaid; void the draft invoices stripe never collected in the dashboard to start it again`,
      refusal ?? undefined,
    );
  }
}
