import { describe, expect, expectTypeOf, it } from 'vitest';
import type { AccountPlan, AuthUser } from './auth';
import { CONFIRM_EMAIL_PATH, UPGRADE_PATH } from '../auth';
import { PRODUCT_NAME } from '../brand';
import {
  CHECKOUT_BRAND,
  CHECKOUT_THEMES,
  CHECKOUT_UIS,
  billingIntervalOf,
  planPriceLabel,
  planRenewalTerms,
  type BillingCatalog,
  type BillingInterval,
  type BillingSession,
  type CheckoutRequest,
  type CheckoutTheme,
  type CheckoutUi,
  type TrialOffer,
} from './billing';
import {
  ON_DEMAND_ACTIONS,
  PAID_PLAN_NAMES,
  PLANS,
  PLAN_LIMITS,
  PLAN_NAMES,
  QUOTA_RESOURCES,
  SELF_HOSTED_LIMITS,
  TRIAL_AI_CALLS_PER_MONTH,
  effectivePlan,
  isPaidPlan,
  nextPlan,
  paidPlanOf,
  planOf,
  trialingLimits,
} from './plans';

describe('effectivePlan', () => {
  const now = new Date('2026-08-09T00:00:00Z');
  const past = new Date('2026-08-01T00:00:00Z');
  const future = new Date('2026-08-20T00:00:00Z');

  it('runs a paid plan with no expiry at its own tier', () => {
    expect(
      effectivePlan(
        { plan: 'ultimate', planExpiresAt: null, trialEndsAt: null },
        now,
      ),
    ).toBe('ultimate');
  });

  it('drops an expired paid plan to free', () => {
    expect(
      effectivePlan(
        { plan: 'ultimate', planExpiresAt: past, trialEndsAt: null },
        now,
      ),
    ).toBe('free');
  });

  it('prefers a live paid plan over a live trial', () => {
    expect(
      effectivePlan(
        { plan: 'indie', planExpiresAt: future, trialEndsAt: future },
        now,
      ),
    ).toBe('indie');
  });

  it('falls back to the trial when a paid plan has lapsed', () => {
    expect(
      effectivePlan(
        { plan: 'indie', planExpiresAt: past, trialEndsAt: future },
        now,
      ),
    ).toBe('trial');
  });

  it('runs an unpaid workspace with a live trial at trial limits', () => {
    expect(
      effectivePlan(
        { plan: 'free', planExpiresAt: null, trialEndsAt: future },
        now,
      ),
    ).toBe('trial');
  });

  it('treats a trial ending exactly now as over', () => {
    expect(
      effectivePlan(
        { plan: 'free', planExpiresAt: null, trialEndsAt: now },
        now,
      ),
    ).toBe('free');
  });

  it('treats a paid plan expiring exactly now as over', () => {
    expect(
      effectivePlan(
        { plan: 'indie', planExpiresAt: now, trialEndsAt: null },
        now,
      ),
    ).toBe('free');
  });

  it('resolves the legacy premium value at indie limits', () => {
    expect(
      effectivePlan(
        { plan: 'premium', planExpiresAt: null, trialEndsAt: null },
        now,
      ),
    ).toBe('indie');
  });
});

describe('nextPlan', () => {
  it('walks the ladder in order', () => {
    expect(nextPlan('indie')).toBe('ultimate');
  });

  it('returns null at the top of the ladder', () => {
    expect(nextPlan('ultimate')).toBeNull();
  });

  it('sends every unpaid plan to the entry tier', () => {
    expect(nextPlan('free')).toBe('indie');
    expect(nextPlan('trial')).toBe('indie');
  });

  it('offers a paid upgrade to every plan but the last', () => {
    expect(PLAN_NAMES.filter((plan) => nextPlan(plan) === null)).toEqual([
      'ultimate',
    ]);
  });
});

