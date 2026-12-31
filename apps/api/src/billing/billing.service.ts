import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  CHECKOUT_RETURN_COMPLETE,
  CHECKOUT_RETURN_PARAM,
  CHECKOUT_RETURN_PORTAL,
  CHECKOUT_SESSION_PARAM,
  UPGRADE_PATH,
  type BillingCatalog,
  type BillingSession,
  type CheckoutTheme,
  type CheckoutUi,
} from '@asobeast/shared';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { AccountUser } from '../auth/auth.types';
import { EntrySteps } from '../auth/entry-steps';
import { TrialOffers } from '../auth/trial-offers';
import { BillingConflictError } from './billing.errors';
import { BillingReconciler } from './billing-reconciler.service';
import {
  checkoutSessionParams,
  sharesCheckout,
  taxCollectionOf,
  type TaxCollection,
  withCheckoutChoice,
} from './checkout-session';
import { PriceCatalog } from './price-catalog';
import { isMissingResource } from './stripe-errors';
import { StripeService } from './stripe.service';
import {
  holdsSubscription,
  pendingBy,
  stalledBy,
  type WorkspaceSubscription,
} from './subscription-status';
import { heldForWorkspace, heldSubscription } from './subscription-state';
import { WORKSPACE_METADATA_KEY, workspaceNamedBy } from './workspace-link';

const CHECKOUT_CLAIM_MS = 120_000;

const STRIPE_SESSION_PLACEHOLDER = '{CHECKOUT_SESSION_ID}';

export const CHECKOUT_IN_FLIGHT =
  'A checkout is already being opened for this workspace. Try again in a couple of minutes.';

export const ALREADY_SUBSCRIBED =
  'This workspace already has a subscription. Change the plan or cancel it in the billing portal instead of buying a second one.';

export const SUBSCRIPTION_NEEDS_ATTENTION =
  'This workspace already has a subscription that is not collecting. Pay the open invoice in the billing portal, or add a payment method if none is open, to switch it back on rather than buying a second one.';

export const PAYMENT_PENDING =
  'Your last payment is still being confirmed. This usually takes a minute; if it has not completed within a day the attempt expires and you can try again.';

export const NO_BILLING_ACCOUNT =
  'This workspace has no billing account yet. Choose a plan on the upgrade page to start one.';

