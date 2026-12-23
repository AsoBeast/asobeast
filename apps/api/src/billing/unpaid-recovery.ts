import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { isRefusedRequest } from './stripe-errors';
import { StripeService } from './stripe.service';

const wasNeverCollected = ({
  status,
  attempted,
  auto_advance,
}: Stripe.Invoice): boolean =>
  status === 'draft' ||
  (status === 'open' && attempted === false && auto_advance === false);

export const isIssued = (invoice: Stripe.Invoice): boolean =>
  invoice.status !== 'void' && !wasNeverCollected(invoice);

export const isPaidCharge = (invoice: Stripe.Invoice): boolean =>
  invoice.status === 'paid' && invoice.amount_paid > 0;

const paidSince = (invoice: Stripe.Invoice, since: number): boolean =>
  isPaidCharge(invoice) && (invoice.status_transitions.paid_at ?? 0) >= since;

@Injectable()
export class UnpaidRecovery {
  private readonly logger = new Logger(UnpaidRecovery.name);

  constructor(private readonly stripe: StripeService) {}

  async settled(
    subscription: Stripe.Subscription,
  ): Promise<Stripe.Subscription> {
    if (subscription.status !== 'unpaid') return subscription;
    const invoices = await this.stripe.listInvoices(subscription.id);
    const newest = invoices.findIndex(isIssued);
    const left = invoices.slice(0, newest).filter(wasNeverCollected);
    if (left.length === 0 || !paidSince(invoices[newest], left[0].created)) {
      return subscription;
    }

    const refusal = await this.voidAll(left);
    const settled = await this.stripe.retrieveSubscription(subscription.id);
    if (refusal && settled.status === 'unpaid') {
      this.logger.error(
        `subscription ${subscription.id} was paid but stays unpaid, because stripe refused to void what it never collected; void its draft invoices in the dashboard`,
        refusal,
      );
    } else {
      this.logger.log(
        `subscription ${subscription.id} was paid after stripe gave up, so the ${left.length} invoices it never collected are void`,
      );
    }
    return settled;
  }

  private async voidAll(invoices: Stripe.Invoice[]): Promise<Error | null> {
    try {
      for (const invoice of invoices) await this.stripe.voidUnissued(invoice);
      return null;
    } catch (error) {
      if (isRefusedRequest(error)) return error;
      throw error;
    }
  }
}