describe('planOf', () => {
  it('maps the legacy premium value onto indie', () => {
    expect(planOf('premium')).toBe('indie');
  });

  it('accepts padded, mixed-case plan names', () => {
    expect(planOf('  Ultimate ')).toBe('ultimate');
  });

  it('treats an unknown or missing plan as free', () => {
    expect(planOf('enterprise')).toBe('free');
    expect(planOf(null)).toBe('free');
    expect(planOf(undefined)).toBe('free');
    expect(planOf('')).toBe('free');
  });

  it('resolves every stored plan name to itself', () => {
    expect(PLAN_NAMES.map(planOf)).toEqual([...PLAN_NAMES]);
  });
});

describe('paidPlanOf', () => {
  it('maps the legacy premium value onto indie', () => {
    expect(paidPlanOf('premium')).toBe('indie');
  });

  it('rejects the unpaid plans and unknown values', () => {
    expect(paidPlanOf('free')).toBeNull();
    expect(paidPlanOf('trial')).toBeNull();
    expect(paidPlanOf('enterprise')).toBeNull();
    expect(paidPlanOf(null)).toBeNull();
  });

  it('agrees with isPaidPlan on every plan', () => {
    expect(PLAN_NAMES.filter(isPaidPlan)).toEqual([...PAID_PLAN_NAMES]);
  });
});

describe('plan limits', () => {
  it('holds the limits C0-02 validated', () => {
    expect(PLAN_LIMITS.indie).toMatchObject({
      apps: 5,
      keywordMarkets: 1_000,
      competitorsPerApp: 10,
    });
    expect(PLAN_LIMITS.ultimate).toMatchObject({
      apps: 50,
      keywordMarkets: 10_000,
      competitorsPerApp: 25,
    });
  });

  it('counts store lookups per hour, more on the larger plan', () => {
    expect(PLAN_LIMITS.free.onDemand?.storeLookup).toEqual({
      limit: 0,
      windowSeconds: 3_600,
    });
    expect(PLAN_LIMITS.indie.onDemand?.storeLookup).toEqual({
      limit: 60,
      windowSeconds: 3_600,
    });
    expect(PLAN_LIMITS.trial.onDemand?.storeLookup.limit).toBe(60);
    expect(PLAN_LIMITS.ultimate.onDemand?.storeLookup).toEqual({
      limit: 300,
      windowSeconds: 3_600,
    });
  });

  it('leaves a free workspace no capacity to spend', () => {
    expect(PLAN_LIMITS.free.apps).toBe(0);
    expect(PLAN_LIMITS.free.keywordMarkets).toBe(0);
  });

  it('rates every on-demand action on every plan that has capacity', () => {
    for (const plan of PLAN_NAMES) {
      const rules = PLAN_LIMITS[plan].onDemand;
      expect(rules).not.toBeNull();
      for (const action of ON_DEMAND_ACTIONS) {
        expect(rules?.[action].windowSeconds).toBeGreaterThan(0);
      }
    }
  });

  it('leaves a self hosted instance unmetered on every paid axis', () => {
    expect(SELF_HOSTED_LIMITS).toMatchObject({
      apps: null,
      keywordMarkets: null,
      competitorsPerApp: null,
      apiRequestsPerMinute: null,
      apiWritesPerMinute: null,
      apiRequestsPerDay: null,
      apiConcurrentRequests: null,
      mcpRequestsPerMinute: null,
      onDemand: null,
    });
  });

  it('sizes the chart capture allowance', () => {
    const daily = (limit: number) => ({ limit, windowSeconds: 86_400 });

    expect(PLAN_LIMITS.indie.onDemand?.chartCapture).toEqual(daily(30));
    expect(PLAN_LIMITS.ultimate.onDemand?.chartCapture).toEqual(daily(150));
    expect(PLAN_LIMITS.free.onDemand?.chartCapture).toEqual(daily(0));
    expect(PLAN_LIMITS.trial.onDemand?.chartCapture).toEqual(
      PLAN_LIMITS.indie.onDemand?.chartCapture,
    );
  });

  it('limits chart follows per plan', () => {
    expect(PLAN_LIMITS.indie.chartFollows).toBe(10);
    expect(PLAN_LIMITS.ultimate.chartFollows).toBe(50);
    expect(PLAN_LIMITS.free.chartFollows).toBe(0);
    expect(SELF_HOSTED_LIMITS.chartFollows).toBeNull();
    expect(QUOTA_RESOURCES).toContain('chartFollows');
  });

  it('leaves competitors per app uncapped on a self hosted instance', () => {
    expect(SELF_HOSTED_LIMITS.competitorsPerApp).toBeNull();
  });
});

