import { type Page } from "@playwright/test";
import {
  PLAN_LIMITS,
  type AccountPlan,
  type BillingReconcileReport,
} from "@asobeast/shared";
import { PLAN_FOLLOWS, PLAN_NOT_CHECKED } from "../src/lib/plan-choice";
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
    const reconciles = await visitPortal(page, {});

    await page.goto(
      "/settings?from=portal&session_id=own&checkout=portal#plan",
    );

    await expect(page).toHaveURL(/\/settings\?from=portal#plan$/);
    expect(reconciles).toEqual([{}]);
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

test.describe("a billing portal return stripe cannot answer", () => {
  test("says that a payment is safe and checks again on the next load", async ({
    page,
  }) => {
    const reconciles = await visitPortal(page, { after: ULTIMATE_PLAN });
    let refusals = 0;
    await page.route(
      "**/api/backend/billing/reconcile",
      async (route) => {
        refusals += 1;
        await route.fulfill(
          fulfillJson(503, {
            statusCode: 503,
            error: "Service Unavailable",
            message: "Stripe could not be reached",
            path: "/billing/reconcile",
            timestamp: new Date().toISOString(),
          }),
        );
      },
      { times: 1 },
    );

    await page.goto(PORTAL_RETURN);

    const notice = toasts(page).filter({ hasText: PLAN_NOT_CHECKED });
    await expect(notice).toContainText(PLAN_FOLLOWS);
    await expect(planPanel(page)).toContainText("Indie");
    await expect(page).toHaveURL(/\/settings\?checkout=portal$/);
    expect(refusals).toBe(1);
    expect(reconciles).toHaveLength(0);

    await page.reload();

    await expect(planPanel(page)).toContainText("Ultimate");
    await expect(page).toHaveURL(/\/settings$/);
    expect(reconciles).toHaveLength(1);
    await expect(toasts(page)).toHaveCount(0);
  });

  test("keeps the notice until the owner dismisses it when the connection breaks", async ({
    page,
  }) => {
    await visitPortal(page, {});
    let attempts = 0;
    await page.route("**/api/backend/billing/reconcile", (route) => {
      attempts += 1;
      return route.abort("internetdisconnected");
    });
    await page.clock.install();

    await page.goto(PORTAL_RETURN);

    const notice = toasts(page).filter({ hasText: PLAN_NOT_CHECKED });
    await expect(notice).toBeVisible();
    await page.clock.fastForward("01:00");
    await expect(notice).toBeVisible();

    await notice.getByRole("button", { name: "Dismiss" }).click();

    await expect(notice).toHaveCount(0);
    expect(attempts).toBe(1);
  });

  test("says nothing to a member, who has no billing to check", async ({
    page,
  }) => {
    await visitPortal(page, { viewer: "member" });
    await page.route("**/api/backend/billing/reconcile", (route) =>
      route.fulfill(
        fulfillJson(403, {
          statusCode: 403,
          error: "Forbidden",
          message: "Only the workspace owner can do this.",
          path: "/billing/reconcile",
          timestamp: new Date().toISOString(),
        }),
      ),
    );

    await page.goto(PORTAL_RETURN);

    await expect(page).toHaveURL(/\/settings$/);
    await expect(toasts(page)).toHaveCount(0);
  });
});
