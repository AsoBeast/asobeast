import './helpers/enable-billing';
import './helpers/enable-stripe';
import type Stripe from 'stripe';
import type { AccountPlan, BillingReconcileReport } from '@asobeast/shared';
import { WORKSPACE_METADATA_KEY } from '../src/billing/workspace-link';
import {
  resetBillingState,
  startBillingHarness,
  stopBillingHarness,
  workspaceRow,
  WORKSPACE,
  type BillingHarness,
} from './helpers/billing-harness';
import {
  checkoutSession,
  fixtureInvoice,
  subscriptionFrom,
  trialingSubscription,
} from './helpers/fake-stripe';

const RECONCILE = '/billing/reconcile';
const CUSTOMER = 'cus_test_stored';
const SCHEDULE = 'sub_sched_downgrade';
const DAY_SECONDS = 24 * 60 * 60;

describe('Billing reconcile (e2e)', () => {
  let harness: BillingHarness;

  const reconcile = () => harness.owner.post(RECONCILE);

  beforeAll(async () => {
    harness = await startBillingHarness();
  }, 60_000);

  beforeEach(() => resetBillingState(harness));

  afterAll(() => stopBillingHarness(harness));

  it('agrees with stripe about a free workspace', async () => {
    const response = await reconcile().expect(200);

    const expected: BillingReconcileReport = {
      checked: 1,
      corrected: 0,
      orphanSubscriptions: [],
      unreconciled: [],
    };
    expect(response.body as BillingReconcileReport).toEqual(expected);
  });

  it('adopts a subscription stripe holds that no webhook recorded', async () => {
    await resetBillingState(harness, { billingCustomerId: CUSTOMER });
    harness.fake.subscriptionStore.set(
      'sub_adopt',
      subscriptionFrom({
        id: 'sub_adopt',
        status: 'active',
        customer: CUSTOMER,
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      }),
    );

    const response = await reconcile().expect(200);

    expect((response.body as BillingReconcileReport).corrected).toBe(1);
    await expect(workspaceRow(harness)).resolves.toMatchObject({
      plan: 'indie',
      subscriptionId: 'sub_adopt',
      subscriptionStatus: 'active',
    });
  });

  it('adopts a trialing subscription with its dates and interval', async () => {
    await resetBillingState(harness, {
      billingCustomerId: CUSTOMER,
      trialEndsAt: null,
    });
    harness.fake.subscriptionStore.set(
      'sub_trial',
      trialingSubscription({
        id: 'sub_trial',
        customer: CUSTOMER,
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      }),
    );

    await reconcile().expect(200);

    await expect(workspaceRow(harness)).resolves.toMatchObject({
      plan: 'indie',
      subscriptionId: 'sub_trial',
      subscriptionStatus: 'trialing',
      trialStartedAt: new Date(1_800_000_150 * 1000),
      trialEndsAt: new Date(1_800_604_950 * 1000),
      billingInterval: 'month',
      trialClaimedAt: expect.any(Date) as Date,
    });
    await expect(harness.prisma.trialClaim.count()).resolves.toBe(1);
  });

  it('records the first payment of a past_due subscription whose latest invoice is paid', async () => {
    await resetBillingState(harness, {
      billingCustomerId: CUSTOMER,
      subscriptionId: 'sub_dunning',
      subscriptionStatus: 'past_due',
      plan: 'indie',
      trialEndsAt: null,
    });
    harness.fake.invoiceStore.set(
      'in_Paid',
      fixtureInvoice('invoice.paid', { id: 'in_Paid' }),
    );
    harness.fake.subscriptionStore.set(
      'sub_dunning',
      subscriptionFrom({
        id: 'sub_dunning',
        status: 'past_due',
        customer: CUSTOMER,
        latest_invoice: 'in_Paid',
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      }),
    );

    await reconcile().expect(200);

    const row = await workspaceRow(harness);
    expect(row.firstPaidAt).not.toBeNull();
    expect(row.plan).toBe('indie');
  });

  it('revokes a plan stripe cannot back, ten times an hour', async () => {
    await resetBillingState(harness, {
      plan: 'indie',
      subscriptionId: 'sub_gone',
      subscriptionStatus: 'active',
    });

    await reconcile().expect(200);

    await expect(workspaceRow(harness)).resolves.toMatchObject({
      plan: 'free',
      subscriptionId: null,
    });
    for (let attempt = 2; attempt <= 10; attempt += 1) {
      await reconcile().expect(200);
    }
    await reconcile().expect(429);
  });

  it('revokes a plan whose customer and subscription belong to another stripe account', async () => {
    await resetBillingState(harness, {
      plan: 'indie',
      billingCustomerId: 'cus_from_another_account',
      subscriptionId: 'sub_from_another_account',
      subscriptionStatus: 'active',
    });
    harness.fake.unknownCustomers.add('cus_from_another_account');

    const response = await reconcile().expect(200);

    expect((response.body as BillingReconcileReport).corrected).toBe(1);
    await expect(workspaceRow(harness)).resolves.toMatchObject({
      plan: 'free',
      subscriptionId: null,
      subscriptionStatus: null,
    });
  });

  it('converges from the checkout session the customer returned with', async () => {
    await resetBillingState(harness, { billingCustomerId: CUSTOMER });
    harness.fake.sessions.set(
      'cs_test_done',
      checkoutSession({
        id: 'cs_test_done',
        status: 'complete',
        client_reference_id: WORKSPACE,
        subscription: 'sub_done',
      }),
    );
    harness.fake.subscriptionStore.set(
      'sub_done',
      subscriptionFrom({
        id: 'sub_done',
        status: 'active',
        customer: CUSTOMER,
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      }),
    );

    await reconcile().send({ sessionId: 'cs_test_done' }).expect(200);

    await expect(workspaceRow(harness)).resolves.toMatchObject({
      plan: 'indie',
      subscriptionId: 'sub_done',
    });
  });

  describe('a downgrade scheduled for the period end', () => {
    const warnedAt = new Date('2026-12-01T00:00:00.000Z');
    let periodEnd: number;

    const hold = async (
      stored: Parameters<typeof resetBillingState>[1],
      schedule: string | null,
    ) => {
      await resetBillingState(harness, {
        plan: 'ultimate',
        billingCustomerId: CUSTOMER,
        subscriptionId: 'sub_shrinking',
        subscriptionStatus: 'active',
        trialEndsAt: null,
        planExpiresAt: new Date(periodEnd * 1000),
        ...stored,
      });
      const subscription = subscriptionFrom({
        id: 'sub_shrinking',
        status: 'active',
        customer: CUSTOMER,
        schedule,
        metadata: { [WORKSPACE_METADATA_KEY]: WORKSPACE },
      });
      const [item] = subscription.items.data;
      const held: Stripe.Subscription = {
        ...subscription,
        items: {
          ...subscription.items,
          data: [
            {
              ...item,
              current_period_end: periodEnd,
              price: { ...item.price, id: 'price_TestUltimateMonthly' },
            },
          ],
        },
      };
      harness.fake.subscriptionStore.set(held.id, held);
      return held;
    };

    const scheduleIndie = (
      status: Stripe.SubscriptionSchedule.Status = 'active',
    ) =>
      harness.fake.schedules.set(SCHEDULE, {
        id: SCHEDULE,
        status,
        phases: [
          {
            start_date: periodEnd - 30 * DAY_SECONDS,
            items: [{ price: 'price_TestUltimateMonthly' }],
          },
          {
            start_date: periodEnd,
            items: [{ price: 'price_TestIndieMonthly' }],
          },
        ],
      } as unknown as Stripe.SubscriptionSchedule);

    const correctedBy = async () =>
      ((await reconcile().expect(200)).body as BillingReconcileReport)
        .corrected;

    beforeEach(() => {
      periodEnd = Math.floor(Date.now() / 1000) + 5 * DAY_SECONDS;
    });

    it('is recorded when no webhook announced it, and only once', async () => {
      await hold({ downgradeWarnedAt: warnedAt }, SCHEDULE);
      scheduleIndie();

      await expect(correctedBy()).resolves.toBe(1);

      await expect(workspaceRow(harness)).resolves.toMatchObject({
        plan: 'ultimate',
        pendingPlan: 'indie',
        downgradeWarnedAt: null,
      });
      const account = await harness.owner.get('/auth/plan').expect(200);
      expect((account.body as AccountPlan).scheduledPlan).toBe('indie');
      await expect(correctedBy()).resolves.toBe(0);
    });

    it('keeps the warning it already sent while the schedule stands', async () => {
      await hold(
        { pendingPlan: 'indie', downgradeWarnedAt: warnedAt },
        SCHEDULE,
      );
      scheduleIndie();

      await expect(correctedBy()).resolves.toBe(0);

      await expect(workspaceRow(harness)).resolves.toMatchObject({
        pendingPlan: 'indie',
        downgradeWarnedAt: warnedAt,
      });
    });

    it('is forgotten once the schedule was released', async () => {
      await hold({ pendingPlan: 'indie', downgradeWarnedAt: warnedAt }, null);

      await expect(correctedBy()).resolves.toBe(1);

      await expect(workspaceRow(harness)).resolves.toMatchObject({
        plan: 'ultimate',
        pendingPlan: null,
        downgradeWarnedAt: null,
      });
    });

    it('ends with a subscription that was cancelled at once', async () => {
      const held = await hold(
        { pendingPlan: 'indie', downgradeWarnedAt: warnedAt },
        SCHEDULE,
      );
      scheduleIndie('canceled');
      harness.fake.subscriptionStore.set(held.id, {
        ...held,
        status: 'canceled',
      });

      await expect(correctedBy()).resolves.toBe(1);

      await expect(workspaceRow(harness)).resolves.toMatchObject({
        plan: 'free',
        subscriptionStatus: 'canceled',
        pendingPlan: null,
        downgradeWarnedAt: null,
      });
    });

    it('is kept while stripe cannot answer for the schedule, and the plan still follows', async () => {
      await hold(
        {
          plan: 'indie',
          pendingPlan: 'indie',
          downgradeWarnedAt: warnedAt,
        },
        SCHEDULE,
      );

      await expect(correctedBy()).resolves.toBe(1);

      await expect(workspaceRow(harness)).resolves.toMatchObject({
        plan: 'ultimate',
        pendingPlan: 'indie',
        downgradeWarnedAt: warnedAt,
      });
    });
  });

  it('refuses a session id that is not one', async () => {
    await reconcile().send({ sessionId: 'nope' }).expect(400);
    await reconcile().send({ sessionId: 'cs_forged' }).expect(400);
    await reconcile()
      .send({ sessionId: 'cs_test_a1\n[Nest] LOG forged line' })
      .expect(400);
    await reconcile().send({ sessionId: 42 }).expect(400);
    await reconcile().send({}).expect(200);
  });
});