export const CONFIRM_EMAIL_FIRST =
  'Confirm your email address first. Open the link we sent you, then start the trial.';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prices: PriceCatalog,
    private readonly reconciler: BillingReconciler,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly trialOffers: TrialOffers,
    private readonly entrySteps: EntrySteps,
  ) {}

  async catalog(): Promise<BillingCatalog> {
    await this.prices.refreshIfStale();
    return {
      enabled: this.missingConfiguration().length === 0,
      prices: this.prices.prices,
      managedPayments: this.taxCollection() === 'managed_payments',
      ...this.publishableKey(),
    };
  }

  private refuseUnconfirmed(user: AccountUser): void {
    if (this.entrySteps.stepFor(user) !== 'confirm-email') return;
    throw new ForbiddenException(CONFIRM_EMAIL_FIRST);
  }

  private publishableKey(): Pick<BillingCatalog, 'publishableKey'> {
    const key = this.config.get('STRIPE_PUBLISHABLE_KEY', { infer: true });
    return key && this.stripe.enabled ? { publishableKey: key } : {};
  }

  async checkout(
    user: AccountUser,
    priceId: string,
    ui: CheckoutUi = 'hosted',
    theme?: CheckoutTheme,
  ): Promise<BillingSession> {
    this.refuseUnconfirmed(user);
    await this.prices.refreshIfStale();
    this.refuseUnprovisionableCheckout();
    const price = this.prices.require(priceId);
    await this.refuseSecondSubscription(user.workspaceId);
    const customerId = await this.customerFor(user);
    await this.refuseLiveSubscription(user.workspaceId, customerId);
    const trial = await this.trialOffers.offerFor(user);
    const returnUrl = withCheckoutMarker(
      trial ? this.webUrl('/') : this.returnUrl(),
    );

    const workspaceId = user.workspaceId;
    const params = withCheckoutChoice(
      checkoutSessionParams({
        customerId,
        priceId: price.priceId,
        workspaceId,
        returnUrl,
        cancelUrl: this.webUrl(UPGRADE_PATH),
        taxCollection: this.taxCollection(),
        trial: trial ?? undefined,
        ui,
        theme,
      }),
    );
    const attempt = randomUUID();
    await this.claimCheckout(workspaceId, attempt);
    try {
      const earlier = await this.earlierCheckout(workspaceId);
      if (earlier?.status === 'complete') {
        await this.refuseLiveSubscription(workspaceId, customerId);
      }
      if (earlier?.status === 'open') {
        if (sharesCheckout(earlier, params, Date.now())) {
          const answer = billingSessionOf(earlier, ui, returnUrl);
          if (await this.releaseCheckout(workspaceId, attempt)) return answer;
          throw new BillingConflictError(
            'checkout_in_flight',
            CHECKOUT_IN_FLIGHT,
          );
        }
        await this.expireEarlier(earlier.id);
      }
      const session = await this.stripe.createCheckoutSession(
        params,
        `checkout:${workspaceId}:${attempt}`,
      );

      const answer = billingSessionOf(session, ui, returnUrl);
      await this.recordCheckout(workspaceId, attempt, session.id);
      return answer;
    } catch (error) {
      await this.releaseCheckout(workspaceId, attempt);
      throw error;
    }
  }

  private async claimCheckout(
    workspaceId: string,
    attempt: string,
  ): Promise<void> {
    const now = new Date();
    const stale = new Date(now.getTime() - CHECKOUT_CLAIM_MS);
    const claimed = await this.prisma.workspace.updateMany({
      where: {
        id: workspaceId,
        OR: [{ checkoutClaimedAt: null }, { checkoutClaimedAt: { lt: stale } }],
      },
      data: { checkoutClaimedAt: now, checkoutClaimToken: attempt },
    });
    if (claimed.count === 0) {
      throw new BillingConflictError('checkout_in_flight', CHECKOUT_IN_FLIGHT);
    }
  }

  private async earlierCheckout(
    workspaceId: string,
  ): Promise<Stripe.Checkout.Session | null> {
    const workspace = await this.prisma.workspace.findFirst({
      select: { checkoutSessionId: true },
    });
    const sessionId = workspace?.checkoutSessionId;
    if (!sessionId) return null;

    try {
      return await this.stripe.retrieveCheckoutSession(sessionId);
    } catch (error) {
      if (!isMissingResource(error)) throw error;
      this.logger.warn(
        `stripe no longer knows the checkout session ${sessionId}, forgetting it`,
        error,
      );
      await this.forgetCheckout(workspaceId);
      return null;
    }
  }

  private async expireEarlier(sessionId: string): Promise<void> {
    await this.stripe.expireCheckoutSession(sessionId);
    this.logger.log(
      `expired the checkout session ${sessionId} before opening another`,
    );
  }

  private async forgetCheckout(workspaceId: string): Promise<void> {
    await this.prisma.workspace.updateMany({
      where: { id: workspaceId },
      data: { checkoutSessionId: null },
    });
  }

  private async recordCheckout(
    workspaceId: string,
    attempt: string,
    sessionId: string,
  ): Promise<void> {
    const recorded = await this.prisma.workspace.updateMany({
      where: { id: workspaceId, checkoutClaimToken: attempt },
      data: {
        checkoutSessionId: sessionId,
        checkoutClaimedAt: null,
        checkoutClaimToken: null,
      },
    });
    if (recorded.count > 0) return;

    this.logger.warn(
      `checkout ${attempt} lost the lease on workspace ${workspaceId} while Stripe was answering; expiring ${sessionId} rather than leaving it payable`,
    );
    await this.expireOrphan(sessionId);
    throw new BillingConflictError('checkout_in_flight', CHECKOUT_IN_FLIGHT);
  }

  private async releaseCheckout(
    workspaceId: string,
    attempt: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.workspace.updateMany({
      where: { id: workspaceId, checkoutClaimToken: attempt },
      data: { checkoutClaimedAt: null, checkoutClaimToken: null },
    });
    return count > 0;
  }

  private async expireOrphan(sessionId: string): Promise<void> {
    await this.stripe
      .expireCheckoutSession(sessionId)
      .catch((error: unknown) =>
        this.logger.error(
          `could not expire the orphaned checkout session ${sessionId}`,
          error,
        ),
      );
  }

  private async refuseLiveSubscription(
    workspaceId: string,
    customerId: string,
  ): Promise<void> {
    const held = await this.stripe.listCustomerSubscriptions(customerId);
    const live = heldForWorkspace(held, workspaceId);
    if (live) {
      this.logger.warn(
        `stripe already holds a live subscription for ${customerId} that no webhook recorded; reconciling workspace ${workspaceId} before refusing the checkout`,
      );
      await this.recordWhatStripeHolds(workspaceId);
      throw subscriptionExists(live.status, true);
    }

    const foreign = heldSubscription(held);
    if (!foreign) return;

    this.logger.error(
      `stripe subscription ${foreign.id} on customer ${customerId} names workspace ${workspaceNamedBy(foreign) ?? 'nobody'}, not ${workspaceId}; refusing the checkout rather than billing the customer twice`,
    );
    throw subscriptionExists(null, true);
  }

  private async recordWhatStripeHolds(workspaceId: string): Promise<void> {
    await this.reconciler
      .reconcileOne(workspaceId)
      .catch((error: unknown) =>
        this.logger.error(
          `workspace ${workspaceId} could not be reconciled while its checkout was refused`,
          error,
        ),
      );
  }

  async portal(user: AccountUser): Promise<string> {
    this.stripe.requireConfigured();
    const customerId = await this.liveCustomer(
      user.workspaceId,
      await this.storedCustomer(),
    );
    if (!customerId) throw new ConflictException(NO_BILLING_ACCOUNT);
    const session = await this.stripe.createPortalSession(
      {
        customer: customerId,
        return_url: markedReturn(
          this.returnUrl(),
          CHECKOUT_RETURN_PORTAL,
        ).toString(),
      },
      `portal:${user.workspaceId}:${minuteBucket()}`,
    );
    return session.url;
  }

  private taxCollection(): TaxCollection {
    return taxCollectionOf({
      STRIPE_TAX_ENABLED: this.config.get('STRIPE_TAX_ENABLED', {
        infer: true,
      }),
      STRIPE_MANAGED_PAYMENTS: this.config.get('STRIPE_MANAGED_PAYMENTS', {
        infer: true,
      }),
    });
  }

  private missingConfiguration(): string[] {
    const missing: string[] = [];
    if (!this.stripe.enabled) missing.push('STRIPE_SECRET_KEY');
    if (!this.prices.configured) missing.push('a price catalog');
    if (!this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true })) {
      missing.push('STRIPE_WEBHOOK_SECRET');
    }
    if (!this.config.get('WEB_PUBLIC_URL', { infer: true })) {
      missing.push('WEB_PUBLIC_URL');
    }
    return missing;
  }

  private refuseUnprovisionableCheckout(): void {
    const missing = this.missingConfiguration();
    if (missing.length === 0) return;

    this.logger.error(
      `refused a checkout because ${missing.join(', ')} is not configured; a payment taken now could never be provisioned`,
    );
    throw new ServiceUnavailableException(
      'Checkout is not configured on this instance.',
    );
  }

  private async refuseSecondSubscription(workspaceId: string): Promise<void> {
    if (!(await this.storedSubscription())) return;

    await this.recordWhatStripeHolds(workspaceId);
    const confirmed = await this.storedSubscription();
    if (!confirmed) return;

    throw subscriptionExists(
      confirmed.subscriptionStatus,
      confirmed.firstPaidAt !== null,
    );
  }

  private async storedSubscription(): Promise<StoredSubscription | null> {
    const workspace = await this.prisma.workspace.findFirst({
      select: {
        subscriptionId: true,
        subscriptionStatus: true,
        firstPaidAt: true,
      },
    });
    if (!workspace || !holdsSubscription(workspace)) return null;
    return workspace;
  }

  private async liveCustomer(
    workspaceId: string,
    stored: string | null,
  ): Promise<string | null> {
    if (!stored) return null;
    if (await this.stripe.customerExists(stored)) return stored;
    this.logger.warn(
      `workspace ${workspaceId} names stripe customer ${stored} that Stripe has no record of`,
    );
    return null;
  }

  private async customerFor(user: AccountUser): Promise<string> {
    const stored = await this.storedCustomer();
    const live = await this.liveCustomer(user.workspaceId, stored);
    if (live) return live;

    const customer = await this.stripe.createCustomer(
      {
        email: user.email,
        name: user.workspace.name,
        metadata: { [WORKSPACE_METADATA_KEY]: user.workspaceId },
      },
      customerKeyOf(user.workspaceId, stored),
    );
    const claimed = await this.prisma.workspace.updateMany({
      where: { id: user.workspaceId, billingCustomerId: stored },
      data: { billingCustomerId: customer.id },
    });
    if (claimed.count > 0) return customer.id;

    this.logger.warn(
      `workspace ${user.workspaceId} already carried a stripe customer; keeping the stored one`,
    );
    return (await this.storedCustomer()) ?? customer.id;
  }

  private async storedCustomer(): Promise<string | null> {
    const workspace = await this.prisma.workspace.findFirst({
      select: { billingCustomerId: true },
    });
    return workspace?.billingCustomerId ?? null;
  }

  private returnUrl(): string {
    const configured = this.config.get('STRIPE_PORTAL_RETURN_URL', {
      infer: true,
    });
    return configured ?? this.webUrl('/settings');
  }

  private webUrl(path: string): string {
    const base = this.config.get('WEB_PUBLIC_URL', { infer: true }) ?? '';
    return `${base}${path}`;
  }
}

