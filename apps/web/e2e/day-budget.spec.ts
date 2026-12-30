import type { Page } from "@playwright/test";
import { DAY_BUDGET_SPENT_COOKIE } from "./fixtures.mts";
import { hydrated } from "./hydrated.mts";
import { fulfillJson } from "./plan-helpers.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import { API_TOKENS, API_TOKENS_COOKIE } from "./settings-fixtures.mts";
import { PAID_PLAN, openBilling } from "./trial-plans.mts";
import { seedViewer } from "./viewer.mts";
import { MEMBER_BILLING_TITLE } from "../src/lib/plan-choice";

const PORTAL_URL = "http://localhost:4100/stripe-portal";
const REFUSED_CARDS = [
  "Delivery could not be loaded",
  "Webhooks could not be loaded",
  "Email alerts could not be loaded",
];

const refusal = (page: Page, title: string) =>
  page.getByRole("alert").filter({ hasText: title });

test.beforeEach(async ({ page, context }) => {
  await seedCookies(context, { [DAY_BUDGET_SPENT_COOKIE]: "1" });
  await openBilling(page, PAID_PLAN);
  await page.route("**/api/backend/billing/portal", (route) =>
    route.fulfill(fulfillJson(200, { url: PORTAL_URL })),
  );
});

test("an owner out of daily requests reaches the billing portal from the refused dashboard", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await page.goto("/");
  await expect(
    refusal(page, "Your plan's request budget is spent"),
  ).toBeVisible();

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Settings" })
    .click();
  const plan = page.getByRole("region", { name: "Plan" });
  const manage = plan.getByRole("button", { name: "Manage billing" });
  await (await hydrated(manage)).click();

  await page.waitForURL(PORTAL_URL);
});

test("settings keeps the plan card and names each card the day refused", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await page.goto("/settings");

  for (const title of REFUSED_CARDS) {
    await expect(refusal(page, title)).toContainText("in 9 hours");
  }
  const plan = page.getByRole("region", { name: "Plan" });
  await expect(
    plan.getByRole("button", { name: "Manage billing" }),
  ).toBeVisible();
  await expect(plan.getByRole("link", { name: "Upgrade plan" })).toBeVisible();
  await expect(page.getByText("Settings could not be loaded")).toHaveCount(0);
});

for (const title of REFUSED_CARDS) {
  test(`trying again after "${title}" never moves focus to another card`, async ({
    page,
    context,
  }) => {
    await seedViewer(context, "customer");
    await page.goto("/settings");
    const retry = refusal(page, title).getByRole("button", {
      name: "Try again",
    });
    await (await hydrated(retry)).focus();
    const refused = page.waitForResponse(
      (response) =>
        response.url().includes("/api/backend/") && response.status() === 429,
    );

    await page.keyboard.press("Enter");
    await refused;

    await expect(refusal(page, title)).toBeVisible();
    for (const other of REFUSED_CARDS.filter((each) => each !== title)) {
      await expect(
        refusal(page, other).getByRole("button", { name: "Try again" }),
      ).not.toBeFocused();
    }
    await expect(page.locator("body")).not.toBeFocused();
  });
}

test("an operator keeps the plan card and gets the refused capacity card back", async ({
  page,
  context,
}) => {
  await page.goto("/settings");
  const capacity = refusal(page, "Capacity could not be loaded");
  await expect(capacity).toContainText("in 9 hours");
  await expect(
    page
      .getByRole("region", { name: "Plan" })
      .getByRole("button", { name: "Manage billing" }),
  ).toBeVisible();
  const retry = await hydrated(
    capacity.getByRole("button", { name: "Try again" }),
  );

  await context.clearCookies({ name: DAY_BUDGET_SPENT_COOKIE });
  await retry.click();

  await expect(
    page.getByRole("heading", { name: "Daily request budget" }),
  ).toBeVisible();
  await expect(capacity).toHaveCount(0);
});

test("settings loads the refused cards once the day allows them again", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await page.goto("/settings");
  const webhooks = refusal(page, "Webhooks could not be loaded");
  const retry = await hydrated(
    webhooks.getByRole("button", { name: "Try again" }),
  );

  await context.clearCookies({ name: DAY_BUDGET_SPENT_COOKIE });
  await retry.click();

  for (const title of REFUSED_CARDS) {
    await expect(refusal(page, title)).toHaveCount(0);
  }
  await expect(
    page.getByRole("button", { name: "Add webhook" }).first(),
  ).toBeVisible();
});

test("an owner out of daily requests can change the plan on the upgrade page", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await page.goto("/upgrade?plan=ultimate");

  const change = page.getByRole("button", {
    name: "Change in the billing portal",
  });
  await (await hydrated(change)).click();

  await page.waitForURL(PORTAL_URL);
});

test("a viewer out of daily requests signs out from the refused dashboard", async ({
  page,
  context,
}) => {
  await seedViewer(context, "member");
  await page.goto("/");
  await expect(
    refusal(page, "Your plan's request budget is spent"),
  ).toBeVisible();

  await (
    await hydrated(page.getByRole("button", { name: "Account menu" }))
  ).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();

  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("an owner out of daily requests revokes a token on integrations", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await seedCookies(context, { [API_TOKENS_COOKIE]: "many" });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Integrations" })
    .click();
  await expect(
    refusal(page, "Store connections could not be loaded"),
  ).toContainText("in 9 hours");
  const [leaked] = API_TOKENS;

  await (
    await hydrated(page.getByRole("button", { name: `Revoke ${leaked.name}` }))
  ).click();
  const revoked = page.waitForRequest(
    (request) =>
      request.method() === "DELETE" &&
      request.url().endsWith(`/auth/tokens/${leaked.id}`),
  );
  await page.getByRole("button", { name: "Revoke", exact: true }).click();

  await revoked;
  await expect(page.getByText("Token revoked")).toBeVisible();
});

test("the refused store connections come back without a reload", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await page.goto("/integrations");
  const connections = refusal(page, "Store connections could not be loaded");
  const retry = await hydrated(
    connections.getByRole("button", { name: "Try again" }),
  );

  await context.clearCookies({ name: DAY_BUDGET_SPENT_COOKIE });
  await retry.click();

  await expect(connections).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Store connections" }),
  ).toContainText("App Store Connect");
});

test("a viewer out of daily requests changes the password from the refused dashboard", async ({
  page,
  context,
}) => {
  await seedViewer(context, "member");
  await page.goto("/");
  await (
    await hydrated(page.getByRole("button", { name: "Account menu" }))
  ).click();
  await page.getByRole("menuitem", { name: "Change password" }).click();
  await page.getByLabel("Current password").fill("the current password");
  await page.getByLabel("New password").fill("the password after it");
  await page.getByRole("button", { name: "Change password" }).click();

  await expect(page.getByText(/^Password changed\./)).toBeVisible();
});

test("an owner out of daily requests removes a member", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await page.goto("/settings");
  const team = page.getByRole("region", { name: "Team" });

  await (
    await hydrated(team.getByRole("button", { name: /^Remove / }).first())
  ).click();

  await expect(page.getByText("Member removed")).toBeVisible();
});

test("a member out of daily requests is told who can change the plan", async ({
  page,
  context,
}) => {
  await seedViewer(context, "member");
  await page.goto("/upgrade");

  await expect(page.getByText(MEMBER_BILLING_TITLE)).toBeVisible();
});
