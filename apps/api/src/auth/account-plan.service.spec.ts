import { ConfigService } from '@nestjs/config';
import { PLAN_LIMITS, SELF_HOSTED_LIMITS } from '@asobeast/shared';
import { AiGateway } from '../ai/ai-gateway.service';
import { Env } from '../config/env';
import { AccountPlanService } from './account-plan.service';
import { QuotaService } from './quota.service';
import { WorkspaceEntitlement } from './entitlement';

const NOW = new Date('2026-08-09T00:00:00.000Z');
const DAY_MS = 24 * 60 * 60_000;
const AI_USAGE = {
  used: 12,
  limit: 200,
  resetsAt: '2026-11-01T00:00:00.000Z',
};

describe('AccountPlanService', () => {
  const build = (
    billing: boolean,
    usage: {
      plan: 'free' | 'trial' | 'indie' | 'ultimate';
      apps: number;
      keywordMarkets: number;
    },
  ) =>
    new AccountPlanService(
      {
        usage: () =>
          Promise.resolve({
            ...usage,
            limits: billing ? PLAN_LIMITS[usage.plan] : SELF_HOSTED_LIMITS,
          }),
      } as unknown as QuotaService,
      { get: () => billing } as unknown as ConfigService<Env, true>,
      {
        usage: jest.fn(() => Promise.resolve(AI_USAGE)),
      } as unknown as AiGateway,
    );

  const workspace = (
    over: Partial<WorkspaceEntitlement> & {
      billingCustomerId?: string | null;
      subscriptionId?: string | null;
      subscriptionStatus?: string | null;
      cancelAtPeriodEnd?: boolean;
      billingInterval?: string | null;
      firstPaidAt?: Date | null;
      trialStartedAt?: Date | null;
      trialRefusedSubscriptionId?: string | null;
      pendingPlan?: string | null;
    } = {},
  ) => ({
    plan: 'free',
    trialEndsAt: null,
    planExpiresAt: null,
    billingCustomerId: null,
    subscriptionId: null,
    subscriptionStatus: null,
    cancelAtPeriodEnd: false,
    billingInterval: null,
    firstPaidAt: new Date('2026-08-01T00:00:00.000Z'),
    trialStartedAt: null,
    trialRefusedSubscriptionId: null,
    pendingPlan: null,
    ...over,
  });

  it('reports a refused trial until the workspace holds a plan', async () => {
    const service = build(true, { plan: 'free' });
    const refused = { trialRefusedSubscriptionId: 'sub_refused' };

    await expect(
      service.describe(workspace(refused), NOW, null),
    ).resolves.toMatchObject({ trialRefused: true });
    await expect(
      service.describe(
        workspace({ ...refused, planExpiresAt: new Date('2026-12-01') }),
        NOW,
        null,
      ),
    ).resolves.not.toHaveProperty('trialRefused');
    await expect(
      service.describe(workspace(), NOW, null),
    ).resolves.not.toHaveProperty('trialRefused');
  });

  it('reports usage against the limits of the plan in force', async () => {
    const service = build(true, {
      plan: 'indie',
      apps: 3,
      keywordMarkets: 120,
    });

    await expect(
      service.describe(workspace({ plan: 'indie' }), NOW, null),
    ).resolves.toMatchObject({
      plan: 'indie',
      displayName: 'Indie',
      entitled: true,
      upgradeTo: 'ultimate',
      upgradePath: '/upgrade',
      usage: {
        apps: { used: 3, limit: PLAN_LIMITS.indie.apps },
        keywordMarkets: {
          used: 120,
          limit: PLAN_LIMITS.indie.keywordMarkets,
        },
      },
    });
  });

  it("reports the month's ai usage beside apps and keyword markets", async () => {
    const service = build(true, {
      plan: 'indie',
      apps: 3,
      keywordMarkets: 120,
    });

    const described = await service.describe(
      workspace({ plan: 'indie' }),
      NOW,
      null,
    );

    expect(described.usage.aiCalls).toEqual(AI_USAGE);
  });

  it('dates the trial and the renewal from the workspace', async () => {
    const trialEndsAt = new Date(NOW.getTime() + 3 * DAY_MS);
    const planExpiresAt = new Date(NOW.getTime() + 30 * DAY_MS);
    const service = build(true, { plan: 'trial', apps: 0, keywordMarkets: 0 });

    await expect(
      service.describe(workspace({ trialEndsAt, planExpiresAt }), NOW, null),
    ).resolves.toMatchObject({
      trialEndsAt: trialEndsAt.toISOString(),
      renewsAt: planExpiresAt.toISOString(),
    });
  });

  it('reports whether the workspace ever paid', async () => {
    const service = build(true, { plan: 'free', apps: 0, keywordMarkets: 0 });

    await expect(
      service.describe(workspace(), NOW, null),
    ).resolves.toMatchObject({ everPaid: true });
    await expect(
      service.describe(workspace({ firstPaidAt: null }), NOW, null),
    ).resolves.toMatchObject({ everPaid: false });
  });

  it('dates no renewal for a checkout whose first payment expired', async () => {
    const service = build(true, { plan: 'free', apps: 0, keywordMarkets: 0 });

    await expect(
      service.describe(
        workspace({
          firstPaidAt: null,
          subscriptionId: 'sub_1',
          subscriptionStatus: 'incomplete_expired',
          planExpiresAt: new Date(NOW.getTime() + 30 * DAY_MS),
        }),
        NOW,
        null,
      ),
    ).resolves.toMatchObject({ renewsAt: null });
  });

  it('reports whether the workspace has a stripe customer to manage', async () => {
    const service = build(true, { plan: 'indie', apps: 1, keywordMarkets: 1 });

    await expect(
      service.describe(workspace({ plan: 'indie' }), NOW, null),
    ).resolves.toMatchObject({ hasBillingAccount: false });
    await expect(
      service.describe(
        workspace({ plan: 'indie', billingCustomerId: 'cus_1' }),
        NOW,
        null,
      ),
    ).resolves.toMatchObject({ hasBillingAccount: true });
  });

  it.each([
    ['no subscription at all', { subscriptionId: null }, false],
    [
      'a live subscription',
      { subscriptionId: 'sub_1', subscriptionStatus: 'active' },
      true,
    ],
    [
      'a subscription behind on payment',
      { subscriptionId: 'sub_1', subscriptionStatus: 'past_due' },
      true,
    ],
    [
      'a cancelled subscription',
      { subscriptionId: 'sub_1', subscriptionStatus: 'canceled' },
      false,
    ],
    [
      'a first payment still being confirmed',
      { subscriptionId: 'sub_1', subscriptionStatus: 'incomplete' },
      true,
    ],
    [
      'a checkout whose payment window expired',
      { subscriptionId: 'sub_1', subscriptionStatus: 'incomplete_expired' },
      false,
    ],
    [
      'a subscription whose status was never recorded',
      { subscriptionId: 'sub_1', subscriptionStatus: null },
      true,
    ],
  ])('reports %s as subscribed=%p', async (_, over, subscribed) => {
    const service = build(true, { plan: 'indie', apps: 1, keywordMarkets: 1 });

    await expect(
      service.describe(workspace({ plan: 'indie', ...over }), NOW, null),
    ).resolves.toMatchObject({ subscribed });
  });

  it('surfaces a cancellation that takes effect at period end', async () => {
    const service = build(true, { plan: 'indie', apps: 1, keywordMarkets: 1 });

    await expect(
      service.describe(
        workspace({ plan: 'indie', cancelAtPeriodEnd: true }),
        NOW,
        null,
      ),
    ).resolves.toMatchObject({ cancelAtPeriodEnd: true });
  });

  describe('scheduled plan', () => {
    const describeWith = (over: Parameters<typeof workspace>[0]) =>
      build(true, { plan: 'ultimate', apps: 1, keywordMarkets: 1 }).describe(
        workspace({
          plan: 'ultimate',
          subscriptionId: 'sub_1',
          subscriptionStatus: 'active',
          ...over,
        }),
        NOW,
        null,
      );

    it('reports the plan a subscription switches to at period end', async () => {
      await expect(
        describeWith({ pendingPlan: 'indie' }),
      ).resolves.toMatchObject({ scheduledPlan: 'indie' });
    });

    it.each([
      ['nothing is scheduled', { pendingPlan: null }],
      ['the next phase keeps the plan', { pendingPlan: 'ultimate' }],
      ['the next phase names no paid plan', { pendingPlan: 'free' }],
      [
        'the subscription ends at period end',
        { pendingPlan: 'indie', cancelAtPeriodEnd: true },
      ],
      [
        'no subscription is held',
        {
          pendingPlan: 'indie',
          subscriptionId: null,
          subscriptionStatus: null,
        },
      ],
      [
        'the subscription is gone',
        { pendingPlan: 'indie', subscriptionStatus: 'canceled' },
      ],
    ])('reports no scheduled plan when %s', async (_case, over) => {
      await expect(describeWith(over)).resolves.toMatchObject({
        scheduledPlan: null,
      });
    });
  });

  it('marks a lapsed workspace unentitled and points it at the entry plan', async () => {
    const service = build(true, { plan: 'free', apps: 2, keywordMarkets: 40 });

    await expect(
      service.describe(
        workspace({ trialEndsAt: new Date(NOW.getTime() - DAY_MS) }),
        NOW,
        null,
      ),
    ).resolves.toMatchObject({
      plan: 'free',
      entitled: false,
      upgradeTo: 'indie',
    });
  });

  it('shows a self hosted instance no plan to buy and no limit to hit', async () => {
    const service = build(false, {
      plan: 'free',
      apps: 9,
      keywordMarkets: 900,
    });

    await expect(
      service.describe(workspace(), NOW, null),
    ).resolves.toMatchObject({
      billing: false,
      entitled: true,
      upgradeTo: null,
      usage: {
        apps: { used: 9, limit: null },
        keywordMarkets: { used: 900, limit: null },
      },
    });
  });

  describe('a subscription that entitles nothing', () => {
    const describeWith = (subscriptionStatus: string | null) =>
      build(true, { plan: 'free', apps: 0, keywordMarkets: 0 }).describe(
        workspace({ subscriptionId: 'sub_1', subscriptionStatus }),
        NOW,
        null,
      );

    it.each(['unpaid', 'paused'])(
      'reports a %s subscription as stalled',
      async (subscriptionStatus) => {
        await expect(describeWith(subscriptionStatus)).resolves.toMatchObject({
          subscribed: true,
          entitled: false,
          subscriptionStalled: true,
        });
      },
    );

    it('does not call a live subscription stalled when local state lags', async () => {
      await expect(describeWith('active')).resolves.toMatchObject({
        subscribed: true,
        entitled: false,
        subscriptionStalled: false,
      });
    });

    it('reports a first payment still being confirmed as pending, not stalled', async () => {
      await expect(describeWith('incomplete')).resolves.toMatchObject({
        subscribed: true,
        entitled: false,
        subscriptionStalled: false,
        subscriptionPending: true,
      });
    });

    it.each(['active', 'past_due', 'unpaid', null])(
      'does not report a %s subscription as pending',
      async (subscriptionStatus) => {
        await expect(describeWith(subscriptionStatus)).resolves.toMatchObject({
          subscriptionPending: false,
        });
      },
    );

    it('holds nothing pending without a subscription', async () => {
      await expect(
        build(true, { plan: 'free', apps: 0, keywordMarkets: 0 }).describe(
          workspace(),
          NOW,
          null,
        ),
      ).resolves.toMatchObject({ subscriptionPending: false });
    });

    it('holds nothing to stall without a subscription', async () => {
      await expect(
        build(true, { plan: 'free', apps: 0, keywordMarkets: 0 }).describe(
          workspace(),
          NOW,
          null,
        ),
      ).resolves.toMatchObject({
        subscribed: false,
        subscriptionStalled: false,
      });
    });
  });

  describe('a declined first charge', () => {
    const pastDue = (firstPaidAt: Date | null) =>
      build(true, { plan: 'free', apps: 0, keywordMarkets: 0 }).describe(
        workspace({
          subscriptionId: 'sub_1',
          subscriptionStatus: 'past_due',
          firstPaidAt,
        }),
        NOW,
        null,
      );

    it('reports a past_due subscription that never paid as a declined trial charge', async () => {
      await expect(pastDue(null)).resolves.toMatchObject({
        subscriptionStalled: true,
        trialChargeFailed: true,
      });
    });

    it('keeps a paying customer in dunning unstalled', async () => {
      await expect(pastDue(new Date('2026-08-01'))).resolves.toMatchObject({
        subscriptionStalled: false,
        trialChargeFailed: false,
      });
    });

    it('never calls a paying customer whose renewal stalled a declined trial', async () => {
      await expect(
        build(true, { plan: 'free', apps: 0, keywordMarkets: 0 }).describe(
          workspace({
            subscriptionId: 'sub_1',
            subscriptionStatus: 'unpaid',
            trialEndsAt: new Date('2026-01-08'),
          }),
          NOW,
          null,
        ),
      ).resolves.toMatchObject({
        subscriptionStalled: true,
        trialChargeFailed: false,
      });
    });
  });

  describe('a stripe trial', () => {
    const service = () =>
      build(true, { plan: 'indie', apps: 0, keywordMarkets: 0 });

    it('reports a trialing subscription', async () => {
      await expect(
        service().describe(
          workspace({
            subscriptionId: 'sub_1',
            subscriptionStatus: 'trialing',
          }),
          NOW,
          null,
        ),
      ).resolves.toMatchObject({ trialing: true });
      await expect(
        service().describe(
          workspace({ subscriptionId: 'sub_1', subscriptionStatus: 'active' }),
          NOW,
          null,
        ),
      ).resolves.toMatchObject({ trialing: false });
    });

    it('passes a known interval through and nothing else', async () => {
      await expect(
        service().describe(workspace({ billingInterval: 'month' }), NOW, null),
      ).resolves.toMatchObject({ billingInterval: 'month' });
      await expect(
        service().describe(workspace({ billingInterval: 'week' }), NOW, null),
      ).resolves.toMatchObject({ billingInterval: null });
    });
  });

  describe('the trial offer', () => {
    const service = () =>
      build(true, { plan: 'free', apps: 0, keywordMarkets: 0 });

    it('passes the offer through', async () => {
      await expect(
        service().describe(workspace(), NOW, { days: 7 }),
      ).resolves.toMatchObject({ trialOffer: { days: 7 } });
      await expect(
        service().describe(workspace(), NOW, null),
      ).resolves.toMatchObject({ trialOffer: null });
    });

    it('omits the offer with billing off', async () => {
      const described = await build(false, {
        plan: 'free',
        apps: 0,
        keywordMarkets: 0,
      }).describe(workspace(), NOW, null);

      expect(described).not.toHaveProperty('trialOffer');
    });
  });
});