function billingSessionOf(
  session: { url: string | null; client_secret: string | null },
  ui: CheckoutUi,
  returnUrl: string,
): BillingSession {
  if (ui === 'hosted') {
    if (!session.url) {
      throw new Error('Stripe returned a checkout session with no url');
    }
    return { url: session.url };
  }
  if (!session.client_secret) {
    throw new Error(
      'Stripe returned an embedded checkout session with no client secret',
    );
  }
  return { url: returnUrl, clientSecret: session.client_secret };
}

function markedReturn(returnUrl: string, marker: string): URL {
  const url = new URL(returnUrl);
  url.searchParams.set(CHECKOUT_RETURN_PARAM, marker);
  return url;
}

function withCheckoutMarker(returnUrl: string): string {
  const url = markedReturn(returnUrl, CHECKOUT_RETURN_COMPLETE);
  url.search = `${url.search}&${CHECKOUT_SESSION_PARAM}=${STRIPE_SESSION_PLACEHOLDER}`;
  return url.toString();
}

function minuteBucket(): number {
  return Math.floor(Date.now() / 60_000);
}

function customerKeyOf(workspaceId: string, replaced: string | null): string {
  return replaced
    ? `customer:${workspaceId}:replaces:${replaced}`
    : `customer:${workspaceId}`;
}

type StoredSubscription = WorkspaceSubscription & { firstPaidAt: Date | null };

function subscriptionExists(
  status: string | null,
  everPaid: boolean,
): BillingConflictError {
  if (pendingBy(status)) {
    return new BillingConflictError('checkout_in_flight', PAYMENT_PENDING);
  }
  return new BillingConflictError(
    'subscription_exists',
    stalledBy(status, everPaid)
      ? SUBSCRIPTION_NEEDS_ATTENTION
      : ALREADY_SUBSCRIBED,
  );
}
