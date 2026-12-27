import type { Page } from "@playwright/test";
import { expect, test } from "./session.mts";
import { seedCookies } from "./routes.mts";
import { seedViewer } from "./viewer.mts";
import { contrastViolations } from "./contrast-check.mts";
import {
  seedTimePreference,
  TIME_PREFERENCE_FAIL_COOKIE,
} from "./time-preference.mts";
import {
  ALERT_EVENTS_COOKIE,
  ALERT_EVENTS_ZONES,
} from "./alert-feed-fixtures.mts";
import { holdRequest } from "./held-request.mts";
import { formatZoneOffset } from "../src/lib/format";

const LOS_ANGELES = "America/Los_Angeles";
const PREFERENCES = /\/api\/backend\/auth\/me\/preferences$/;
const TWELVE_HOUR_TIME = /\b\d{1,2}:\d{2} (AM|PM)\b/;

test.use({ timezoneId: LOS_ANGELES });

const offsetNow = (zone: string) => formatZoneOffset(zone, new Date());

const card = (page: Page) =>
  page.getByRole("region", { name: "Time zone and clock" });

const zoneTrigger = (page: Page) =>
  card(page).getByRole("combobox", { name: /^Time zone/ });

const clockTrigger = (page: Page) =>
  card(page).getByRole("combobox", { name: /^Clock/ });

const picker = (page: Page) =>
  page.getByRole("dialog", { name: "Choose a time zone" });

const preview = (page: Page) =>
  card(page).locator("p", { hasText: "Times read like this:" });

const budgetTimes = (page: Page) =>
  page
    .getByRole("main")
    .locator("p", { hasText: "The next run starts" })
    .locator("time > [aria-hidden]");

const savedToast = (page: Page) =>
  page.locator("[data-sonner-toast]").filter({ hasText: "Saved" });

async function openSettings(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(zoneTrigger(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
}

async function pickZone(page: Page, search: string, zone: string) {
  await zoneTrigger(page).click();
  await picker(page).getByPlaceholder("Search time zones").fill(search);
  await picker(page)
    .getByRole("option", { name: zone, exact: false })
    .first()
    .click();
}

for (const viewer of ["owner", "member"] as const) {
  test.describe(`as ${viewer === "owner" ? "the owner" : "a member"}`, () => {
    test.beforeEach(async ({ context }) => {
      if (viewer === "member") await seedViewer(context, viewer);
    });

    test("the section is there", async ({ page }) => {
      await openSettings(page);

      const index = page.getByRole("navigation", { name: "On this page" });
      const links = index.getByRole("link");
      const names = await links.allTextContents();
      expect(names.indexOf("Time zone and clock")).toBe(
        names.indexOf("Reply templates") + 1,
      );
      await expect(
        card(page).getByRole("heading", { name: "Time zone and clock" }),
      ).toBeVisible();
      await expect(zoneTrigger(page)).toHaveText(
        `Automatic (${LOS_ANGELES}, ${offsetNow(LOS_ANGELES)})`,
      );
      await expect(clockTrigger(page)).toHaveText("Automatic (12 hour)");
      await expect(preview(page)).toContainText(offsetNow(LOS_ANGELES));
      await expect(
        card(page).getByText(
          "Emails about a single alert, sent to your account address, use this time zone and clock, 24 hour on Automatic. Daily reports show days in UTC.",
        ),
      ).toBeVisible();
    });

    test("choose a zone with the keyboard", async ({ page }) => {
      await openSettings(page);

      await zoneTrigger(page).focus();
      await page.keyboard.press("Enter");
      await page.keyboard.type("warsaw");
      await expect(
        picker(page).getByRole("option", { name: /^Europe\/Warsaw/ }),
      ).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Enter");

      await expect(zoneTrigger(page)).toHaveText("Europe/Warsaw");
      await expect(savedToast(page)).toBeVisible();
      await expect(zoneTrigger(page)).toBeFocused();
      await expect(preview(page)).toContainText(offsetNow("Europe/Warsaw"));

      await page.reload();
      await expect(zoneTrigger(page)).toHaveText("Europe/Warsaw");
      await expect(preview(page)).toContainText(offsetNow("Europe/Warsaw"));
    });
  });
}

test("the budget sentence follows a chosen zone without a reload", async ({
  page,
}) => {
  await openSettings(page);

  await pickZone(page, "warsaw", "Europe/Warsaw");

  await expect(budgetTimes(page).first()).toHaveText(
    "Jul 31, 2026, 5:00 AM UTC+2",
  );
});

test("choosing UTC names every moment in UTC", async ({ page }) => {
  await openSettings(page);

  await pickZone(page, "utc", "UTC");

  await expect(zoneTrigger(page)).toHaveText("UTC");
  const budget = page
    .getByRole("main")
    .locator("p", { hasText: "The next run starts" })
    .locator("time");
  await expect(budget.first()).toHaveText("Jul 31, 2026, 3:00 AM UTC");
  for (const time of await budget.all()) {
    await expect(time).toHaveText(/ UTC$/);
  }
  await expect(preview(page).locator("time")).toHaveText(/ UTC$/);
});

test("back to automatic sends null and reads the browser's zone", async ({
  page,
  context,
}) => {
  await seedTimePreference(context, { timeZone: "Europe/Warsaw" });
  await openSettings(page);

  const sent = page.waitForRequest(
    (request) =>
      request.url().endsWith("/auth/me/preferences") &&
      request.method() === "PATCH",
  );
  await pickZone(page, "automatic", "Automatic");

  expect((await sent).postDataJSON()).toEqual({ timeZone: null });
  await expect(zoneTrigger(page)).toHaveText(
    `Automatic (${LOS_ANGELES}, ${offsetNow(LOS_ANGELES)})`,
  );
  await expect(budgetTimes(page).first()).toHaveText(
    "Jul 30, 2026, 8:00 PM UTC-7",
  );
});

test("a 24 hour clock leaves no AM or PM on settings or alerts", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES });
  await openSettings(page);

  const sent = page.waitForRequest(
    (request) =>
      request.url().endsWith("/auth/me/preferences") &&
      request.method() === "PATCH",
  );
  await clockTrigger(page).click();
  await page.getByRole("option", { name: "24 hour", exact: true }).click();

  expect((await sent).postDataJSON()).toEqual({ clockFormat: "24h" });
  await expect(clockTrigger(page)).toHaveText("24 hour");
  await expect(preview(page)).toContainText(/\d{2}:\d{2} UTC-\d/);
  await expect(budgetTimes(page).first()).toHaveText(
    "Jul 30, 2026, 20:00 UTC-7",
  );
  await expect(page.getByRole("main")).not.toContainText(TWELVE_HOUR_TIME);

  await page.goto("/alerts");
  await expect(
    page.getByRole("main").getByRole("listitem").first(),
  ).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(TWELVE_HOUR_TIME);
});

