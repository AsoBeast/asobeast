import type { Page } from "@playwright/test";
import { APP_RIVAL_ID } from "./fixtures.mts";
import { settled } from "./page-errors.mts";
import { expect, test } from "./session.mts";
import {
  AGREEMENT_MISSING,
  STORE_CONNECT_OFF_COOKIE,
  STORE_CONNECTION_COOKIE,
} from "./store-connections.mts";
import { seedViewer } from "./viewer.mts";

const card = (page: Page, label: string) =>
  page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(label, { exact: true }) });

const funnelCard = (page: Page) =>
  page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(/^Store funnel/) });

const tile = (page: Page, scope: string, label: string) =>
  card(page, `Store funnel · ${scope}`)
    .locator('[data-slot="stat-tile"]')
    .filter({ hasText: label });

test("shows the store funnel of every market with its trend chips", async ({
  page,
}) => {
  await page.goto("/apps/app-1");

  const funnel = card(page, "Store funnel · All markets");
  await expect(tile(page, "All markets", "Impressions")).toContainText(
    "12,345",
  );
  await expect(tile(page, "All markets", "Conversion")).toContainText("3.1%");
  await expect(tile(page, "All markets", "Get taps")).toContainText("+18% 7d");
  await expect(tile(page, "All markets", "Get taps")).toContainText("+18% 28d");
  await expect(funnel).toContainText(
    "Search: 62% of impressions. Browse: 21%.",
  );
  await expect(funnel).toContainText("Last 28 complete days through");
});

test("follows the market switcher", async ({ page }) => {
  await page.goto("/apps/app-1");
  const request = page.waitForRequest(/\/apps\/app-1\/funnel\?.*country=pl/);

  await page.getByRole("combobox", { name: "Market" }).click();
  await page.getByRole("option", { name: "PL · Poland" }).click();

  await request;
  await expect(page).toHaveURL(/market=pl/);
  await expect(tile(page, "PL", "Impressions")).toContainText("2,100");
});

test("names a spike day and marks it on the line of its figure", async ({
  page,
}) => {
  await page.goto("/apps/app-1");

  const impressions = tile(page, "All markets", "Impressions");
  await expect(funnelCard(page)).toContainText(
    "Browse impressions peaked at 18,612 on Oct 9, usually almost none.",
  );
  await expect(
    impressions.getByRole("img", { name: /with a spike on Oct 9: / }),
  ).toBeVisible();
  await expect(impressions.locator("circle")).toHaveCount(1);
  await expect(
    tile(page, "All markets", "Get taps").locator("circle"),
  ).toHaveCount(0);
});

test("marks nothing in a market without a spike", async ({ page }) => {
  const judged = page.waitForResponse(/\/funnel\/spikes\?.*country=pl/);
  await page.goto("/apps/app-1?market=pl");
  await judged;

  const impressions = tile(page, "PL", "Impressions");
  await expect(impressions.getByRole("img")).toHaveAccessibleName(
    /^Impressions, last 28 complete days: /,
  );
  await expect(impressions.locator("circle")).toHaveCount(0);
  await expect(funnelCard(page)).not.toContainText("peaked at");
});

