import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import type { Page } from "@playwright/test";
import { MISSED_TURNS_COOKIE } from "./fixtures.mts";
import { BUSY_LINE } from "./busy-answer.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const APP = "/apps/app-1";
const MISSED_TURNS = 3;
const ALL_TURNS_MS = 20_000;
const LONG_FIRST_LIST_MS = 13_000;

const failures = (page: Page) =>
  page.getByRole("main").getByText(/could not be loaded|Could not load/);

const region = (page: Page, name: string | RegExp) =>
  page.getByRole("region", { name });

test.beforeEach(async ({ context }) => {
  await seedCookies(context, {
    [MISSED_TURNS_COOKIE]: `${randomUUID()}:${MISSED_TURNS}`,
  });
});

test("the overview fills in by itself while its reads wait for their turn", async ({
  page,
}) => {
  await page.goto(APP);

  await expect(
    page.getByRole("status").filter({ hasText: BUSY_LINE }),
  ).toBeVisible();
  const loaded = expect.configure({ timeout: ALL_TURNS_MS });
  await loaded(
    region(page, "Gaps against your competitors").getByRole("paragraph"),
  ).toBeVisible();
  await loaded(region(page, "Search visibility over time")).toBeVisible();
  await loaded(
    page.getByRole("list", { name: "Closest to the top 10" }),
  ).toBeVisible();
  await expect(
    page.locator('[data-slot="stat-tile"]').filter({ hasText: "Visibility" }),
  ).toContainText("62");
  await expect(failures(page)).toHaveCount(0);
});

test("the full report fills in by itself and can then be printed", async ({
  page,
}) => {
  await page.goto(`${APP}/report`);
  const print = page.getByRole("button", { name: "Print report" });
  await expect(print).toHaveAttribute("aria-disabled", "true");

  await expect(print).not.toHaveAttribute("aria-disabled", "true", {
    timeout: ALL_TURNS_MS,
  });
  await expect(failures(page)).toHaveCount(0);
  await expect(
    region(page, "Summary").getByRole("img", { name: /^ASO score 74/ }),
  ).toBeVisible();
});

test("a report section waits for its last list as long as for its first", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [MISSED_TURNS_COOKIE]: `${randomUUID()}:1`,
  });
  await page.route("**/api/backend/apps/app-1/keywords?*", async (route) => {
    await setTimeout(LONG_FIRST_LIST_MS);
    await route.fallback();
  });
  await page.goto(`${APP}/report`);

  await expect(
    region(page, "Keywords").getByText("Where your keywords rank"),
  ).toBeVisible({ timeout: ALL_TURNS_MS });
  await expect(failures(page)).toHaveCount(0);
});

test("the competitors page fills in by itself", async ({ page }) => {
  await page.goto(`${APP}/competitors`);

  const loaded = expect.configure({ timeout: ALL_TURNS_MS });
  await loaded(
    region(page, "Apps you don’t track yet").getByRole("table"),
  ).toBeVisible();
  await loaded(
    region(page, "Your position against every competitor").getByRole("table"),
  ).toBeVisible();
  await loaded(
    page.getByRole("table", { name: /^Keywords where a competitor ranks/ }),
  ).toBeVisible();
  await expect(failures(page)).toHaveCount(0);
});
