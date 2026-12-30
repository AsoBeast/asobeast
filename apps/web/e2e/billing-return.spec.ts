import { type Page } from "@playwright/test";
import {
  PLAN_LIMITS,
  type AccountPlan,
  type BillingReconcileReport,
} from "@asobeast/shared";
import { fulfillJson, seedPlan, seedSession } from "./plan-helpers.mts";
import { expect, test } from "./reporting.mts";
import { PAID_PLAN, TRIALING_PLAN, openBilling } from "./trial-plans.mts";
import { seedViewer, type Viewer } from "./viewer.mts";

const PORTAL_RETURN = "/settings?checkout=portal";

const ULTIMATE_PLAN: AccountPlan = {
  ...PAID_PLAN,
  plan: "ultimate",
  displayName: "Ultimate",
  upgradeTo: null,
  limits: PLAN_LIMITS.ultimate,
  usage: {
    apps: { used: 3, limit: PLAN_LIMITS.ultimate.apps },
    keywordMarkets: { used: 240, limit: PLAN_LIMITS.ultimate.keywordMarkets },
  },
};

const REPORT: BillingReconcileReport = {
  checked: 1,
  corrected: 1,
  orphanSubscriptions: [],
  unreconciled: [],
};

interface PortalVisit {
  before?: AccountPlan;
  after?: AccountPlan;
  viewer?: Viewer;
}

async function visitPortal(
  page: Page,
  { before = PAID_PLAN, after = before, viewer = "customer" }: PortalVisit,
): Promise<unknown[]> {
  await seedViewer(page.context(), viewer);
  await seedSession(page);
  await openBilling(page, before);
  const reconciles: unknown[] = [];
  await page.route("**/api/backend/auth/plan", (route) =>
    route.fulfill(fulfillJson(200, reconciles.length > 0 ? after : before)),
  );
  await page.route("**/api/backend/billing/reconcile", async (route) => {
    reconciles.push(route.request().postDataJSON());
    await seedPlan(page, after);
    await route.fulfill(fulfillJson(200, REPORT));
  });
  return reconciles;
}

const planPanel = (page: Page) => page.locator("section#plan");

const toasts = (page: Page) => page.locator("[data-sonner-toast]");

test.describe("a return from the billing portal", () => {
  test("shows the plan that was just paid for when the webhook is late", async ({
    page,
  }) => {
    const reconciles = await visitPortal(page, { after: ULTIMATE_PLAN });

    await page.goto(PORTAL_RETURN);

    await expect(planPanel(page)).toContainText("Ultimate");
    await expect(page).toHaveURL(/\/settings$/);
    expect(reconciles).toEqual([{}]);
    await expect(toasts(page)).toHaveCount(0);

    await page.reload();

    await expect(planPanel(page)).toContainText("Ultimate");
    expect(reconciles).toHaveLength(1);
  });

  test("says nothing when the plan did not change", async ({ page }) => {
    const reconciles = await visitPortal(page, {});

    await page.goto(PORTAL_RETURN);

    await expect(page).toHaveURL(/\/settings$/);
    await expect(planPanel(page)).toContainText("Indie");
    expect(reconciles).toHaveLength(1);
    await expect(toasts(page)).toHaveCount(0);
  });

  test("welcomes no new trial when a running one goes on", async ({ page }) => {
    await visitPortal(page, { before: TRIALING_PLAN, viewer: "trialing" });

    await page.goto(PORTAL_RETURN);

    await expect(page).toHaveURL(/\/settings$/);
    await expect(planPanel(page)).toContainText("Trial until");
    await expect(toasts(page)).toHaveCount(0);
  });

  test("keeps the query and the section of a configured return address", async ({
    page,
  }) => {
    await visitPortal(page, {});

    await page.goto("/settings?from=portal&checkout=portal#plan");

    await expect(page).toHaveURL(/\/settings\?from=portal#plan$/);
  });

  test("asks a signed out owner to sign in and keeps the way back", async ({
    page,
  }) => {
    await page.goto(PORTAL_RETURN);

    await expect(page).toHaveURL(
      `/login?next=${encodeURIComponent(PORTAL_RETURN)}`,
    );
  });
});