describe('metered request budgets', () => {
  const READS_PER_PAGE_CHANGE = 14;
  const PAGE_CHANGES_PER_MINUTE = 20;
  const PEOPLE_BROWSING_TOGETHER = 2;
  const DASHBOARD_PARALLEL_REQUESTS = 5;
  const METERED_PLANS = ['trial', ...PAID_PLAN_NAMES] as const;

  it('lets two people browse the app at the same time', () => {
    for (const plan of METERED_PLANS) {
      expect(PLAN_LIMITS[plan].apiRequestsPerMinute).toBeGreaterThanOrEqual(
        READS_PER_PAGE_CHANGE *
          PAGE_CHANGES_PER_MINUTE *
          PEOPLE_BROWSING_TOGETHER,
      );
    }
  });

  it('admits every request one server render issues at once', () => {
    for (const plan of METERED_PLANS) {
      expect(PLAN_LIMITS[plan].apiConcurrentRequests).toBeGreaterThanOrEqual(
        DASHBOARD_PARALLEL_REQUESTS,
      );
    }
  });
});

describe('plan definitions', () => {
  it('prices the paid plans at two months free on the annual term', () => {
    for (const plan of PAID_PLAN_NAMES) {
      const { monthlyUsd, annualUsd } = PLANS[plan].prices;
      expect(annualUsd).toBe((monthlyUsd as number) * 10);
    }
  });

  it('leaves the unpaid plans unpriced', () => {
    expect(PLANS.free.prices).toEqual({ monthlyUsd: null, annualUsd: null });
    expect(PLANS.trial.prices).toEqual({ monthlyUsd: null, annualUsd: null });
  });

  it('names every plan it defines', () => {
    expect(PLAN_NAMES.map((plan) => PLANS[plan].name)).toEqual([...PLAN_NAMES]);
    expect(PLAN_NAMES.every((plan) => PLANS[plan].displayName.length > 0)).toBe(
      true,
    );
  });
});

describe('the monthly ai allowance', () => {
  it.each([
    ['free', 0],
    ['trial', 25],
    ['indie', 200],
    ['ultimate', 2_000],
  ] as const)('gives the %s plan %i ai calls a month', (plan, calls) => {
    expect(PLAN_LIMITS[plan].aiCallsPerMonth).toBe(calls);
  });

  it('leaves ai calls unlimited on a self hosted instance', () => {
    expect(SELF_HOSTED_LIMITS.aiCallsPerMonth).toBeNull();
  });

  it('keeps every trial limit but the ai allowance equal to indie', () => {
    expect({ ...PLAN_LIMITS.trial, aiCallsPerMonth: null }).toEqual({
      ...PLAN_LIMITS.indie,
      aiCallsPerMonth: null,
    });
  });

  it('grows the ai allowance with every step up', () => {
    const allowances = (['free', 'trial', 'indie', 'ultimate'] as const).map(
      (plan) => PLAN_LIMITS[plan].aiCallsPerMonth ?? Number.POSITIVE_INFINITY,
    );
    expect(
      allowances.every(
        (value, index) => index === 0 || value > allowances[index - 1],
      ),
    ).toBe(true);
  });
});

