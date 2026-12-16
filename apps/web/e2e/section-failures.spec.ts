import { STATUS_CODES } from "node:http";
import type { Page } from "@playwright/test";
import type { ApiErrorEnvelope } from "@asobeast/shared";
import { hydrated } from "./hydrated.mts";
import { fulfillJson } from "./plan-helpers.mts";
import { expect, test } from "./session.mts";

const OVERVIEW = "/apps/app-1";
const SUMMARY_PATH = "/api/backend/apps/app-1/summary";
const VISIBILITY_PATH = "/api/backend/apps/app-1/visibility-history";
const SUMMARY_SECTIONS = [
  "The key figures could not be loaded",
  "Keyword movers could not be loaded",
  "Metadata coverage could not be loaded",
];
const CHART_ERROR = "This chart could not be loaded";
const PAGE_ERROR = "This app could not be loaded";

const sectionError = (page: Page, title: string) =>
  page.getByRole("alert").filter({ hasText: title });

const tile = (page: Page, label: string) =>
  page.locator('[data-slot="stat-tile"]').filter({ hasText: label });

async function chooseMarket(page: Page, name: string): Promise<void> {
  const market = page.getByRole("combobox", { name: "Market" });
  await (await hydrated(market)).click();
  await page.getByRole("option", { name }).click();
}

function failure(statusCode: number, path: string): ApiErrorEnvelope {
  return {
    statusCode,
    error: STATUS_CODES[statusCode] ?? "Error",
    message: "The read failed.",
    path,
    timestamp: "2026-12-16T12:00:00.000Z",
  };
}

async function failReads(
  page: Page,
  path: string,
  matches: (query: URLSearchParams) => boolean,
  statusCode = 500,
): Promise<{ recover: () => void }> {
  let failing = true;
  await page.route(
    (url) => url.pathname === path && matches(url.searchParams),
    (route) =>
      failing
        ? route.fulfill(fulfillJson(statusCode, failure(statusCode, path)))
        : route.fallback(),
  );
  return { recover: () => (failing = false) };
}

const ofPoland = (query: URLSearchParams) => query.get("country") === "pl";

async function expectOtherSections(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: "Do next" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^Category ranks/ }),
  ).toBeVisible();
  await expect(page.getByText(PAGE_ERROR)).toHaveCount(0);
}

test("a summary that fails leaves the rest of the overview in place", async ({
  page,
}) => {
  await failReads(page, SUMMARY_PATH, ofPoland);
  await page.goto(OVERVIEW);
  await chooseMarket(page, "PL · Poland");

  for (const title of SUMMARY_SECTIONS) {
    await expect(sectionError(page, title)).toBeVisible();
  }
  await expectOtherSections(page);
});

test("one try again brings back every section that shares the read", async ({
  page,
}) => {
  const summary = await failReads(page, SUMMARY_PATH, ofPoland);
  await page.goto(OVERVIEW);
  await chooseMarket(page, "PL · Poland");
  const movers = sectionError(page, "Keyword movers could not be loaded");
  await expect(movers).toBeVisible();

  summary.recover();
  const reads: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === SUMMARY_PATH && ofPoland(url.searchParams)) {
      reads.push(url.href);
    }
  });
  const retry = movers.getByRole("button", { name: "Try again" });
  await (await hydrated(retry)).focus();
  await page.keyboard.press("Enter");

  await expect(tile(page, "Visibility")).toContainText("19");
  for (const title of SUMMARY_SECTIONS) {
    await expect(sectionError(page, title)).toHaveCount(0);
  }
  expect(reads).toHaveLength(1);
  await expect(page.locator("body")).not.toBeFocused();
});

test("another market reads a section that failed for the first one", async ({
  page,
}) => {
  await failReads(page, SUMMARY_PATH, ofPoland);
  await page.goto(OVERVIEW);
  await chooseMarket(page, "PL · Poland");
  await expect(
    sectionError(page, "Keyword movers could not be loaded"),
  ).toBeVisible();

  await chooseMarket(page, "All markets");

  await expect(tile(page, "Visibility")).toContainText("62");
  for (const title of SUMMARY_SECTIONS) {
    await expect(sectionError(page, title)).toHaveCount(0);
  }
});

test("a chart that fails keeps the figures above it and follows the range", async ({
  page,
}) => {
  await page.goto(OVERVIEW);
  await page.waitForLoadState("networkidle");
  await failReads(page, VISIBILITY_PATH, () => true);
  const pulse = page
    .locator('[data-slot="card"]')
    .filter({ has: page.locator('[data-slot="stat-tile"]') })
    .first();
  await (await hydrated(pulse.getByRole("tab", { name: "90d" }))).click();

  await expect(sectionError(page, CHART_ERROR)).toBeVisible();
  await expect(tile(page, "Visibility")).toContainText("62");

  await pulse.getByRole("tab", { name: "30d" }).click();

  await expect(sectionError(page, CHART_ERROR)).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Search visibility over time" }),
  ).toBeVisible();
});
