import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { isMissingResource } from './stripe-errors';
import {
  STRIPE_CLIENT,
  type StripeApi,
  type StripeClient,
} from './stripe.client';

const INVOICES_READ_MAX = 10_000;

export const VOIDING_METADATA_KEY = 'asobeast_never_collected';

@Injectable()
export class StripeService {
  constructor(@Inject(STRIPE_CLIENT) private readonly client: StripeClient) {}

  get enabled(): boolean {
    return this.client !== null;
  }

  requireConfigured(): void {
    if (!this.client) throw notConfigured();
  }

  private get stripe(): StripeApi {
    if (!this.client) throw notConfigured();
    return this.client;
  }

  createCustomer(
    params: Stripe.CustomerCreateParams,
    idempotencyKey: string,
  ): Promise<Stripe.Customer> {
    return this.stripe.customers.create(params, { idempotencyKey });
  }

  createCheckoutSession(
    params: Stripe.Checkout.SessionCreateParams,
    idempotencyKey: string,
  ): Promise<Stripe.Checkout.Session> {
    return this.stripe.checkout.sessions.create(params, { idempotencyKey });
  }

  retrieveCheckoutSession(id: string): Promise<Stripe.Checkout.Session> {
    return this.stripe.checkout.sessions.retrieve(id);
  }

  expireCheckoutSession(id: string): Promise<Stripe.Checkout.Session> {
    return this.stripe.checkout.sessions.expire(id);
  }

  async deleteCustomer(id: string): Promise<void> {
    await this.stripe.customers.del(id).catch((error: unknown) => {
      if (!isMissingResource(error)) throw error;
    });
  }

  async customerExists(id: string): Promise<boolean> {
    try {
      const customer = await this.stripe.customers.retrieve(id);
      return !customer.deleted;
    } catch (error) {
      if (isMissingResource(error)) return false;
      throw error;
    }
  }

  listCustomerSubscriptions(customer: string): Promise<Stripe.Subscription[]> {
    return this.stripe.subscriptions
      .list({ customer, status: 'all', limit: 100 })
      .then((page) => page.data);
  }

  createPortalSession(
    params: Stripe.BillingPortal.SessionCreateParams,
    idempotencyKey: string,
  ): Promise<Stripe.BillingPortal.Session> {
    return this.stripe.billingPortal.sessions.create(params, {
      idempotencyKey,
    });
  }

  retrieveSchedule(id: string): Promise<Stripe.SubscriptionSchedule> {
    return this.stripe.subscriptionSchedules.retrieve(id);
  }

  listPrices(lookupKeys: string[]): Promise<Stripe.Price[]> {
    return this.stripe.prices
      .list({ lookup_keys: lookupKeys, active: true, limit: 100 })
      .then((page) => page.data);
  }

  retrieveSubscription(id: string): Promise<Stripe.Subscription> {
    return this.stripe.subscriptions.retrieve(id);
  }

  cancelRefusedTrial(id: string): Promise<Stripe.Subscription> {
    return this.stripe.subscriptions.cancel(
      id,
      { invoice_now: false, prorate: false },
      { idempotencyKey: `trial-refused:${id}` },
    );
  }

  retrievePaymentMethod(id: string): Promise<Stripe.PaymentMethod> {
    return this.stripe.paymentMethods.retrieve(id);
  }

  cancelAtPeriodEnd(
    id: string,
    requestedAt: Date,
  ): Promise<Stripe.Subscription> {
    return this.stripe.subscriptions.update(
      id,
      { cancel_at_period_end: true },
      { idempotencyKey: `cancel-at-end:${id}:${requestedAt.getTime()}` },
    );
  }

  keepRenewing(id: string, requestedAt: Date): Promise<Stripe.Subscription> {
    return this.stripe.subscriptions.update(
      id,
      { cancel_at_period_end: false },
      { idempotencyKey: `keep-renewing:${id}:${requestedAt.getTime()}` },
    );
  }

  releaseSchedule(id: string): Promise<Stripe.SubscriptionSchedule> {
    return this.stripe.subscriptionSchedules.release(id);
  }

  retrieveInvoice(id: string): Promise<Stripe.Invoice> {
    return this.stripe.invoices.retrieve(id);
  }

  listInvoices(subscription: string): Promise<Stripe.Invoice[]> {
    return this.stripe.invoices
      .list({ subscription, limit: 100 })
      .autoPagingToArray({ limit: INVOICES_READ_MAX });
  }

  async voidLeftBehind({ id, status }: Stripe.Invoice): Promise<void> {
    if (status === 'draft') {
      await this.stripe.invoices.update(id, {
        metadata: { [VOIDING_METADATA_KEY]: 'true' },
      });
      await this.stripe.invoices.finalizeInvoice(id, { auto_advance: false });
    }
    await this.stripe.invoices.voidInvoice(id);
  }

  listActiveSubscriptions(): AsyncIterable<Stripe.Subscription> {
    return this.stripe.subscriptions.list({ status: 'all', limit: 100 });
  }

  constructEvent(
    payload: Buffer,
    signature: string,
    secret: string,
  ): Stripe.Event {
    return this.stripe.webhooks.constructEvent(payload, signature, secret);
  }
}

function notConfigured(): ServiceUnavailableException {
  return new ServiceUnavailableException('Billing is not configured');
}
