import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { COMPETITOR_MOVES_STATE_COOKIE } from "./competitor-moves.mts";
import { APP_RIVAL_ID } from "./fixtures.mts";
import { MOCK_API_URL } from "./localizations.mts";
import { settled } from "./page-errors.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const TITLE = "Competitors since yesterday";

const movesCard = (page: Page) =>
  page
    .locator("[data-slot=card]")
    .filter({ has: page.getByRole("heading", { name: TITLE, exact: true }) });

const rows = (page: Page) => movesCard(page).getByRole("listitem");

const row = (page: Page, text: string) =>
  rows(page).filter({ hasText: text }).getByRole("link");

const ALL_ROWS = [
  "Gone Timer is no longer in the store",
  "Rival Focus shipped version 2.1.0",
  "Rival Focus gained 160 ratings in a day, about 8 times its usual 20",
  "Rival Focus passed you for deep work timer in United States, now 8 and you 11",
  "Rival Focus entered the top 10 for minutnik skupienia in Poland, >200 → 6",
  "Rival Focus left the top 10 for study timer in United States, 7 → No apps",
];

test("lists what competitors did since yesterday", async ({ page }) => {
  await page.goto("/apps/app-1");

  await expect(rows(page)).toContainText(ALL_ROWS);
  await expect(rows(page).first()).toContainText("Yesterday");
  await expect(rows(page).nth(1)).toContainText("Today");
  await expect(movesCard(page)).toContainText("6 moves");
  await expect(movesCard(page)).toContainText(
    "Keyword moves compare each check with the ones before it",
  );
  await expect(movesCard(page)).not.toContainText("yesterday's and today's");
  await expect(movesCard(page)).toContainText("Days in UTC");
  await expect(
    row(page, "shipped version").getByText("Release:", { exact: true }),
  ).toBeAttached();
  await expect(row(page, "left the top 10")).toHaveAttribute(
    "title",
    "The store lists no apps for this search",
  );
  await expect(row(page, "left the top 10")).toHaveAccessibleName(
    /No apps \(the store lists no apps for this search\)$/,
  );
  await expect(row(page, "entered the top 10")).not.toHaveAttribute("title");
});

test("links each move to where it is explained", async ({ page }) => {
  await page.goto("/apps/app-1");

  await expect(row(page, "no longer in the store")).toHaveAttribute(
    "href",
    "/apps/comp-gone",
  );
  await expect(row(page, "shipped version")).toHaveAttribute(
    "href",
    "/apps/comp-1/changes",
  );
  await expect(row(page, "ratings in a day")).toHaveAttribute(
    "href",
    "/apps/comp-1?visView=rating",
  );
  await expect(row(page, "passed you")).toHaveAttribute(
    "href",
    "/apps/app-1/competitors?country=us&keyword=kw-deep-work",
  );
  await expect(row(page, "entered the top 10")).toHaveAttribute(
    "href",
    "/apps/app-1/competitors?country=pl&keyword=kw-pl-history",
  );
});

test("keeps the home facts and that market's keywords under a market", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/competitors/since-yesterday")) {
      asked.push(request.url());
    }
  });
  await page.goto("/apps/app-1");
  await expect(rows(page)).toHaveCount(6);

  await page.getByRole("combobox", { name: "Market" }).click();
  await page.getByRole("option", { name: "PL · Poland" }).click();

  await expect(page).toHaveURL(/market=pl/);
  await expect(rows(page)).toContainText([
    "Gone Timer is no longer in the store",
    "Rival Focus shipped version 2.1.0",
    "Rival Focus gained 160 ratings in a day",
    "Rival Focus entered the top 10 for minutnik skupienia in Poland",
  ]);
  await expect(rows(page)).toHaveCount(4);
  await expect(movesCard(page)).toContainText("4 moves");
  expect(asked.filter((url) => url.includes("country="))).toEqual([]);
});

test("leaves the card out when nothing happened", async ({ page, context }) => {
  await seedCookies(context, { [COMPETITOR_MOVES_STATE_COOKIE]: "quiet" });
  await page.goto("/apps/app-1");

  await expect(
    page.getByRole("heading", { name: "Keyword movers" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: TITLE })).toHaveCount(0);
});

test("says when the read failed and reads again", async ({ page, context }) => {
  await seedCookies(context, { [COMPETITOR_MOVES_STATE_COOKIE]: "fail" });
  await page.goto("/apps/app-1");

  const card = movesCard(page);
  await expect(
    card.getByText("Could not load what your competitors did since yesterday."),
  ).toBeVisible({ timeout: 15_000 });

  await context.clearCookies({ name: COMPETITOR_MOVES_STATE_COOKIE });
  await card.getByRole("button", { name: "Retry" }).click();

  await expect(rows(page)).toHaveCount(6);
});

test("keeps focus off the page body when a retry finds nothing", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [COMPETITOR_MOVES_STATE_COOKIE]: "fail" });
  await page.goto("/apps/app-1");
  const retry = movesCard(page).getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible({ timeout: 15_000 });

  await seedCookies(context, { [COMPETITOR_MOVES_STATE_COOKIE]: "quiet" });
  await retry.focus();
  await retry.press("Enter");

  await expect(page.getByRole("heading", { name: TITLE })).toHaveCount(0);
  await expect(page.locator("main")).toBeFocused();
});

test("shows eight moves and the rest on request", async ({ page, context }) => {
  await seedCookies(context, { [COMPETITOR_MOVES_STATE_COOKIE]: "many" });
  await page.goto("/apps/app-1");

  await expect(rows(page)).toHaveCount(8);
  await expect(movesCard(page)).toContainText("11 moves");
  const toggle = movesCard(page).getByRole("button", { name: "Show all 11" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await toggle.click();

  await expect(rows(page)).toHaveCount(11);
  const fewer = movesCard(page).getByRole("button", { name: "Show fewer" });
  await expect(fewer).toHaveAttribute("aria-expanded", "true");
  await expect(fewer).toBeFocused();

  await fewer.press("Enter");

  await expect(rows(page)).toHaveCount(8);
  await expect(toggle).toBeFocused();
});

test("leaves the card off a competitor's overview", async ({
  page,
  context,
  request,
}) => {
  const token = randomUUID();
  await seedCookies(context, { e2e_request_log: token });
  await page.goto(`/apps/${APP_RIVAL_ID}`);
  await page.waitForLoadState("networkidle");

  await expect(
    page.getByRole("heading", { name: "Metadata coverage" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: TITLE })).toHaveCount(0);
  const logged = (await (
    await request.get(`${MOCK_API_URL}/__log/moves-requests/${token}`)
  ).json()) as { count: number };
  expect(logged.count).toBe(0);
});

test("hydrates without errors", async ({ page }) => {
  const errors = await settled(page, "/apps/app-1");

  await expect(rows(page)).toHaveCount(6);
  expect(errors).toEqual([]);
});
