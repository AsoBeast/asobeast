import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Workspace } from '@prisma/client';
import type { Queue } from 'bullmq';
import type Stripe from 'stripe';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { LAST_BILLING_RECONCILE_KEY } from '../jobs/jobs.types';
import { PrismaService } from '../prisma/prisma.service';
import { BillingReconciler } from './billing-reconciler.service';
import { PriceCatalog } from './price-catalog';
import type { FirstPayment } from './first-payment';
import { ScheduledPlans } from './scheduled-plan';
import type { UnpaidRecovery } from './unpaid-recovery';
import type { TrialStarts } from './trial-starts';
import { StripeService } from './stripe.service';
import { WORKSPACE_METADATA_KEY } from './workspace-link';

const PERIOD_END = 1_800_000_000;
const EXPIRES_AT = new Date(PERIOD_END * 1000);

const PRICE_IDS: Record<string, string> = {
  STRIPE_PRICE_INDIE_MONTHLY: 'price_indie_month',
  STRIPE_PRICE_ULTIMATE_MONTHLY: 'price_ultimate_month',
};

const config = {
  get: (key: string) => PRICE_IDS[key],
} as unknown as ConfigService<Env, true>;

const workspaceOf = (over: Partial<Workspace> = {}): Workspace =>
  ({
    id: 'ws_1',
    plan: 'indie',
    planExpiresAt: EXPIRES_AT,
    billingCustomerId: 'cus_1',
    subscriptionId: 'sub_1',
    subscriptionStatus: 'active',
    cancelAtPeriodEnd: false,
    pendingPlan: null,
    downgradeWarnedAt: null,
    ...over,
  }) as Workspace;

type RefusalBranch = {
  trialRefusedSubscriptionId: string | null | { not: string };
};

const refusalMatches = (workspace: Workspace, branch: RefusalBranch) => {
  const expected = branch.trialRefusedSubscriptionId;
  return expected === null || typeof expected === 'string'
    ? workspace.trialRefusedSubscriptionId === expected
    : workspace.trialRefusedSubscriptionId !== expected.not;
};

const stripeErrorOf = (over: {
  type?: string;
  code?: string;
  statusCode?: number;
}): Error => Object.assign(new Error('stripe rejected the call'), over);

const subscriptionOf = (over: Record<string, unknown> = {}) =>
  ({
    id: 'sub_1',
    status: 'active',
    cancel_at_period_end: false,
    customer: 'cus_1',
    metadata: {},
    items: {
      data: [
        { current_period_end: PERIOD_END, price: { id: 'price_indie_month' } },
      ],
    },
    ...over,
  }) as unknown as Stripe.Subscription;