test("keeps the card while the spikes cannot be read", async ({ page }) => {
  await page.route(/\/funnel\/spikes/, (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  const failed = page.waitForResponse(/\/funnel\/spikes/);
  const errors = await settled(page, "/apps/app-1");
  await failed;

  await expect(tile(page, "All markets", "Impressions")).toContainText(
    "12,345",
  );
  await expect(funnelCard(page)).not.toContainText("peaked at");
  expect(errors).toEqual([]);
});

test("sends an owner without a connection to integrations", async ({
  page,
}) => {
  await page.goto("/apps/app-2");

  const funnel = funnelCard(page);
  await expect(funnel).toContainText(
    "Connect App Store Connect to see impressions and conversion here.",
  );
  await expect(
    funnel.getByRole("link", { name: "Connect in Integrations" }),
  ).toHaveAttribute("href", "/integrations#store-connections");
});

test("sends the owner to integrations when the store refused the key", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      name: STORE_CONNECTION_COOKIE,
      value: "rejected",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.goto("/apps/app-2");

  const funnel = funnelCard(page);
  await expect(funnel).toContainText(
    "App Store Connect refused the connected key.",
  );
  await expect(funnel).not.toContainText("belongs to the key's team");
  await expect(
    funnel.getByRole("link", { name: "Verify in Integrations" }),
  ).toHaveAttribute("href", "/integrations#store-connections");
});

test("names the reason apple gave for refusing the key", async ({ page }) => {
  await page.context().addCookies([
    {
      name: STORE_CONNECTION_COOKIE,
      value: "agreement",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.goto("/apps/app-2");

  const funnel = funnelCard(page);
  await expect(funnel).toContainText(
    "App Store Connect refused the connected key.",
  );
  await expect(funnel).toContainText(AGREEMENT_MISSING);
  await expect(
    funnel.getByRole("link", { name: "Verify in Integrations" }),
  ).toHaveAttribute("href", "/integrations#store-connections");
});

test("names why a connected key reports nothing for this app", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      name: STORE_CONNECTION_COOKIE,
      value: "active",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.goto("/apps/app-2");

  const funnel = funnelCard(page);
  await expect(funnel).toContainText(
    "App Store Connect reports nothing for this app yet: Not in this team.",
  );
  await expect(funnel).not.toContainText("Connect App Store Connect to see");
});

test("tells a member who can connect", async ({ page }) => {
  await seedViewer(page.context(), "member");
  await page.goto("/apps/app-2");

  const funnel = funnelCard(page);
  await expect(funnel).toContainText(
    "Ask the workspace owner to connect App Store Connect.",
  );
  await expect(funnel.getByRole("link")).toHaveCount(0);
});

test("says the newest days may still grow while the windows fill", async ({
  page,
}) => {
  await page.goto("/apps/app-long");

  const funnel = funnelCard(page);
  await expect(funnel).toContainText("640");
  await expect(funnel).toContainText("no 7d data");
  await expect(funnel).toContainText(
    "Apple finishes a day within three days; the newest days may still grow.",
  );
});

test("shows the google play funnel with visitors, acquisitions and conversion", async ({
  page,
}) => {
  await page.goto("/apps/app-gp");

  const funnel = card(page, "Store funnel");
  const tiles = funnel.locator('[data-slot="stat-tile"]');
  await expect(funnel).toContainText("Google Play Console");
  await expect(tiles).toHaveCount(3);
  await expect(
    tiles.filter({ hasText: "Store listing visitors" }),
  ).toContainText("2,240");
  await expect(tiles.filter({ hasText: "Acquisitions" })).toContainText("112");
  await expect(tiles.filter({ hasText: "Conversion" })).toContainText("5.0%");
  await expect(funnel).not.toContainText("Impressions");
  await expect(funnel).toContainText("Search: 65% of store listing visitors.");

  await funnel.getByRole("button", { name: "About the store funnel" }).click();
  await expect(
    page.getByRole("dialog", { name: "Store funnel" }),
  ).toContainText("store performance files");
  await expect(
    page.getByRole("dialog", { name: "Store funnel" }),
  ).toContainText("July 10, 2026");
});

test("shows no store funnel while store connections are off", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      name: STORE_CONNECT_OFF_COOKIE,
      value: "1",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.goto("/apps/app-1");

  await expect(
    page.getByRole("heading", { name: "Search visibility", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Visibility/ })).toBeVisible();
  await expect(page.getByText(/^Store funnel/)).toHaveCount(0);
});

test("shows no store funnel on a competitor's overview", async ({ page }) => {
  await page.goto(`/apps/${APP_RIVAL_ID}`);

  await expect(
    page.getByRole("heading", { name: "Metadata coverage" }),
  ).toBeVisible();
  await expect(page.getByText(/^Store funnel/)).toHaveCount(0);
});

test("explains where the numbers come from", async ({ page }) => {
  await page.goto("/apps/app-1");

  await card(page, "Store funnel · All markets")
    .getByRole("button", { name: "About the store funnel" })
    .click();

  const help = page.getByRole("dialog", { name: "Store funnel" });
  await expect(help).toContainText("App Store Discovery and Engagement report");
  await expect(
    help.getByRole("link", { name: "Read how the numbers are read" }),
  ).toHaveAttribute("href", "https://docs.asobeast.com/guides/store-funnel");
});

test("renders the funnel in the server response without a refetch", async ({
  page,
}) => {
  const refetched: string[] = [];
  page.on("request", (request) => {
    if (/\/apps\/app-1\/funnel\?/.test(request.url())) {
      refetched.push(request.url());
    }
  });

  const errors = await settled(page, "/apps/app-1?market=pl");

  await expect(tile(page, "PL", "Impressions")).toContainText("2,100");
  expect(refetched).toEqual([]);
  expect(errors).toEqual([]);
});