test("a save in flight keeps the trigger focusable and sends one request", async ({
  page,
}) => {
  let patches = 0;
  page.on("request", (request) => {
    if (request.method() === "PATCH" && PREFERENCES.test(request.url())) {
      patches += 1;
    }
  });
  const held = await holdRequest(page, PREFERENCES, "PATCH");
  await openSettings(page);

  await pickZone(page, "warsaw", "Europe/Warsaw");

  await expect(zoneTrigger(page)).toHaveAttribute("aria-disabled", "true");
  await expect(zoneTrigger(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveCount(0);
  await expect(clockTrigger(page)).toHaveAttribute("aria-disabled", "true");
  held.release();

  await expect(savedToast(page)).toBeVisible();
  await expect(zoneTrigger(page)).not.toHaveAttribute("aria-disabled");
  await expect(zoneTrigger(page)).toBeFocused();
  expect(patches).toBe(1);
});

test("a failed save keeps the previous choice", async ({ page, context }) => {
  await seedCookies(context, { [TIME_PREFERENCE_FAIL_COOKIE]: "1" });
  await openSettings(page);

  await pickZone(page, "utc", "UTC");

  await expect(
    page.locator("[data-sonner-toast][data-type='error']"),
  ).toBeVisible();
  await expect(zoneTrigger(page)).toHaveText(
    `Automatic (${LOS_ANGELES}, ${offsetNow(LOS_ANGELES)})`,
  );
  await expect(budgetTimes(page).first()).toHaveText(
    "Jul 30, 2026, 8:00 PM UTC-7",
  );
});

test("an alias stored elsewhere shows as chosen", async ({ page, context }) => {
  await seedTimePreference(context, { timeZone: "Asia/Calcutta" });
  await openSettings(page);

  await expect(zoneTrigger(page)).toHaveText("Asia/Calcutta");
  await zoneTrigger(page).click();
  await expect(
    picker(page).getByRole("option", { name: /^Asia\/Calcutta/ }),
  ).toContainText("Current");
});

test("a stored zone this browser cannot read stays the choice", async ({
  page,
  context,
}) => {
  await seedTimePreference(context, { timeZone: "Mars/Olympus" });
  await openSettings(page);

  await expect(zoneTrigger(page)).toHaveText("Mars/Olympus");
  await expect(preview(page)).toContainText(offsetNow(LOS_ANGELES));
  await zoneTrigger(page).click();
  await expect(
    picker(page).getByRole("option", { name: /^Mars\/Olympus/ }),
  ).toContainText("Current");
});

test("a search with no match says so", async ({ page }) => {
  await openSettings(page);

  await zoneTrigger(page).click();
  await picker(page).getByPlaceholder("Search time zones").fill("atlantis");

  await expect(picker(page)).toContainText("No time zone matches.");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the panel and the picker fit the screen and the list scrolls", async ({
    page,
  }) => {
    await openSettings(page);
    await card(page).scrollIntoViewIfNeeded();

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    await zoneTrigger(page).click();
    const box = await picker(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(375);
    const list = picker(page).locator("[cmdk-list]");
    expect(
      await list.evaluate(
        (element) => element.scrollHeight > element.clientHeight,
      ),
    ).toBe(true);
  });
});

test("the dark theme passes contrast with the picker open", async ({
  page,
}) => {
  expect(
    await contrastViolations(page, "dark", "/settings", async (opened) => {
      await zoneTrigger(opened).click();
      await expect(picker(opened)).toBeVisible();
    }),
  ).toEqual([]);
});