describe('trialingLimits', () => {
  it('caps only the ai allowance while trialing', () => {
    expect(trialingLimits(PLAN_LIMITS.ultimate)).toEqual({
      ...PLAN_LIMITS.ultimate,
      aiCallsPerMonth: TRIAL_AI_CALLS_PER_MONTH,
    });
  });

  it('keeps the legacy trial plan on the same allowance', () => {
    expect(PLAN_LIMITS.trial.aiCallsPerMonth).toBe(TRIAL_AI_CALLS_PER_MONTH);
  });

  it('keeps the trial fields optional', () => {
    expectTypeOf<AuthUser['trialAwaitsCheckout']>().toEqualTypeOf<
      boolean | undefined
    >();
    expectTypeOf<AuthUser['trialing']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<AccountPlan['trialing']>().toEqualTypeOf<
      boolean | undefined
    >();
    expectTypeOf<AccountPlan['trialOffer']>().toEqualTypeOf<
      TrialOffer | null | undefined
    >();
    expectTypeOf<AccountPlan['trialChargeFailed']>().toEqualTypeOf<
      boolean | undefined
    >();
    expectTypeOf<AccountPlan['billingInterval']>().toEqualTypeOf<
      BillingInterval | null | undefined
    >();
    expectTypeOf<CheckoutRequest['ui']>().toEqualTypeOf<
      CheckoutUi | undefined
    >();
    expectTypeOf<CheckoutRequest['theme']>().toEqualTypeOf<
      CheckoutTheme | undefined
    >();
    expectTypeOf<BillingSession['clientSecret']>().toEqualTypeOf<
      string | undefined
    >();
    expectTypeOf<BillingCatalog['publishableKey']>().toEqualTypeOf<
      string | undefined
    >();
  });

  it('reads a billing interval and nothing else', () => {
    expect(billingIntervalOf('month')).toBe('month');
    expect(billingIntervalOf('year')).toBe('year');
    expect(billingIntervalOf('day')).toBeNull();
    expect(billingIntervalOf(null)).toBeNull();
    expect(billingIntervalOf(undefined)).toBeNull();
  });

  it('names the price of a plan per interval', () => {
    expect(planPriceLabel('indie', 'month')).toBe('$10 per month');
    expect(planPriceLabel('indie', 'year')).toBe('$100 per year');
    expect(planPriceLabel('ultimate', 'month')).toBe('$99 per month');
  });

  it('states the renewal terms of a plan per interval', () => {
    expect(planRenewalTerms('indie', 'month')).toBe(
      '$10 per month plus any VAT or sales tax, renewing monthly until you cancel',
    );
    expect(planRenewalTerms('ultimate', 'year')).toBe(
      '$990 per year plus any VAT or sales tax, renewing yearly until you cancel',
    );
  });

  it('names the two checkout uis', () => {
    expect(CHECKOUT_UIS).toEqual(['hosted', 'embedded']);
  });

  it('names the two checkout themes', () => {
    expect(CHECKOUT_THEMES).toEqual(['light', 'dark']);
  });

  it('brands the checkout for each theme', () => {
    expect(Object.keys(CHECKOUT_BRAND).sort()).toEqual(['dark', 'light']);
    for (const theme of CHECKOUT_THEMES) {
      const brand = CHECKOUT_BRAND[theme];
      expect(brand.backgroundColor).toMatch(/^#[0-9a-f]{6}$/);
      expect(brand.buttonColor).toMatch(/^#[0-9a-f]{6}$/);
      expect(brand.borderStyle).toBe('rounded');
      expect(brand.fontFamily).toBe('inter');
      expect(brand.displayName).toBe(PRODUCT_NAME);
    }
  });

  it('places the confirmation page beside the upgrade page', () => {
    expect(CONFIRM_EMAIL_PATH).toBe('/confirm-email');
    expect(CONFIRM_EMAIL_PATH.startsWith('/')).toBe(
      UPGRADE_PATH.startsWith('/'),
    );
  });
});
