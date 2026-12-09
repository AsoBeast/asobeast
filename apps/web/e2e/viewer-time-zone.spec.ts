import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { SESSION_COOKIE } from "@asobeast/shared";
import { expect, test } from "./session.mts";
import { seedCookies } from "./routes.mts";
import { collectPageErrors } from "./page-errors.mts";
import { utcDaysAgo } from "./fixtures.mts";
import { SETUP_SESSION_COOKIE } from "./setup-session.mts";
import { formatDayMonth } from "../src/lib/format";
import { VIEWER_ZONE_COOKIE } from "../src/lib/viewer-zone";

const LOS_ANGELES = "America%2FLos_Angeles";
const NEXT_RUN_IN_LOS_ANGELES =
  "The next run starts Jul 30, 2026, 8:00 PM UTC-7 and is expected to finish around Jul 30, 2026, 8:01 PM UTC-7";
const NEXT_RUN_IN_UTC = "The next run starts Jul 31, 2026, 3:00 AM UTC and";
const UNTRUSTED_ZONES = [
  "%2B0200",
  "Mars%2FOlympus",
  "%E0%A4%A",
  "Europe%2FWarsaw%3B%20path%3D%2F",
];

const serverHtml = async (page: Page, path: string): Promise<string> => {
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  return (await response?.text()) ?? "";
};

const rankingChartDays = async (page: Page): Promise<string[]> => {
  await page.goto("/apps/app-1/rankings");
  const chart = page
    .getByRole("region", { name: "Keyword rank positions" })
    .getByRole("application");
  await expect(chart).toContainText("Today");
  return (await chart.textContent())?.match(/[A-Z][a-z]{2} \d{1,2}/g) ?? [];
};

const zoneCookie = async (context: BrowserContext) =>
  (await context.cookies()).find(({ name }) => name === VIEWER_ZONE_COOKIE)
    ?.value;

test.describe("a viewer in Los Angeles", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("the browser keeps its zone in a cookie", async ({ page, context }) => {
    await page.goto("/settings");

    await expect.poll(() => zoneCookie(context)).toBe(LOS_ANGELES);
  });

  test("a stale zone is rewritten once", async ({ page, context }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: "Europe%2FWarsaw" });
    await page.goto("/settings");

    await expect.poll(() => zoneCookie(context)).toBe(LOS_ANGELES);
  });

  test("the sign in page keeps the zone before anyone signs in", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await page.goto("/login");

    await expect(page).toHaveURL(/\/login/);
    await expect.poll(() => zoneCookie(context)).toBe(LOS_ANGELES);
  });

  test("the server words the next run in the viewer's zone once it knows it", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    const errors = collectPageErrors(page);

    const html = await serverHtml(page, "/settings");

    expect(html).toContain(NEXT_RUN_IN_LOS_ANGELES);
    await expect(page.getByText(NEXT_RUN_IN_LOS_ANGELES)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test("a first visit paints UTC and switches after hydration", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);

    const html = await serverHtml(page, "/settings");

    expect(html).toContain(NEXT_RUN_IN_UTC);
    await expect(page.getByText(NEXT_RUN_IN_LOS_ANGELES)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  for (const value of UNTRUSTED_ZONES) {
    test(`a cookie it cannot trust renders UTC: ${value}`, async ({
      page,
      context,
    }) => {
      await seedCookies(context, { [VIEWER_ZONE_COOKIE]: value });

      expect(await serverHtml(page, "/settings")).toContain(NEXT_RUN_IN_UTC);
    });
  }

  test("an alert's clock is the viewer's, its full form carries the offset", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    await page.goto("/alerts");

    const time = page.getByRole("main").locator("time").first();
    await expect(time.locator("[aria-hidden]")).toHaveText(
      /^\d{1,2}:\d{2} (AM|PM)$/,
    );
    await expect(time).toHaveAttribute("title", / UTC-[78]$/);
  });

  test("the admin area keeps UTC", async ({ page, context }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    await page.goto("/admin/apps");

    await expect(
      page.getByText(/ · read \d{1,2}:\d{2} (AM|PM) UTC$/),
    ).toBeVisible();
  });

  test("chart days and By day columns read the UTC days a UTC browser reads", async ({
    page,
    context,
    browser,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    await page.goto("/apps/app-1/rankings?view=days");
    const grid = page.getByRole("table", { name: /^The position of each/ });
    await expect(grid.getByRole("columnheader")).toHaveText([
      "Keyword",
      ...[0, 1, 2, 3, 4, 6, 7].map((daysAgo) =>
        formatDayMonth(utcDaysAgo(daysAgo)),
      ),
    ]);
    const localDays = await rankingChartDays(page);

    const utcContext = await browser.newContext({ timezoneId: "UTC" });
    await seedCookies(utcContext, {
      [SESSION_COOKIE]: "e2e",
      [SETUP_SESSION_COOKIE]: randomUUID(),
      [VIEWER_ZONE_COOKIE]: "UTC",
    });
    const utcDays = await rankingChartDays(await utcContext.newPage());
    await utcContext.close();

    expect(localDays).not.toEqual([]);
    expect(localDays).toEqual(utcDays);
  });
});
