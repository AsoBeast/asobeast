import type { BrowserContext } from "@playwright/test";
import { expect, test } from "./session.mts";
import { seedCookies } from "./routes.mts";
import { VIEWER_ZONE_COOKIE } from "../src/lib/viewer-zone";

const LOS_ANGELES = "America%2FLos_Angeles";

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
});
