import {
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CheckoutTheme,
  CheckoutUi,
  EntryStep,
  TrialOffer,
} from '@asobeast/shared';
import type { AccountUser } from '../auth/auth.types';
import type { EntrySteps } from '../auth/entry-steps';
import type { TrialOffers } from '../auth/trial-offers';
import {
  BillingService,
  CONFIRM_EMAIL_FIRST,
  NO_BILLING_ACCOUNT,
  PAYMENT_PENDING,
  SUBSCRIPTION_NEEDS_ATTENTION,
} from './billing.service';
import { BillingConflictError } from './billing.errors';
import { brandingFor } from './checkout-branding';
import { BillingReconciler } from './billing-reconciler.service';
import { PriceCatalog, UnknownPriceError } from './price-catalog';
import { StripeService } from './stripe.service';
import { WORKSPACE_METADATA_KEY } from './workspace-link';

const WORKSPACE = 'ws_billing';
const MARKER = '?checkout=complete&session_id={CHECKOUT_SESSION_ID}';

const CONFIG: Record<string, string | boolean | undefined> = {
  STRIPE_SECRET_KEY: 'sk_test',
  STRIPE_TAX_ENABLED: false,
  STRIPE_MANAGED_PAYMENTS: false,
  STRIPE_PRICE_INDIE_MONTHLY: 'price_indie_month',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  WEB_PUBLIC_URL: 'https://app.example.com',
  STRIPE_PORTAL_RETURN_URL: undefined,
};

const owner = (billingCustomerId: string | null): AccountUser =>
  ({
    id: 'usr_owner',
    email: 'owner@example.com',
    workspaceId: WORKSPACE,
    workspace: { id: WORKSPACE, name: 'Owner', billingCustomerId },
  }) as unknown as AccountUser;

function leaseIsFree(
  row: { checkoutClaimedAt: Date | null },
  clauses: Array<{ checkoutClaimedAt?: { lt?: Date } | null }>,
): boolean {
  return clauses.some((clause) => {
    if (clause.checkoutClaimedAt === null)
      return row.checkoutClaimedAt === null;
    const before = clause.checkoutClaimedAt?.lt;
    if (!before || row.checkoutClaimedAt === null) return false;
    return row.checkoutClaimedAt.getTime() < before.getTime();
  });
}

