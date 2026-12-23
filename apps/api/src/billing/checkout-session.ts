import { createHash } from 'node:crypto';
import type Stripe from 'stripe';
import type { CheckoutTheme, CheckoutUi, TrialOffer } from '@asobeast/shared';
import type { Env } from '../config/env';
import { brandingFor } from './checkout-branding';
import { WORKSPACE_METADATA_KEY } from './workspace-link';

export type TaxCollection = 'none' | 'stripe_tax' | 'managed_payments';

type TaxSwitches = Pick<Env, 'STRIPE_TAX_ENABLED' | 'STRIPE_MANAGED_PAYMENTS'>;

export interface CheckoutSessionInput {
  customerId: string;
  priceId: string;
  workspaceId: string;
  returnUrl: string;
  cancelUrl: string;
  taxCollection: TaxCollection;
  trial?: TrialOffer;
  ui?: CheckoutUi;
  theme?: CheckoutTheme;
}

const CHECKOUT_LOCALE = 'en';
const CHECKOUT_CHOICE_KEY = 'asobeastCheckoutChoice';
const SHARED_SESSION_MIN_MS = 1_800_000;

export function taxCollectionOf(switches: TaxSwitches): TaxCollection {
  if (switches.STRIPE_MANAGED_PAYMENTS) return 'managed_payments';
  return switches.STRIPE_TAX_ENABLED ? 'stripe_tax' : 'none';
}

function taxParams(
  taxCollection: TaxCollection,
): Partial<Stripe.Checkout.SessionCreateParams> {
  if (taxCollection === 'managed_payments') {
    return { managed_payments: { enabled: true } };
  }
  return {
    tax_id_collection: { enabled: true },
    customer_update: { address: 'auto', name: 'auto' },
    automatic_tax: { enabled: taxCollection === 'stripe_tax' },
  };
}

function uiParams(
  input: CheckoutSessionInput,
): Partial<Stripe.Checkout.SessionCreateParams> {
  if (input.ui === 'embedded') {
    return { ui_mode: 'embedded_page', return_url: input.returnUrl };
  }
  return { success_url: input.returnUrl, cancel_url: input.cancelUrl };
}

export function trialSubmitMessage(days: number): string {
  return `$0 today. Your ${days} day trial ends on the date shown above, then the plan price plus any VAT or sales tax is charged and renews until you cancel. Cancel any time from Settings, Billing.`;
}

function trialParams(
  trial: TrialOffer | undefined,
  taxCollection: TaxCollection,
): Partial<Stripe.Checkout.SessionCreateParams> {
  if (!trial) return {};
  if (taxCollection === 'managed_payments') {
    return { payment_method_collection: 'always' };
  }
  return {
    payment_method_collection: 'always',
    custom_text: { submit: { message: trialSubmitMessage(trial.days) } },
  };
}

function trialSubscriptionData(
  trial: TrialOffer | undefined,
): Partial<Stripe.Checkout.SessionCreateParams.SubscriptionData> {
  if (!trial) return {};
  return {
    trial_period_days: trial.days,
    trial_settings: { end_behavior: { missing_payment_method: 'cancel' } },
  };
}

const choiceOf = (params: Stripe.Checkout.SessionCreateParams): string =>
  createHash('sha256').update(JSON.stringify(params)).digest('hex');

export const withCheckoutChoice = (
  params: Stripe.Checkout.SessionCreateParams,
): Stripe.Checkout.SessionCreateParams => ({
  ...params,
  metadata: { ...params.metadata, [CHECKOUT_CHOICE_KEY]: choiceOf(params) },
});

export function sharesCheckout(
  open: Stripe.Checkout.Session,
  params: Stripe.Checkout.SessionCreateParams,
  now: number,
): boolean {
  const choice = params.metadata?.[CHECKOUT_CHOICE_KEY];
  return (
    choice !== undefined &&
    open.metadata?.[CHECKOUT_CHOICE_KEY] === choice &&
    open.expires_at * 1000 - now >= SHARED_SESSION_MIN_MS
  );
}

export function checkoutSessionParams(
  input: CheckoutSessionInput,
): Stripe.Checkout.SessionCreateParams {
  return {
    mode: 'subscription',
    customer: input.customerId,
    line_items: [{ price: input.priceId, quantity: 1 }],
    client_reference_id: input.workspaceId,
    subscription_data: {
      metadata: { [WORKSPACE_METADATA_KEY]: input.workspaceId },
      billing_mode: { type: 'flexible' },
      ...trialSubscriptionData(input.trial),
    },
    ...uiParams(input),
    allow_promotion_codes: true,
    branding_settings: brandingFor(input.theme),
    locale: CHECKOUT_LOCALE,
    billing_address_collection: 'required',
    ...taxParams(input.taxCollection),
    ...trialParams(input.trial, input.taxCollection),
  };
}
