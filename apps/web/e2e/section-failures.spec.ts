import { STATUS_CODES } from "node:http";
import type { Page } from "@playwright/test";
import type { ApiErrorEnvelope } from "@asobeast/shared";
import { BUSY_SUMMARY_COOKIE } from "./fixtures.mts";
import { holdRequest } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { layoutBox } from "./layout-box.mts";
import { fulfillJson } from "./plan-helpers.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import { seedChecklist } from "./workspace-checklist.mts";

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
const SLOW_NOTE = "Still loading. This is taking longer than usual.";
const NAMED_WAIT_SECONDS = 12;
const BUSY_NOTE = `The server is busy. Trying again in about ${NAMED_WAIT_SECONDS} seconds.`;

const sectionError = (page: Page, title: string) =>
  page.getByRole("alert").filter({ hasText: title });

const tile = (page: Page, label: string) =>
  page.locator('[data-slot="stat-tile"]').filter({ hasText: label });

const note = (page: Page, text: string) =>
  page.getByRole("status").filter({ hasText: text });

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

test("a market that failed is read again when the viewer returns to it", async ({
  page,
}) => {
  const summary = await failReads(page, SUMMARY_PATH, ofPoland);
  await page.goto(OVERVIEW);
  await chooseMarket(page, "PL · Poland");
  await expect(
    sectionError(page, "Keyword movers could not be loaded"),
  ).toBeVisible();
  await chooseMarket(page, "All markets");
  await expect(tile(page, "Visibility")).toContainText("62");

  summary.recover();
  await chooseMarket(page, "PL · Poland");

  await expect(tile(page, "Visibility")).toContainText("19");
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

test("a busy server is named while the page waits and the read then arrives", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_SUMMARY_COOKIE]: String(NAMED_WAIT_SECONDS),
  });
  await page.goto(OVERVIEW);

  await expect(note(page, BUSY_NOTE)).toBeVisible();
  await expectOtherSections(page);
  await context.clearCookies({ name: BUSY_SUMMARY_COOKIE });

  await expect(tile(page, "Visibility")).toContainText("62", {
    timeout: 20_000,
  });
  await expect(note(page, BUSY_NOTE)).toHaveCount(0);
});

test("a server that stays busy explains itself in each section", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [BUSY_SUMMARY_COOKIE]: "1" });
  await page.goto(OVERVIEW);

  for (const title of SUMMARY_SECTIONS) {
    await expect(sectionError(page, title)).toContainText(
      "The server is busy right now. Your data is safe.",
    );
  }
  await expectOtherSections(page);
});

test("a read that takes long says so and stops saying it once it lands", async ({
  page,
}) => {
  await page.goto(OVERVIEW);
  await page.waitForLoadState("networkidle");
  const held = await holdRequest(page, /\/summary\?country=pl/, "GET");
  await chooseMarket(page, "PL · Poland");

  await expect(note(page, SLOW_NOTE)).toHaveCount(0);
  await expect(note(page, SLOW_NOTE)).toBeVisible({ timeout: 15_000 });
  held.release();

  await expect(tile(page, "Visibility")).toContainText("19");
  await expect(note(page, SLOW_NOTE)).toHaveCount(0);
});

test("the waiting note sits clear of the setup checklist on a phone", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await seedChecklist(context, "fresh");
  await seedCookies(context, {
    [BUSY_SUMMARY_COOKIE]: String(NAMED_WAIT_SECONDS),
  });
  await page.goto(OVERVIEW);
  const checklist = page.locator('[data-slot="checklist-pill"]');
  await expect(checklist).toBeVisible();

  const waiting = note(page, BUSY_NOTE);
  await expect(waiting).toBeVisible();
  const [upper, lower] = [await layoutBox(waiting), await layoutBox(checklist)];
  expect(lower.y - (upper.y + upper.height)).toBeGreaterThanOrEqual(0);
});

test("try again that meets the same failure keeps the error in its section", async ({
  page,
}) => {
  await failReads(page, SUMMARY_PATH, ofPoland);
  await page.goto(OVERVIEW);
  await chooseMarket(page, "PL · Poland");
  const coverage = sectionError(page, "Metadata coverage could not be loaded");
  const retried = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === SUMMARY_PATH &&
      ofPoland(new URL(response.url()).searchParams),
  );
  await (
    await hydrated(coverage.getByRole("button", { name: "Try again" }))
  ).click();
  await retried;

  for (const title of SUMMARY_SECTIONS) {
    await expect(sectionError(page, title)).toBeVisible();
  }
  await expectOtherSections(page);
});