describe('BillingService', () => {
  const build = (
    storedCustomer: string | null,
    subscription: {
      subscriptionId: string | null;
      subscriptionStatus: string | null;
      firstPaidAt?: Date | null;
    } = { subscriptionId: null, subscriptionStatus: null },
    env: Record<string, string | boolean | undefined> = {},
    offer: TrialOffer | null = null,
    entryStep?: EntryStep,
  ) => {
    const values = { ...CONFIG, ...env };
    const createCustomer = jest.fn().mockResolvedValue({ id: 'cus_created' });
    const customerExists = jest.fn().mockResolvedValue(true);
    const createCheckoutSession = jest.fn((params: { ui_mode?: string }) =>
      Promise.resolve(
        params.ui_mode === 'embedded_page'
          ? { id: 'cs_new', url: null, client_secret: 'cs_new_secret' }
          : { id: 'cs_new', url: 'https://checkout.stripe.test/session' },
      ),
    );
    const createPortalSession = jest
      .fn()
      .mockResolvedValue({ url: 'https://portal.stripe.test/session' });
    const listCustomerSubscriptions = jest.fn().mockResolvedValue([]);
    const retrieveCheckoutSession = jest
      .fn()
      .mockResolvedValue({ id: 'cs_old', status: 'open' });
    const expireCheckoutSession = jest.fn().mockResolvedValue(undefined);

    const row: {
      billingCustomerId: string | null;
      checkoutSessionId: string | null;
      checkoutClaimedAt: Date | null;
      checkoutClaimToken: string | null;
    } = {
      billingCustomerId: storedCustomer,
      checkoutSessionId: null,
      checkoutClaimedAt: null,
      checkoutClaimToken: null,
    };
    const updateMany = jest.fn(
      (args: {
        where: {
          OR?: Array<{ checkoutClaimedAt?: { lt?: Date } | null }>;
          checkoutClaimToken?: string;
          billingCustomerId?: string | null;
        };
        data: Partial<typeof row>;
      }) => {
        if (args.where.OR !== undefined && !leaseIsFree(row, args.where.OR)) {
          return Promise.resolve({ count: 0 });
        }
        if (
          args.where.checkoutClaimToken !== undefined &&
          args.where.checkoutClaimToken !== row.checkoutClaimToken
        ) {
          return Promise.resolve({ count: 0 });
        }
        if (
          'billingCustomerId' in args.where &&
          args.where.billingCustomerId !== row.billingCustomerId
        ) {
          return Promise.resolve({ count: 0 });
        }
        Object.assign(row, args.data);
        return Promise.resolve({ count: 1 });
      },
    );
    const prisma = {
      workspace: {
        findFirst: jest.fn(() => Promise.resolve({ ...row, ...subscription })),
        updateMany,
      },
    } as unknown as PrismaService;

    const config = {
      get: (key: string) => values[key],
    } as unknown as ConfigService<Env, true>;

    const reconcileOne = jest.fn().mockResolvedValue({
      checked: 1,
      corrected: 1,
      orphanSubscriptions: [],
      unreconciled: [],
    });

    const service = new BillingService(
      {
        enabled: values['STRIPE_SECRET_KEY'] !== undefined,
        requireConfigured: () => undefined,
        createCustomer,
        customerExists,
        createCheckoutSession,
        createPortalSession,
        listCustomerSubscriptions,
        retrieveCheckoutSession,
        expireCheckoutSession,
      } as unknown as StripeService,
      new PriceCatalog(config, { enabled: false } as StripeService),
      { reconcileOne } as unknown as BillingReconciler,
      prisma,
      config,
      {
        offerFor: jest.fn().mockResolvedValue(offer),
      } as unknown as TrialOffers,
      { stepFor: () => entryStep } as unknown as EntrySteps,
    );

    return {
      service,
      updateMany,
      createCustomer,
      customerExists,
      createCheckoutSession,
      createPortalSession,
      listCustomerSubscriptions,
      retrieveCheckoutSession,
      expireCheckoutSession,
      reconcileOne,
      row,
    };
  };

  it('refuses a price it does not recognise before it calls Stripe', async () => {
    const { service, createCheckoutSession } = build(null);

    await expect(
      service.checkout(owner(null), 'price_unknown'),
    ).rejects.toBeInstanceOf(UnknownPriceError);
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it('refuses an owner who has not confirmed the address before it touches anything', async () => {
    const { service, createCheckoutSession, createCustomer, updateMany } =
      build(null, undefined, {}, null, 'confirm-email');

    const refresh = jest.spyOn(PriceCatalog.prototype, 'refreshIfStale');
    const refusal = service.checkout(owner(null), 'price_indie_month');

    await expect(refusal).rejects.toBeInstanceOf(ForbiddenException);
    await expect(refusal).rejects.toThrow(CONFIRM_EMAIL_FIRST);
    expect(updateMany).not.toHaveBeenCalled();
    expect(createCustomer).not.toHaveBeenCalled();
    expect(createCheckoutSession).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    refresh.mockRestore();
  });

  it.each([['choose-plan' as const], [undefined]])(
    'opens checkout for an owner whose step is %s',
    async (entryStep) => {
      const { service, createCheckoutSession } = build(
        null,
        undefined,
        {},
        null,
        entryStep,
      );

      await service.checkout(owner(null), 'price_indie_month');

      expect(createCheckoutSession).toHaveBeenCalledTimes(1);
    },
  );

  it('links the session back to the workspace on both sides', async () => {
    const { service, createCheckoutSession } = build('cus_existing');

    await expect(
      service.checkout(owner('cus_existing'), 'price_indie_month'),
    ).resolves.toEqual({ url: 'https://checkout.stripe.test/session' });

    const [params, key] = createCheckoutSession.mock.calls[0] as [
      Record<string, unknown>,
      string,
    ];
    expect(params).toMatchObject({
      mode: 'subscription',
      customer: 'cus_existing',
      client_reference_id: WORKSPACE,
      subscription_data: {
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      },
    });
    expect(params.subscription_data).toEqual({
      metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      billing_mode: { type: 'flexible' },
    });
    expect(params).toMatchObject({
      billing_address_collection: 'required',
      tax_id_collection: { enabled: true },
      customer_update: { address: 'auto', name: 'auto' },
      automatic_tax: { enabled: false },
    });
    expect(key).toMatch(new RegExp(`^checkout:${WORKSPACE}:[0-9a-f-]{36}$`));
  });

  it('charges tax automatically once stripe tax is switched on', async () => {
    const { service, createCheckoutSession } = build(
      'cus_existing',
      { subscriptionId: null, subscriptionStatus: null },
      { STRIPE_TAX_ENABLED: true },
    );

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    const [params] = createCheckoutSession.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(params.automatic_tax).toEqual({ enabled: true });
  });

  it('sells through managed payments once it is switched on', async () => {
    const { service, createCheckoutSession } = build(
      'cus_existing',
      { subscriptionId: null, subscriptionStatus: null },
      { STRIPE_MANAGED_PAYMENTS: true },
    );

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    const [params] = createCheckoutSession.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(params.managed_payments).toEqual({ enabled: true });
    expect(params).not.toHaveProperty('automatic_tax');
    expect(params).not.toHaveProperty('tax_id_collection');
    expect(params).not.toHaveProperty('customer_update');
  });

  it('reuses the stored customer rather than creating a second one', async () => {
    const { service, createCustomer } = build('cus_existing');

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    expect(createCustomer).not.toHaveBeenCalled();
  });

  it('asks stripe once whether the stored customer still exists', async () => {
    const { service, customerExists, createCustomer } = build('cus_existing');

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    expect(customerExists).toHaveBeenCalledTimes(1);
    expect(customerExists).toHaveBeenCalledWith('cus_existing');
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it('replaces a stored customer stripe has no record of before it opens checkout', async () => {
    const {
      service,
      createCustomer,
      createCheckoutSession,
      customerExists,
      listCustomerSubscriptions,
      row,
    } = build('cus_from_another_account');
    customerExists.mockResolvedValue(false);

    await service.checkout(
      owner('cus_from_another_account'),
      'price_indie_month',
    );

    expect(createCustomer).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      }),
      `customer:${WORKSPACE}:replaces:cus_from_another_account`,
    );
    expect(row.billingCustomerId).toBe('cus_created');
    expect(listCustomerSubscriptions).toHaveBeenCalledWith('cus_created');
    const [params] = createCheckoutSession.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(params).toMatchObject({ customer: 'cus_created' });
  });

  it('keeps a customer another request stored while it was replacing the stale one', async () => {
    const { service, customerExists, createCheckoutSession, row } =
      build('cus_stale');
    customerExists.mockImplementation(() => {
      row.billingCustomerId = 'cus_claimed_meanwhile';
      return Promise.resolve(false);
    });

    await service.checkout(owner('cus_stale'), 'price_indie_month');

    expect(row.billingCustomerId).toBe('cus_claimed_meanwhile');
    const [params] = createCheckoutSession.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(params).toMatchObject({ customer: 'cus_claimed_meanwhile' });
  });

  it('creates and claims a customer the first time a workspace pays', async () => {
    const { service, createCustomer, createCheckoutSession } = build(null);

    await service.checkout(owner(null), 'price_indie_month');

    expect(createCustomer).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      }),
      `customer:${WORKSPACE}`,
    );
    const [params] = createCheckoutSession.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(params).toMatchObject({ customer: 'cus_created' });
  });

  describe('one open checkout per workspace', () => {
    const HOUR_MS = 3_600_000;

    const openedOnce = async (
      { ui, theme }: { ui: CheckoutUi; theme?: CheckoutTheme } = {
        ui: 'embedded',
        theme: 'light',
      },
      leftMs = HOUR_MS,
      session: object = {},
    ) => {
      const built = build('cus_existing', undefined, {
        STRIPE_PRICE_ULTIMATE_MONTHLY: 'price_ultimate_month',
      });
      await built.service.checkout(
        owner('cus_existing'),
        'price_indie_month',
        ui,
        theme,
      );
      const [params] = built.createCheckoutSession.mock.calls[0] as [
        { metadata?: Record<string, string> },
      ];
      built.retrieveCheckoutSession.mockResolvedValue({
        id: 'cs_new',
        status: 'open',
        url: ui === 'hosted' ? 'https://checkout.stripe.test/session' : null,
        client_secret: ui === 'hosted' ? null : 'cs_new_secret',
        expires_at: Math.floor((Date.now() + leftMs) / 1000),
        metadata: params.metadata,
        ...session,
      });
      built.createCheckoutSession.mockClear();
      return built;
    };

    it.each(['embedded', 'hosted'] as const)(
      'answers the open %s session again for the same choice',
      async (ui) => {
        const built = await openedOnce({ ui, theme: 'light' });

        const answer = await built.service.checkout(
          owner('cus_existing'),
          'price_indie_month',
          ui,
          'light',
        );

        expect(answer).toEqual(
          ui === 'hosted'
            ? { url: 'https://checkout.stripe.test/session' }
            : {
                url: `https://app.example.com/settings${MARKER}`,
                clientSecret: 'cs_new_secret',
              },
        );
        expect(built.expireCheckoutSession).not.toHaveBeenCalled();
        expect(built.createCheckoutSession).not.toHaveBeenCalled();
        expect(built.row).toMatchObject({
          checkoutSessionId: 'cs_new',
          checkoutClaimedAt: null,
          checkoutClaimToken: null,
        });
      },
    );

    it.each([
      ['another plan', 'price_ultimate_month', 'embedded', 'light', {}],
      ['another theme', 'price_indie_month', 'embedded', 'dark', {}],
      ['the hosted page', 'price_indie_month', 'hosted', 'light', {}],
      [
        'a session from before the choice was kept',
        'price_indie_month',
        'embedded',
        'light',
        { metadata: {} },
      ],
    ] as const)(
      'expires the open session and opens another for %s',
      async (_, price, ui, theme, session) => {
        const built = await openedOnce(undefined, undefined, session);

        await built.service.checkout(owner('cus_existing'), price, ui, theme);

        expect(built.expireCheckoutSession).toHaveBeenCalledWith('cs_new');
        expect(built.createCheckoutSession).toHaveBeenCalledTimes(1);
      },
    );

    it('replaces a session that is about to run out', async () => {
      const built = await openedOnce(undefined, HOUR_MS / 4);

      await built.service.checkout(
        owner('cus_existing'),
        'price_indie_month',
        'embedded',
        'light',
      );

      expect(built.expireCheckoutSession).toHaveBeenCalledWith('cs_new');
      expect(built.createCheckoutSession).toHaveBeenCalledTimes(1);
    });

    it('refuses a shared session whose lease was taken over and never expires it', async () => {
      const built = await openedOnce();
      const open: unknown = await built.retrieveCheckoutSession();
      built.retrieveCheckoutSession.mockImplementation(() => {
        built.row.checkoutClaimToken = 'another-attempt';
        return Promise.resolve(open);
      });

      await expect(
        built.service.checkout(
          owner('cus_existing'),
          'price_indie_month',
          'embedded',
          'light',
        ),
      ).rejects.toBeInstanceOf(BillingConflictError);

      expect(built.expireCheckoutSession).not.toHaveBeenCalled();
      expect(built.row.checkoutClaimToken).toBe('another-attempt');
    });

    it('gives each attempt its own idempotency key so the url is never a dead one', async () => {
      const { service, createCheckoutSession } = build('cus_existing');

      await service.checkout(owner('cus_existing'), 'price_indie_month');
      await service.checkout(owner('cus_existing'), 'price_indie_month');

      const keys = (
        createCheckoutSession.mock.calls as Array<[unknown, string]>
      ).map(([, key]) => key);
      expect(new Set(keys).size).toBe(2);
    });

    it('forgets a session Stripe no longer knows and opens a new one', async () => {
      const { service, retrieveCheckoutSession, createCheckoutSession, row } =
        build('cus_existing');
      row.checkoutSessionId = 'cs_from_another_account';
      retrieveCheckoutSession.mockRejectedValue(
        Object.assign(new Error('No such checkout.session'), {
          code: 'resource_missing',
        }),
      );

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).resolves.toEqual({ url: 'https://checkout.stripe.test/session' });
      expect(createCheckoutSession).toHaveBeenCalledTimes(1);
      expect(row.checkoutSessionId).toBe('cs_new');
    });

    it('keeps the stored session when Stripe is only unreachable', async () => {
      const { service, retrieveCheckoutSession, createCheckoutSession, row } =
        build('cus_existing');
      row.checkoutSessionId = 'cs_paused';
      retrieveCheckoutSession.mockRejectedValue(
        Object.assign(new Error('Request timed out'), {
          type: 'StripeConnectionError',
        }),
      );

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toThrow('Request timed out');
      expect(createCheckoutSession).not.toHaveBeenCalled();
      expect(row.checkoutSessionId).toBe('cs_paused');
    });

    it('keeps the stored session when Stripe rate limits the retrieval', async () => {
      const { service, retrieveCheckoutSession, createCheckoutSession, row } =
        build('cus_existing');
      row.checkoutSessionId = 'cs_paused';
      retrieveCheckoutSession.mockRejectedValue(
        Object.assign(new Error('Too many requests'), {
          type: 'StripeRateLimitError',
          statusCode: 429,
        }),
      );

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toThrow('Too many requests');
      expect(createCheckoutSession).not.toHaveBeenCalled();
      expect(row.checkoutSessionId).toBe('cs_paused');
    });

    it('forgets a session Stripe answers 404 for', async () => {
      const { service, retrieveCheckoutSession, createCheckoutSession, row } =
        build('cus_existing');
      row.checkoutSessionId = 'cs_from_another_account';
      retrieveCheckoutSession.mockRejectedValue(
        Object.assign(new Error('Not found'), { statusCode: 404 }),
      );

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).resolves.toEqual({ url: 'https://checkout.stripe.test/session' });
      expect(createCheckoutSession).toHaveBeenCalledTimes(1);
      expect(row.checkoutSessionId).toBe('cs_new');
    });

    it('leaves a session Stripe already completed alone', async () => {
      const { service, retrieveCheckoutSession, expireCheckoutSession } =
        build('cus_existing');
      retrieveCheckoutSession.mockResolvedValue({
        id: 'cs_new',
        status: 'complete',
      });

      await service.checkout(owner('cus_existing'), 'price_indie_month');
      await service.checkout(owner('cus_existing'), 'price_indie_month');

      expect(expireCheckoutSession).not.toHaveBeenCalled();
    });

    it('opens no second session when the earlier one was paid meanwhile', async () => {
      const {
        service,
        retrieveCheckoutSession,
        listCustomerSubscriptions,
        createCheckoutSession,
        row,
      } = build('cus_existing');
      row.checkoutSessionId = 'cs_paid';
      retrieveCheckoutSession.mockImplementation(() => {
        listCustomerSubscriptions.mockResolvedValue([
          {
            id: 'sub_1',
            status: 'active',
            metadata: { [WORKSPACE_METADATA_KEY]: 'ws_1' },
          },
        ]);
        return Promise.resolve({ id: 'cs_paid', status: 'complete' });
      });

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toBeInstanceOf(BillingConflictError);

      expect(createCheckoutSession).not.toHaveBeenCalled();
      expect(row.checkoutClaimToken).toBeNull();
    });

    it('refuses to record a session once its lease has been taken over', async () => {
      const { service, createCheckoutSession, expireCheckoutSession, row } =
        build('cus_existing');
      createCheckoutSession.mockImplementation(() => {
        row.checkoutClaimedAt = new Date();
        row.checkoutClaimToken = 'newer-attempt';
        return Promise.resolve({
          id: 'cs_stale_owner',
          url: 'https://checkout.stripe.test/stale',
        });
      });

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toBeInstanceOf(BillingConflictError);
      expect(row.checkoutSessionId).toBeNull();
      expect(row.checkoutClaimToken).toBe('newer-attempt');
      expect(expireCheckoutSession).toHaveBeenCalledWith('cs_stale_owner');
    });

    it('leaves a newer lease alone when an older attempt fails', async () => {
      const { service, createCheckoutSession, row } = build('cus_existing');
      createCheckoutSession.mockImplementation(() => {
        row.checkoutClaimedAt = new Date();
        row.checkoutClaimToken = 'newer-attempt';
        return Promise.reject(new Error('Stripe is down'));
      });

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toThrow('Stripe is down');
      expect(row.checkoutClaimToken).toBe('newer-attempt');
      expect(row.checkoutClaimedAt).not.toBeNull();
    });

    it('hands the lease to the next caller once the holder goes stale', async () => {
      const { service, createCheckoutSession, row } = build('cus_existing');
      row.checkoutClaimedAt = new Date(Date.now() - 10 * 60_000);
      row.checkoutClaimToken = 'abandoned-attempt';

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).resolves.toEqual({ url: 'https://checkout.stripe.test/session' });
      expect(createCheckoutSession).toHaveBeenCalledTimes(1);
      expect(row.checkoutClaimToken).toBeNull();
      expect(row.checkoutSessionId).toBe('cs_new');
    });

    it('clears the lease it owns when the attempt succeeds', async () => {
      const { service, row } = build('cus_existing');

      await service.checkout(owner('cus_existing'), 'price_indie_month');

      expect(row.checkoutClaimedAt).toBeNull();
      expect(row.checkoutClaimToken).toBeNull();
    });

    it('refuses a second checkout while the first is still being opened', async () => {
      const { service, createCheckoutSession } = build('cus_existing');
      let release = () => {};
      createCheckoutSession.mockReturnValue(
        new Promise((resolve) => {
          release = () =>
            resolve({
              id: 'cs_new',
              url: 'https://checkout.stripe.test/session',
            });
        }),
      );

      const first = service.checkout(
        owner('cus_existing'),
        'price_indie_month',
      );
      const second = service.checkout(
        owner('cus_existing'),
        'price_indie_month',
      );

      await expect(second).rejects.toBeInstanceOf(BillingConflictError);
      release();
      await expect(first).resolves.toEqual({
        url: 'https://checkout.stripe.test/session',
      });
      expect(createCheckoutSession).toHaveBeenCalledTimes(1);
    });

    it('releases the claim when Stripe refuses, so the customer can retry', async () => {
      const { service, createCheckoutSession, row } = build('cus_existing');
      createCheckoutSession.mockRejectedValueOnce(new Error('stripe is down'));

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toThrow('stripe is down');
      expect(row.checkoutClaimedAt).toBeNull();

      createCheckoutSession.mockResolvedValue({
        id: 'cs_new',
        url: 'https://checkout.stripe.test/session',
      });
      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).resolves.toEqual({ url: 'https://checkout.stripe.test/session' });
    });
  });

  describe('a subscription Stripe holds but no webhook recorded', () => {
    const liveSubscription = (status: string) => ({ id: 'sub_live', status });

    it.each(['active', 'trialing', 'past_due', 'unpaid', 'paused'])(
      'refuses a checkout while Stripe reports a %s subscription',
      async (status) => {
        const { service, listCustomerSubscriptions, createCheckoutSession } =
          build('cus_existing');
        listCustomerSubscriptions.mockResolvedValue([liveSubscription(status)]);

        await expect(
          service.checkout(owner('cus_existing'), 'price_indie_month'),
        ).rejects.toBeInstanceOf(BillingConflictError);
        expect(createCheckoutSession).not.toHaveBeenCalled();
      },
    );

    it('holds a checkout when stripe holds an incomplete subscription no webhook recorded', async () => {
      const { service, listCustomerSubscriptions, createCheckoutSession } =
        build('cus_existing');
      listCustomerSubscriptions.mockResolvedValue([
        {
          ...liveSubscription('incomplete'),
          metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
        },
      ]);

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toMatchObject({
        detail: { reason: 'checkout_in_flight', recovery: 'retry' },
        message: PAYMENT_PENDING,
      });
      expect(createCheckoutSession).not.toHaveBeenCalled();
    });

    it.each(['canceled', 'incomplete_expired'])(
      'lets the customer buy again after a %s subscription',
      async (status) => {
        const { service, listCustomerSubscriptions, createCheckoutSession } =
          build('cus_existing');
        listCustomerSubscriptions.mockResolvedValue([liveSubscription(status)]);

        await service.checkout(owner('cus_existing'), 'price_indie_month');

        expect(createCheckoutSession).toHaveBeenCalledTimes(1);
      },
    );

    it('names the subscription that pays when the customer holds more than one', async () => {
      const { service, listCustomerSubscriptions } = build('cus_existing');
      listCustomerSubscriptions.mockResolvedValue([
        liveSubscription('paused'),
        liveSubscription('active'),
      ]);

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toThrow(/change the plan or cancel it/i);
    });

    it('records what Stripe holds before it refuses the checkout', async () => {
      const { service, listCustomerSubscriptions, reconcileOne } =
        build('cus_existing');
      listCustomerSubscriptions.mockResolvedValue([liveSubscription('active')]);

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toBeInstanceOf(BillingConflictError);
      expect(reconcileOne).toHaveBeenCalledWith(WORKSPACE);
    });

    it('still refuses the checkout when reconciliation cannot reach Stripe', async () => {
      const { service, listCustomerSubscriptions, reconcileOne } =
        build('cus_existing');
      listCustomerSubscriptions.mockResolvedValue([liveSubscription('active')]);
      reconcileOne.mockRejectedValue(new Error('stripe is down'));

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toBeInstanceOf(BillingConflictError);
    });

    it('leaves the workspace alone when Stripe holds nothing', async () => {
      const { service, reconcileOne } = build('cus_existing');

      await service.checkout(owner('cus_existing'), 'price_indie_month');

      expect(reconcileOne).not.toHaveBeenCalled();
    });

    it('refuses rather than billing a customer twice for a subscription another workspace claims', async () => {
      const {
        service,
        listCustomerSubscriptions,
        createCheckoutSession,
        reconcileOne,
      } = build('cus_existing');
      listCustomerSubscriptions.mockResolvedValue([
        {
          ...liveSubscription('active'),
          metadata: { [WORKSPACE_METADATA_KEY]: 'ws_someone_else' },
        },
      ]);

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toBeInstanceOf(BillingConflictError);
      expect(createCheckoutSession).not.toHaveBeenCalled();
      expect(reconcileOne).not.toHaveBeenCalled();
    });

    it('prefers the subscription this workspace is named on', async () => {
      const { service, listCustomerSubscriptions } = build('cus_existing');
      listCustomerSubscriptions.mockResolvedValue([
        {
          ...liveSubscription('active'),
          id: 'sub_theirs',
          metadata: { [WORKSPACE_METADATA_KEY]: 'ws_someone_else' },
        },
        {
          ...liveSubscription('paused'),
          id: 'sub_ours',
          metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
        },
      ]);

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toThrow(/add a payment method/i);
    });

    it('asks about the customer it is about to charge', async () => {
      const { service, listCustomerSubscriptions } = build('cus_existing');

      await service.checkout(owner('cus_existing'), 'price_indie_month');

      expect(listCustomerSubscriptions).toHaveBeenCalledWith('cus_existing');
    });
  });

  it('marks the checkout return so the workspace reconciles when it lands', async () => {
    const { service, createCheckoutSession } = build('cus_existing');

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    const [params] = createCheckoutSession.mock.calls[0] as [
      { success_url: string },
    ];
    expect(params.success_url).toBe(
      'https://app.example.com/settings?checkout=complete&session_id={CHECKOUT_SESSION_ID}',
    );
  });

  it('keeps the checkout marker on a configured return url', async () => {
    const { service, createCheckoutSession } = build(
      'cus_existing',
      { subscriptionId: null, subscriptionStatus: null },
      { STRIPE_PORTAL_RETURN_URL: 'https://app.example.com/account?tab=plan' },
    );

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    const [params] = createCheckoutSession.mock.calls[0] as [
      { success_url: string },
    ];
    expect(params.success_url).toBe(
      'https://app.example.com/account?tab=plan&checkout=complete&session_id={CHECKOUT_SESSION_ID}',
    );
  });

  it('keeps the session placeholder in the query of a return url with a fragment', async () => {
    const { service, createCheckoutSession } = build(
      'cus_existing',
      { subscriptionId: null, subscriptionStatus: null },
      {
        STRIPE_PORTAL_RETURN_URL:
          'https://app.example.com/account?tab=plan#billing',
      },
    );

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    const [params] = createCheckoutSession.mock.calls[0] as [
      { success_url: string },
    ];
    expect(params.success_url).toBe(
      'https://app.example.com/account?tab=plan&checkout=complete&session_id={CHECKOUT_SESSION_ID}#billing',
    );
  });

  it('returns the customer to the portal rather than the paywall', async () => {
    const { service, createPortalSession } = build('cus_existing');

    await expect(service.portal(owner('cus_existing'))).resolves.toBe(
      'https://portal.stripe.test/session',
    );
    const [params] = createPortalSession.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(params).toMatchObject({
      customer: 'cus_existing',
      return_url: 'https://app.example.com/settings?checkout=portal',
    });
  });

  it('keeps the query and the fragment of a configured return when it marks the way back from the portal', async () => {
    const { service, createPortalSession } = build('cus_existing', undefined, {
      STRIPE_PORTAL_RETURN_URL:
        'https://app.example.com/account?tab=plan#billing',
    });

    await service.portal(owner('cus_existing'));

    const [params] = createPortalSession.mock.calls[0] as [
      { return_url: string },
    ];
    expect(params.return_url).toBe(
      'https://app.example.com/account?tab=plan&checkout=portal#billing',
    );
  });

  it('refuses the portal when stripe no longer knows the stored customer', async () => {
    const { service, customerExists, createCustomer, createPortalSession } =
      build('cus_deleted');
    customerExists.mockResolvedValue(false);

    await expect(service.portal(owner('cus_deleted'))).rejects.toThrow(
      new ConflictException(NO_BILLING_ACCOUNT),
    );
    expect(createCustomer).not.toHaveBeenCalled();
    expect(createPortalSession).not.toHaveBeenCalled();
  });

  it('refuses the portal for a workspace with no customer without asking stripe', async () => {
    const { service, customerExists, createCustomer, createPortalSession } =
      build(null);

    await expect(service.portal(owner(null))).rejects.toThrow(
      new ConflictException(NO_BILLING_ACCOUNT),
    );
    expect(customerExists).not.toHaveBeenCalled();
    expect(createCustomer).not.toHaveBeenCalled();
    expect(createPortalSession).not.toHaveBeenCalled();
  });

  it('sells at full price without an offer', async () => {
    const { service, createCheckoutSession } = build('cus_existing');

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    const [params] = createCheckoutSession.mock.calls[0] as [
      {
        subscription_data?: Record<string, unknown>;
        success_url: string;
      },
    ];
    expect(params.subscription_data).not.toHaveProperty('trial_period_days');
    expect(params.subscription_data).not.toHaveProperty('trial_end');
    expect(params.subscription_data).not.toHaveProperty('trial_settings');
    expect(params).not.toHaveProperty('payment_method_collection');
    expect(params.success_url).toBe(
      'https://app.example.com/settings?checkout=complete&session_id={CHECKOUT_SESSION_ID}',
    );
  });

  it('opens a trial checkout for an offered workspace', async () => {
    const { service, createCheckoutSession } = build(
      'cus_existing',
      { subscriptionId: null, subscriptionStatus: null },
      { STRIPE_PORTAL_RETURN_URL: 'https://app.example.com/account' },
      { days: 7 },
    );

    await service.checkout(owner('cus_existing'), 'price_indie_month');

    const [params] = createCheckoutSession.mock.calls[0] as [
      {
        subscription_data: Record<string, unknown>;
        payment_method_collection: string;
        success_url: string;
      },
    ];
    expect(params.subscription_data).toMatchObject({ trial_period_days: 7 });
    expect(params.payment_method_collection).toBe('always');
    expect(params.success_url).toBe(
      'https://app.example.com/?checkout=complete&session_id={CHECKOUT_SESSION_ID}',
    );
  });

  it('brands the session for the theme the page asked for', async () => {
    const { service, createCheckoutSession } = build('cus_existing');

    await service.checkout(
      owner('cus_existing'),
      'price_indie_month',
      'embedded',
      'dark',
    );

    const [params] = createCheckoutSession.mock.calls[0] as unknown as [
      { branding_settings: unknown; locale: string },
    ];
    expect(params.branding_settings).toEqual(brandingFor('dark'));
    expect(params.locale).toBe('en');
  });

  it.each(['active', 'trialing', 'past_due', 'unpaid', 'paused'])(
    'refuses a second checkout while a %s subscription is on the workspace',
    async (subscriptionStatus) => {
      const { service, createCheckoutSession } = build('cus_existing', {
        subscriptionId: 'sub_existing',
        subscriptionStatus,
      });

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toBeInstanceOf(BillingConflictError);
      expect(createCheckoutSession).not.toHaveBeenCalled();
    },
  );

  it.each(['unpaid', 'paused'])(
    'names the payment method a %s subscription is missing',
    async (subscriptionStatus) => {
      const { service } = build('cus_existing', {
        subscriptionId: 'sub_existing',
        subscriptionStatus,
      });

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).rejects.toThrow(/add a payment method/i);
    },
  );

  it('sends a trial whose first charge was declined to the portal for a new card', async () => {
    const { service, createCheckoutSession } = build('cus_existing', {
      subscriptionId: 'sub_existing',
      subscriptionStatus: 'past_due',
      firstPaidAt: null,
    });

    const refusal = await service
      .checkout(owner('cus_existing'), 'price_indie_month')
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(BillingConflictError);
    expect((refusal as BillingConflictError).message).toBe(
      SUBSCRIPTION_NEEDS_ATTENTION,
    );
    expect((refusal as BillingConflictError).detail).toEqual({
      reason: 'subscription_exists',
      recovery: 'portal',
    });
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it('sends a workspace that already pays to the portal to change plan', async () => {
    const { service } = build('cus_existing', {
      subscriptionId: 'sub_existing',
      subscriptionStatus: 'active',
    });

    await expect(
      service.checkout(owner('cus_existing'), 'price_indie_month'),
    ).rejects.toThrow(/change the plan or cancel it/i);
  });

  it('refuses a second checkout when the stored subscription has no status yet', async () => {
    const { service, createCheckoutSession } = build('cus_existing', {
      subscriptionId: 'sub_existing',
      subscriptionStatus: null,
    });

    await expect(
      service.checkout(owner('cus_existing'), 'price_indie_month'),
    ).rejects.toThrow(/change the plan or cancel it/i);
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it('holds a checkout while the last payment is still confirming', async () => {
    const { service, createCheckoutSession } = build('cus_existing', {
      subscriptionId: 'sub_pending',
      subscriptionStatus: 'incomplete',
    });

    await expect(
      service.checkout(owner('cus_existing'), 'price_indie_month'),
    ).rejects.toMatchObject({
      detail: { reason: 'checkout_in_flight', recovery: 'retry' },
      message: PAYMENT_PENDING,
    });
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it.each(['canceled', 'incomplete_expired'])(
    'lets a workspace buy again after a %s subscription',
    async (subscriptionStatus) => {
      const { service, createCheckoutSession } = build('cus_existing', {
        subscriptionId: 'sub_dead',
        subscriptionStatus,
      });

      await expect(
        service.checkout(owner('cus_existing'), 'price_indie_month'),
      ).resolves.toEqual({ url: 'https://checkout.stripe.test/session' });
      expect(createCheckoutSession).toHaveBeenCalled();
    },
  );

  it('still opens the portal for a subscribed workspace', async () => {
    const { service, createPortalSession } = build('cus_existing', {
      subscriptionId: 'sub_existing',
      subscriptionStatus: 'active',
    });

    await expect(service.portal(owner('cus_existing'))).resolves.toBe(
      'https://portal.stripe.test/session',
    );
    expect(createPortalSession).toHaveBeenCalled();
  });

  it.each([
    ['the secret key', 'STRIPE_SECRET_KEY'],
    ['the webhook secret', 'STRIPE_WEBHOOK_SECRET'],
    ['a public web url', 'WEB_PUBLIC_URL'],
    ['a price catalog', 'STRIPE_PRICE_INDIE_MONTHLY'],
  ])('closes checkout and refuses to sell without %s', async (_, key) => {
    const noSubscription = {
      subscriptionId: null,
      subscriptionStatus: null,
    };
    const { service, createCheckoutSession } = build(
      'cus_existing',
      noSubscription,
      { [key]: undefined },
    );

    expect((await service.catalog()).enabled).toBe(false);
    await expect(
      service.checkout(owner('cus_existing'), 'price_indie_month'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it('advertises only the prices it can actually sell', async () => {
    const { service } = build(null);

    await expect(service.catalog()).resolves.toEqual({
      enabled: true,
      prices: [
        {
          plan: 'indie',
          interval: 'month',
          priceId: 'price_indie_month',
          amountUsd: 10,
        },
      ],
      managedPayments: false,
    });
  });

  it('tells the paywall when stripe sells the plan as merchant of record', async () => {
    const { service } = build(
      null,
      { subscriptionId: null, subscriptionStatus: null },
      { STRIPE_MANAGED_PAYMENTS: true },
    );

    await expect(service.catalog()).resolves.toMatchObject({
      managedPayments: true,
    });
  });

  describe('the embedded wall', () => {
    it('carries the publishable key only when both keys are set', async () => {
      const keyed = build(
        null,
        { subscriptionId: null, subscriptionStatus: null },
        { STRIPE_PUBLISHABLE_KEY: 'pk_test_wall' },
      );
      const keyless = build(
        null,
        { subscriptionId: null, subscriptionStatus: null },
        {
          STRIPE_PUBLISHABLE_KEY: 'pk_test_wall',
          STRIPE_SECRET_KEY: undefined,
        },
      );

      await expect(keyed.service.catalog()).resolves.toMatchObject({
        publishableKey: 'pk_test_wall',
      });
      await expect(build(null).service.catalog()).resolves.not.toHaveProperty(
        'publishableKey',
      );
      await expect(keyless.service.catalog()).resolves.not.toHaveProperty(
        'publishableKey',
      );
    });

    it('answers the return url and the client secret of an embedded trial session', async () => {
      const { service, createCheckoutSession } = build(
        'cus_existing',
        { subscriptionId: null, subscriptionStatus: null },
        {},
        { days: 7 },
      );

      await expect(
        service.checkout(
          owner('cus_existing'),
          'price_indie_month',
          'embedded',
        ),
      ).resolves.toEqual({
        url: `https://app.example.com/${MARKER}`,
        clientSecret: 'cs_new_secret',
      });
      const [params] = createCheckoutSession.mock.calls[0] as [
        Record<string, unknown>,
      ];
      expect(params).toMatchObject({
        ui_mode: 'embedded_page',
        return_url: `https://app.example.com/${MARKER}`,
      });
      expect(params).not.toHaveProperty('success_url');
      expect(params).not.toHaveProperty('cancel_url');
    });

    it('returns an embedded purchase to the settings return url', async () => {
      const { service } = build('cus_existing');

      await expect(
        service.checkout(
          owner('cus_existing'),
          'price_indie_month',
          'embedded',
        ),
      ).resolves.toMatchObject({
        url: `https://app.example.com/settings${MARKER}`,
      });
    });

    it.each([undefined, 'hosted' as const])(
      'keeps the hosted session for ui %s',
      async (ui) => {
        const { service } = build('cus_existing');

        await expect(
          service.checkout(owner('cus_existing'), 'price_indie_month', ui),
        ).resolves.toEqual({ url: 'https://checkout.stripe.test/session' });
      },
    );

    it('refuses an embedded session stripe answered without a client secret', async () => {
      const { service, createCheckoutSession } = build('cus_existing');
      createCheckoutSession.mockResolvedValueOnce({
        id: 'cs_new',
        url: null,
        client_secret: null,
      } as never);

      await expect(
        service.checkout(
          owner('cus_existing'),
          'price_indie_month',
          'embedded',
        ),
      ).rejects.toThrow(
        'Stripe returned an embedded checkout session with no client secret',
      );
    });
  });
});