describe('BillingReconciler', () => {
  const build = (over: {
    workspaces?: Workspace[];
    subscription?: Stripe.Subscription;
    schedule?: Stripe.SubscriptionSchedule | Error;
    retrieveFails?: Error;
    listFails?: Error;
    customerSubscriptions?: Stripe.Subscription[];
    remote?: Stripe.Subscription[];
    enabled?: boolean;
    session?: Partial<Stripe.Checkout.Session> | Error;
    prices?: PriceCatalog;
    neverPaid?: boolean;
  }) => {
    const rows = over.workspaces ?? [];
    const update = jest.fn(
      (args: {
        where: Partial<Workspace> & { OR?: RefusalBranch[] };
        data: Partial<Workspace>;
      }) => {
        const row = rows.find((workspace) =>
          Object.entries(args.where).every(([key, value]) =>
            key === 'OR'
              ? (value as RefusalBranch[]).some((branch) =>
                  refusalMatches(workspace, branch),
                )
              : workspace[key as keyof Workspace] === value,
          ),
        );
        if (row) Object.assign(row, args.data);
        return Promise.resolve({ count: row ? 1 : 0 });
      },
    );
    const listCustomerSubscriptions = jest.fn(() =>
      over.listFails
        ? Promise.reject(over.listFails)
        : Promise.resolve(over.customerSubscriptions ?? []),
    );
    const findMany = jest.fn(() =>
      Promise.resolve(rows.map((row) => ({ ...row }))),
    );
    const redisSet = jest.fn(() => Promise.resolve('OK'));
    const settle = jest.fn().mockResolvedValue({ outcome: 'skipped' });
    const record = jest
      .fn()
      .mockResolvedValue(over.neverPaid ? null : new Date('2026-09-01'));
    const retrieveSubscription = jest.fn(() =>
      over.retrieveFails
        ? Promise.reject(over.retrieveFails)
        : Promise.resolve(over.subscription ?? subscriptionOf()),
    );
    const retrieveCheckoutSession = jest.fn(() =>
      over.session instanceof Error
        ? Promise.reject(over.session)
        : Promise.resolve(over.session),
    );
    const findUnique = jest.fn(() =>
      Promise.resolve(rows[0] ? { ...rows[0] } : null),
    );
    const prisma = {
      workspace: {
        findMany,
        findUnique,
        update,
        updateMany: update,
      },
    } as unknown as PrismaService;

    const retrieveSchedule = jest.fn(() =>
      over.schedule instanceof Error
        ? Promise.reject(over.schedule)
        : Promise.resolve(over.schedule),
    );
    const stripe = {
      enabled: over.enabled ?? true,
      retrieveSubscription,
      retrieveSchedule,
      retrieveCheckoutSession,
      listCustomerSubscriptions,
      listActiveSubscriptions: () => over.remote ?? [],
    } as unknown as StripeService;
    const prices =
      over.prices ??
      new PriceCatalog(config, { enabled: false } as StripeService);

    const reconciler = new BillingReconciler(
      stripe,
      prices,
      prisma,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: <T>(
          _justification: string,
          work: () => Promise<T>,
        ) => work(),
      } as unknown as CrossTenantAccess,
      {
        getBackend: () => ({ client: Promise.resolve({ set: redisSet }) }),
      } as unknown as Queue,
      { settle } as unknown as TrialStarts,
      { record } as unknown as FirstPayment,
      {
        settled: (held: Stripe.Subscription) => Promise.resolve(held),
      } as unknown as UnpaidRecovery,
      new ScheduledPlans(stripe, prices),
    );

    return {
      settle,
      record,
      reconciler,
      redisSet,
      update,
      listCustomerSubscriptions,
      retrieveSubscription,
      findMany,
      findUnique,
      rows,
    };
  };

  it('does nothing while Stripe is not configured', async () => {
    const { reconciler, update } = build({ enabled: false });

    await expect(reconciler.reconcile()).resolves.toEqual({
      checked: 0,
      corrected: 0,
      orphanSubscriptions: [],
      unreconciled: [],
    });
    expect(update).not.toHaveBeenCalled();
  });

  describe('a reconcile on demand while Stripe is not configured', () => {
    const claimed = () =>
      workspaceOf({
        plan: 'indie',
        subscriptionId: null,
        subscriptionStatus: null,
        billingCustomerId: null,
      });

    it('keeps a plan it cannot check against Stripe', async () => {
      const { reconciler, update, rows } = build({
        enabled: false,
        workspaces: [claimed()],
      });

      await expect(reconciler.reconcileOne('ws_1')).resolves.toEqual({
        checked: 1,
        corrected: 0,
        orphanSubscriptions: [],
        unreconciled: [],
      });
      expect(update).not.toHaveBeenCalled();
      expect(rows[0]?.plan).toBe('indie');
    });

    it('answers the same for a checkout return instead of blaming Stripe', async () => {
      const { reconciler, update } = build({
        enabled: false,
        workspaces: [claimed()],
        session: new ServiceUnavailableException('Billing is not configured'),
      });

      await expect(
        reconciler.reconcileOne('ws_1', 'cs_test_returned'),
      ).resolves.toEqual({
        checked: 1,
        corrected: 0,
        orphanSubscriptions: [],
        unreconciled: [],
      });
      expect(update).not.toHaveBeenCalled();
    });
  });

  it('leaves a workspace that already agrees with Stripe alone', async () => {
    const { reconciler, update } = build({ workspaces: [workspaceOf()] });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      checked: 1,
      corrected: 0,
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('settles the trial claims even when the workspace already agrees', async () => {
    const { reconciler, settle, update } = build({
      workspaces: [workspaceOf()],
    });

    await reconciler.reconcile();

    expect(update).not.toHaveBeenCalled();
    expect(settle).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ws_1' }),
      expect.objectContaining({ id: 'sub_1' }),
    );
  });

  it('settles the trial claims after it corrected the state', async () => {
    const { reconciler, settle, update } = build({
      workspaces: [workspaceOf({ plan: 'ultimate' })],
    });

    await reconciler.reconcile();

    expect(update.mock.invocationCallOrder[0]).toBeLessThan(
      settle.mock.invocationCallOrder[0],
    );
  });

  describe('a trial a lost claim refused', () => {
    it('counts as a correction and is not projected again', async () => {
      const { reconciler, settle, update } = build({
        workspaces: [workspaceOf()],
      });
      settle.mockResolvedValue({ outcome: 'refused' });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 1,
      });
      expect(update).not.toHaveBeenCalled();
    });

    it('is never brought back once it was refused', async () => {
      const { reconciler, settle, update, record, retrieveSubscription } =
        build({
          workspaces: [
            workspaceOf({
              plan: 'free',
              subscriptionId: null,
              subscriptionStatus: null,
              trialRefusedSubscriptionId: 'sub_1',
            }),
          ],
          subscription: subscriptionOf({ status: 'canceled' }),
          session: { client_reference_id: 'ws_1', subscription: 'sub_1' },
        });

      await expect(
        reconciler.reconcileOne('ws_1', 'cs_1'),
      ).resolves.toMatchObject({ corrected: 0 });
      expect(retrieveSubscription).toHaveBeenCalledWith('sub_1');
      expect(update).not.toHaveBeenCalled();
      expect(settle).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
    });

    it('writes no projection over a refusal that landed meanwhile', async () => {
      const { reconciler, record, rows } = build({
        workspaces: [workspaceOf()],
        subscription: subscriptionOf({ status: 'trialing' }),
      });
      record.mockImplementation(() => {
        Object.assign(rows[0], {
          plan: 'free',
          subscriptionId: null,
          subscriptionStatus: null,
          trialRefusedSubscriptionId: 'sub_1',
        });
        return Promise.resolve(null);
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({
        plan: 'free',
        subscriptionId: null,
        trialRefusedSubscriptionId: 'sub_1',
      });
    });

    it('still projects another subscription of a refused workspace', async () => {
      const { reconciler, rows } = build({
        workspaces: [
          workspaceOf({
            plan: 'free',
            subscriptionStatus: 'canceled',
            trialRefusedSubscriptionId: 'sub_refused',
          }),
        ],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({ plan: 'indie' });
    });
  });

  it('records the first payment before it corrects the plan', async () => {
    const { reconciler, record, update } = build({
      workspaces: [workspaceOf({ plan: 'free' })],
    });

    await reconciler.reconcile();

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ws_1' }),
      expect.objectContaining({ id: 'sub_1' }),
    );
    expect(record.mock.invocationCallOrder[0]).toBeLessThan(
      update.mock.invocationCallOrder[0],
    );
  });

  it('drops a past_due subscription that never paid to free', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf({ subscriptionStatus: 'past_due' })],
      subscription: subscriptionOf({ status: 'past_due' }),
      neverPaid: true,
    });

    await reconciler.reconcile();

    const [args] = update.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(args.data).toMatchObject({
      plan: 'free',
      subscriptionStatus: 'past_due',
    });
  });

  it('clears the decline when it finds the charge went through', async () => {
    const { reconciler, update } = build({
      workspaces: [
        workspaceOf({
          plan: 'free',
          subscriptionStatus: 'past_due',
          dunningNotifiedAt: new Date('2026-09-01'),
          declineReminderDay: 3,
        }),
      ],
    });

    await reconciler.reconcile();

    expect(update.mock.calls[0][0].data).toMatchObject({
      subscriptionStatus: 'active',
      dunningNotifiedAt: null,
      declineReminderDay: null,
    });
  });

  it('keeps the decline while the charge is still owed', async () => {
    const { reconciler, update } = build({
      neverPaid: true,
      subscription: subscriptionOf({ status: 'unpaid' }),
      workspaces: [
        workspaceOf({
          plan: 'free',
          subscriptionStatus: 'past_due',
          dunningNotifiedAt: new Date('2026-09-01'),
          declineReminderDay: 3,
        }),
      ],
    });

    await reconciler.reconcile();

    const { data } = update.mock.calls[0][0];
    expect(data.subscriptionStatus).toBe('unpaid');
    expect(data).not.toHaveProperty('dunningNotifiedAt');
    expect(data).not.toHaveProperty('declineReminderDay');
  });

  it('settles nothing when stripe holds no subscription', async () => {
    const { reconciler, settle } = build({
      workspaces: [workspaceOf({ subscriptionId: null, plan: 'free' })],
    });

    await reconciler.reconcile();

    expect(settle).not.toHaveBeenCalled();
  });

  it('treats Stripe as authoritative when the local state drifted', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf({ plan: 'ultimate' })],
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 1,
    });
    const [args] = update.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(args.data).toMatchObject({
      plan: 'indie',
      subscriptionStatus: 'active',
      planExpiresAt: EXPIRES_AT,
    });
  });

  it('puts a paid plan back after a trial replaced it and keeps the trial history', async () => {
    const trialEndsAt = new Date('2026-10-08T00:00:00.000Z');
    const { reconciler, update } = build({
      workspaces: [
        workspaceOf({
          plan: 'trial',
          trialStartedAt: new Date('2026-10-01T00:00:00.000Z'),
          trialEndsAt,
        }),
      ],
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 1,
    });
    const [args] = update.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(args.data).toMatchObject({ plan: 'indie', subscriptionId: 'sub_1' });
    expect(args.data).not.toHaveProperty('trialStartedAt');
    expect(args.data).not.toHaveProperty('trialEndsAt');
  });

  it('leaves the over limit clock alone when it corrects a plan', async () => {
    const { reconciler, update } = build({
      workspaces: [
        workspaceOf({
          plan: 'ultimate',
          overLimitSince: new Date('2026-01-01T00:00:00.000Z'),
        }),
      ],
    });

    await reconciler.reconcile();

    const [args] = update.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(args.data).toMatchObject({ plan: 'indie' });
    expect(args.data).not.toHaveProperty('overLimitSince');
  });

  describe('a subscription no webhook recorded', () => {
    const lapsed = () =>
      workspaceOf({
        plan: 'trial',
        planExpiresAt: null,
        subscriptionId: null,
        subscriptionStatus: null,
      });

    it('adopts the one Stripe links to the workspace', async () => {
      const { reconciler, rows } = build({
        workspaces: [lapsed()],
        customerSubscriptions: [
          subscriptionOf({
            id: 'sub_live',
            metadata: { [WORKSPACE_METADATA_KEY]: 'ws_1' },
          }),
        ],
      });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 1,
        orphanSubscriptions: [],
      });
      expect(rows[0]).toMatchObject({
        plan: 'indie',
        subscriptionId: 'sub_live',
        subscriptionStatus: 'active',
      });
    });

    it('is looked for even after an earlier sweep revoked the workspace', async () => {
      const { reconciler, rows } = build({
        workspaces: [{ ...lapsed(), plan: 'free' }],
        customerSubscriptions: [subscriptionOf({ id: 'sub_live' })],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({ subscriptionId: 'sub_live' });
    });

    it('replaces a stored subscription Stripe has forgotten with the live one', async () => {
      const { reconciler, rows } = build({
        workspaces: [workspaceOf()],
        retrieveFails: stripeErrorOf({
          code: 'resource_missing',
          statusCode: 404,
        }),
        customerSubscriptions: [subscriptionOf({ id: 'sub_new' })],
      });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 1,
        orphanSubscriptions: [],
      });
      expect(rows[0]).toMatchObject({ subscriptionId: 'sub_new' });
    });

    it('is adopted even when the workspace still stores a subscription Stripe cancelled', async () => {
      const { reconciler, rows } = build({
        workspaces: [
          workspaceOf({ plan: 'free', subscriptionStatus: 'canceled' }),
        ],
        subscription: subscriptionOf({ status: 'canceled' }),
        customerSubscriptions: [subscriptionOf({ id: 'sub_live' })],
      });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 1,
        orphanSubscriptions: [],
      });
      expect(rows[0]).toMatchObject({
        plan: 'indie',
        subscriptionId: 'sub_live',
        subscriptionStatus: 'active',
      });
    });

    it('keeps the cancelled subscription when the customer holds nothing else', async () => {
      const { reconciler, rows } = build({
        workspaces: [workspaceOf()],
        subscription: subscriptionOf({ status: 'canceled' }),
        customerSubscriptions: [],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({
        plan: 'free',
        subscriptionId: 'sub_1',
        subscriptionStatus: 'canceled',
      });
    });

    it('adopts one the customer holds without naming a workspace', async () => {
      const { reconciler, rows } = build({
        workspaces: [lapsed()],
        customerSubscriptions: [subscriptionOf({ id: 'sub_live' })],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({ subscriptionId: 'sub_live' });
    });

    it('refuses one whose metadata names another workspace', async () => {
      const { reconciler, rows } = build({
        workspaces: [lapsed()],
        customerSubscriptions: [
          subscriptionOf({
            id: 'sub_theirs',
            metadata: { [WORKSPACE_METADATA_KEY]: 'ws_2' },
          }),
        ],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({ subscriptionId: null });
    });

    it('prefers the subscription that pays for the plan', async () => {
      const { reconciler, rows } = build({
        workspaces: [lapsed()],
        customerSubscriptions: [
          subscriptionOf({ id: 'sub_paused', status: 'paused' }),
          subscriptionOf({ id: 'sub_live' }),
        ],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({ subscriptionId: 'sub_live' });
    });

    it('adopts a paused subscription rather than leaving the workspace stranded', async () => {
      const { reconciler, rows } = build({
        workspaces: [lapsed()],
        customerSubscriptions: [
          subscriptionOf({ id: 'sub_paused', status: 'paused' }),
        ],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({
        plan: 'free',
        subscriptionId: 'sub_paused',
        subscriptionStatus: 'paused',
      });
    });

    it('ignores a subscription the customer has already lost', async () => {
      const { reconciler, rows } = build({
        workspaces: [lapsed()],
        customerSubscriptions: [
          subscriptionOf({ id: 'sub_dead', status: 'canceled' }),
        ],
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({ subscriptionId: null });
    });

    it('asks Stripe nothing extra for a workspace with no billing account', async () => {
      const { reconciler, listCustomerSubscriptions } = build({
        workspaces: [{ ...lapsed(), billingCustomerId: null }],
      });

      await reconciler.reconcile();

      expect(listCustomerSubscriptions).not.toHaveBeenCalled();
    });
  });

  it('leaves a trialing workspace alone rather than revoking a plan it never claimed', async () => {
    const { reconciler, update } = build({
      workspaces: [
        workspaceOf({
          plan: 'trial',
          planExpiresAt: null,
          billingCustomerId: null,
          subscriptionId: null,
          subscriptionStatus: null,
        }),
      ],
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      checked: 1,
      corrected: 0,
    });
    expect(update).not.toHaveBeenCalled();
  });

  describe('a downgrade scheduled at Stripe', () => {
    const warnedAt = new Date('2026-12-01T00:00:00.000Z');
    const shrinking = (over: Partial<Workspace> = {}) =>
      workspaceOf({
        plan: 'ultimate',
        downgradeWarnedAt: warnedAt,
        ...over,
      });
    const scheduled = (schedule: string | null = 'sub_sched_1') =>
      subscriptionOf({
        schedule,
        items: {
          data: [
            {
              current_period_end: PERIOD_END,
              price: { id: 'price_ultimate_month' },
            },
          ],
        },
      });
    const toIndie = () =>
      ({
        phases: [
          { start_date: 1, items: [{ price: 'price_ultimate_month' }] },
          {
            start_date: 4_000_000_000,
            items: [{ price: 'price_indie_month' }],
          },
        ],
      }) as unknown as Stripe.SubscriptionSchedule;

    it('is recorded by the nightly run and named in the log', async () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const { reconciler, rows } = build({
        workspaces: [shrinking()],
        subscription: scheduled(),
        schedule: toIndie(),
      });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 1,
      });

      expect(rows[0]).toMatchObject({
        pendingPlan: 'indie',
        downgradeWarnedAt: null,
      });
      expect(error).toHaveBeenCalledWith(
        'workspace ws_1 drifted from Stripe: local ultimate/active, Stripe ultimate/active switching to indie',
      );
      error.mockRestore();
    });

    it('writes nothing while the recorded one still stands', async () => {
      const { reconciler, update } = build({
        workspaces: [shrinking({ pendingPlan: 'indie' })],
        subscription: scheduled(),
        schedule: toIndie(),
      });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 0,
      });
      expect(update).not.toHaveBeenCalled();
    });

    it('never holds the plan back while Stripe cannot answer for it', async () => {
      const { reconciler, rows } = build({
        workspaces: [shrinking({ plan: 'free', pendingPlan: 'indie' })],
        subscription: scheduled(),
        schedule: stripeErrorOf({ statusCode: 500 }),
      });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 1,
        unreconciled: [],
      });
      expect(rows[0]).toMatchObject({
        plan: 'ultimate',
        pendingPlan: 'indie',
        downgradeWarnedAt: warnedAt,
      });
    });

    it('is forgotten by the nightly run once it was released', async () => {
      const { reconciler, rows } = build({
        workspaces: [shrinking({ pendingPlan: 'indie' })],
        subscription: scheduled(null),
      });

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        corrected: 1,
      });
      expect(rows[0]).toMatchObject({
        plan: 'ultimate',
        pendingPlan: null,
        downgradeWarnedAt: null,
      });
    });

    it('keeps the warning a webhook and the hourly sweep recorded meanwhile', async () => {
      const { reconciler, record, rows } = build({
        workspaces: [shrinking({ downgradeWarnedAt: null })],
        subscription: scheduled(),
        schedule: toIndie(),
      });
      record.mockImplementation(() => {
        Object.assign(rows[0], {
          pendingPlan: 'indie',
          downgradeWarnedAt: warnedAt,
        });
        return Promise.resolve(new Date('2026-09-01'));
      });

      await expect(reconciler.reconcileOne('ws_1')).resolves.toMatchObject({
        corrected: 0,
      });
      expect(rows[0]).toMatchObject({
        pendingPlan: 'indie',
        downgradeWarnedAt: warnedAt,
      });
    });

    it('writes nothing else over a plan that changed meanwhile', async () => {
      const { reconciler, record, rows } = build({
        workspaces: [shrinking()],
        subscription: scheduled(),
        schedule: toIndie(),
      });
      record.mockImplementation(() => {
        Object.assign(rows[0], { plan: 'indie', subscriptionId: 'sub_new' });
        return Promise.resolve(new Date('2026-09-01'));
      });

      await expect(reconciler.reconcileOne('ws_1')).resolves.toMatchObject({
        corrected: 0,
      });
      expect(rows[0]).toMatchObject({
        plan: 'indie',
        subscriptionId: 'sub_new',
        pendingPlan: null,
        downgradeWarnedAt: warnedAt,
      });
    });

    it('goes with the plan of a subscription Stripe has forgotten', async () => {
      const { reconciler, rows } = build({
        workspaces: [shrinking({ pendingPlan: 'indie' })],
        retrieveFails: stripeErrorOf({
          code: 'resource_missing',
          statusCode: 404,
        }),
      });

      await reconciler.reconcile();

      expect(rows[0]).toMatchObject({
        plan: 'free',
        pendingPlan: null,
        downgradeWarnedAt: null,
      });
    });
  });

  it('still revokes a paid plan Stripe cannot back', async () => {
    const { reconciler, rows } = build({
      workspaces: [
        workspaceOf({ billingCustomerId: null, subscriptionId: null }),
      ],
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 1,
    });
    expect(rows[0]).toMatchObject({ plan: 'free' });
  });

  it('revokes a plan whose subscription Stripe reports as missing', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf()],
      retrieveFails: stripeErrorOf({
        code: 'resource_missing',
        statusCode: 404,
      }),
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 1,
      unreconciled: [],
    });
    const [args] = update.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(args.data).toMatchObject({ plan: 'free', subscriptionId: null });
  });

  it('leaves a plan alone that a checkout changed while reconciliation ran', async () => {
    const { reconciler, retrieveSubscription, rows } = build({
      workspaces: [workspaceOf({ subscriptionId: 'sub_gone' })],
    });
    retrieveSubscription.mockImplementation(() => {
      Object.assign(rows[0], {
        plan: 'ultimate',
        subscriptionId: 'sub_new',
        subscriptionStatus: 'active',
      });
      return Promise.reject(
        stripeErrorOf({ code: 'resource_missing', statusCode: 404 }),
      );
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 0,
      unreconciled: [],
    });
    expect(rows[0]).toMatchObject({
      plan: 'ultimate',
      subscriptionId: 'sub_new',
      subscriptionStatus: 'active',
    });
  });

  it('revokes a plan when stripe knows neither its subscription nor its customer', async () => {
    const missing = stripeErrorOf({
      code: 'resource_missing',
      statusCode: 404,
    });
    const { reconciler, rows } = build({
      workspaces: [
        workspaceOf({
          plan: 'indie',
          billingCustomerId: 'cus_from_another_account',
          subscriptionId: 'sub_from_another_account',
          subscriptionStatus: 'active',
        }),
      ],
      retrieveFails: missing,
      listFails: missing,
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 1,
      unreconciled: [],
    });
    expect(rows[0]).toMatchObject({
      plan: 'free',
      subscriptionId: null,
      subscriptionStatus: null,
    });
  });

  it('agrees with stripe about a free workspace whose customer stripe does not know', async () => {
    const { reconciler, update } = build({
      workspaces: [
        workspaceOf({
          plan: 'free',
          billingCustomerId: 'cus_from_another_account',
          subscriptionId: null,
          subscriptionStatus: null,
        }),
      ],
      listFails: stripeErrorOf({ code: 'resource_missing', statusCode: 404 }),
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 0,
      unreconciled: [],
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('keeps the plan when listing the customer fails for another reason', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf()],
      retrieveFails: stripeErrorOf({
        code: 'resource_missing',
        statusCode: 404,
      }),
      listFails: stripeErrorOf({ type: 'StripeConnectionError' }),
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      unreconciled: ['ws_1'],
    });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    ['a timeout', stripeErrorOf({ type: 'StripeConnectionError' })],
    ['a rate limit', stripeErrorOf({ code: 'rate_limit', statusCode: 429 })],
    [
      'a rejected api key',
      stripeErrorOf({ code: 'api_key_expired', statusCode: 401 }),
    ],
    ['an outage', stripeErrorOf({ type: 'StripeAPIError', statusCode: 500 })],
  ])('keeps the paid plan when Stripe answers with %s', async (_, failure) => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf()],
      retrieveFails: failure,
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      checked: 1,
      corrected: 0,
      unreconciled: ['ws_1'],
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('revokes a plan whose subscription ended on a price the catalog no longer holds', async () => {
    const { reconciler, rows } = build({
      workspaces: [workspaceOf()],
      subscription: subscriptionOf({
        status: 'canceled',
        items: {
          data: [
            { current_period_end: PERIOD_END, price: { id: 'price_retired' } },
          ],
        },
      }),
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 1,
      unreconciled: [],
    });
    expect(rows[0]).toMatchObject({
      plan: 'free',
      subscriptionStatus: 'canceled',
    });
  });

  it('keeps the paid plan when the local price catalog cannot name the plan', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf()],
      subscription: subscriptionOf({
        items: {
          data: [
            { current_period_end: PERIOD_END, price: { id: 'price_unmapped' } },
          ],
        },
      }),
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      corrected: 0,
      unreconciled: ['ws_1'],
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses an on-demand reconcile rather than reporting an untouched workspace as checked', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf()],
      retrieveFails: stripeErrorOf({ type: 'StripeConnectionError' }),
    });

    await expect(reconciler.reconcileOne('ws_1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('reports a Stripe subscription that belongs to no workspace', async () => {
    const { reconciler } = build({
      workspaces: [workspaceOf()],
      remote: [subscriptionOf(), subscriptionOf({ id: 'sub_orphan' })],
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      orphanSubscriptions: ['sub_orphan'],
    });
  });

  it('ignores a cancelled remote subscription rather than calling it an orphan', async () => {
    const { reconciler } = build({
      workspaces: [workspaceOf()],
      remote: [subscriptionOf({ id: 'sub_gone', status: 'canceled' })],
    });

    await expect(reconciler.reconcile()).resolves.toMatchObject({
      orphanSubscriptions: [],
    });
  });

  it('reconciles a single workspace on demand', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf({ subscriptionStatus: 'past_due' })],
    });

    await expect(reconciler.reconcileOne('ws_1')).resolves.toEqual({
      checked: 1,
      corrected: 1,
      orphanSubscriptions: [],
      unreconciled: [],
    });
    expect(update).toHaveBeenCalled();
  });

  describe('the checkout session the customer just completed', () => {
    const returning = () =>
      workspaceOf({
        plan: 'trial',
        planExpiresAt: null,
        subscriptionId: null,
        subscriptionStatus: null,
      });

    it('adopts its subscription without listing the customer', async () => {
      const { reconciler, rows, listCustomerSubscriptions } = build({
        workspaces: [returning()],
        session: {
          id: 'cs_done',
          client_reference_id: 'ws_1',
          subscription: 'sub_done',
        },
        subscription: subscriptionOf({
          id: 'sub_done',
          metadata: { [WORKSPACE_METADATA_KEY]: 'ws_1' },
        }),
      });

      await expect(
        reconciler.reconcileOne('ws_1', 'cs_done'),
      ).resolves.toMatchObject({ corrected: 1 });

      expect(listCustomerSubscriptions).not.toHaveBeenCalled();
      expect(rows[0]).toMatchObject({
        plan: 'indie',
        subscriptionId: 'sub_done',
      });
    });

    it('ignores a session that references another workspace', async () => {
      const { reconciler, retrieveSubscription, listCustomerSubscriptions } =
        build({
          workspaces: [returning()],
          session: {
            id: 'cs_other',
            client_reference_id: 'ws_2',
            subscription: 'sub_other',
          },
        });

      await reconciler.reconcileOne('ws_1', 'cs_other');

      expect(retrieveSubscription).not.toHaveBeenCalledWith('sub_other');
      expect(listCustomerSubscriptions).toHaveBeenCalledWith('cus_1');
    });

    it('falls back to the customer when the session holds no subscription yet', async () => {
      const { reconciler, retrieveSubscription, listCustomerSubscriptions } =
        build({
          workspaces: [returning()],
          session: {
            id: 'cs_open',
            client_reference_id: 'ws_1',
            subscription: null,
          },
        });

      await reconciler.reconcileOne('ws_1', 'cs_open');

      expect(retrieveSubscription).not.toHaveBeenCalled();
      expect(listCustomerSubscriptions).toHaveBeenCalledWith('cus_1');
    });

    it('falls back to the customer when stripe does not know the session', async () => {
      const { reconciler, listCustomerSubscriptions } = build({
        workspaces: [returning()],
        session: stripeErrorOf({ code: 'resource_missing', statusCode: 404 }),
      });

      await expect(
        reconciler.reconcileOne('ws_1', 'cs_unknown'),
      ).resolves.toMatchObject({ checked: 1 });
      expect(listCustomerSubscriptions).toHaveBeenCalledWith('cus_1');
    });

    it('reads the subscription id off an expanded session', async () => {
      const { reconciler, rows } = build({
        workspaces: [returning()],
        session: {
          id: 'cs_done',
          client_reference_id: 'ws_1',
          subscription: subscriptionOf({ id: 'sub_done' }),
        },
        subscription: subscriptionOf({ id: 'sub_done' }),
      });

      await reconciler.reconcileOne('ws_1', 'cs_done');

      expect(rows[0]).toMatchObject({ subscriptionId: 'sub_done' });
    });
  });

  describe('the last report', () => {
    it('is kept after the nightly sweep with the time it finished', async () => {
      const { reconciler, redisSet } = build({
        workspaces: [workspaceOf()],
        remote: [subscriptionOf({ id: 'sub_stray' })],
      });

      const report = await reconciler.reconcile();

      const [key, value] = redisSet.mock.calls[0] as unknown as [
        string,
        string,
      ];
      expect(key).toBe(LAST_BILLING_RECONCILE_KEY);
      const stored = JSON.parse(value) as Record<string, unknown>;
      expect(stored).toMatchObject({
        ...report,
        orphanSubscriptions: ['sub_stray'],
      });
      expect(new Date(stored.finishedAt as string).toISOString()).toBe(
        stored.finishedAt,
      );
    });

    it('is not kept for a single workspace, which says nothing about orphans', async () => {
      const { reconciler, redisSet } = build({ workspaces: [workspaceOf()] });

      await reconciler.reconcileOne('ws_1');

      expect(redisSet).not.toHaveBeenCalled();
    });

    it('does not fail the sweep when it cannot be kept', async () => {
      const { reconciler, redisSet } = build({ workspaces: [workspaceOf()] });
      redisSet.mockRejectedValue(new Error('redis is gone'));

      await expect(reconciler.reconcile()).resolves.toMatchObject({
        checked: 1,
      });
    });
  });

  it('resolves an empty price catalog before it reconciles one workspace', async () => {
    const prices = new PriceCatalog(
      { get: () => undefined } as unknown as ConfigService<Env, true>,
      {
        enabled: true,
        listPrices: jest.fn().mockResolvedValue([
          {
            id: 'price_indie_month',
            lookup_key: 'asobeast_indie_month',
            currency: 'usd',
            unit_amount: 1_000,
            recurring: { interval: 'month' },
          },
        ]),
      } as unknown as StripeService,
    );
    const { reconciler } = build({
      workspaces: [workspaceOf({ subscriptionStatus: 'past_due' })],
      prices,
    });

    await expect(reconciler.reconcileOne('ws_1')).resolves.toMatchObject({
      corrected: 1,
    });
  });

  it('carries a pending cancellation back from Stripe', async () => {
    const { reconciler, update } = build({
      workspaces: [workspaceOf()],
      subscription: subscriptionOf({ cancel_at_period_end: true }),
    });

    await reconciler.reconcile();

    const [args] = update.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(args.data).toMatchObject({ cancelAtPeriodEnd: true });
  });
});
