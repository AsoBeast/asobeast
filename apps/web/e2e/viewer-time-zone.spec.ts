import { randomUUID } from "node:crypto";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { SESSION_COOKIE } from "@asobeast/shared";
import { expect, test } from "./session.mts";
import { keepRunClock } from "./clocked.mts";
import { seedCookies } from "./routes.mts";
import { collectPageErrors } from "./page-errors.mts";
import { utcDaysAgo, utcTimestampDaysAgo } from "./fixtures.mts";
import { SETUP_SESSION_COOKIE } from "./setup-session.mts";
import {
  ALERT_EVENTS_COOKIE,
  ALERT_EVENTS_UNREADABLE,
  ALERT_EVENTS_ZONES,
} from "./alert-feed-fixtures.mts";
import { madeByServer, trackClientElements } from "./client-created.mts";
import { STORE_CONNECTION_COOKIE } from "./store-connections.mts";
import { API_TOKENS_COOKIE } from "./settings-fixtures.mts";
import { OFFERED_PLAN, openBilling, TRIALING_PLAN } from "./trial-plans.mts";
import { fulfillJson, seedSession } from "./plan-helpers.mts";
import { seedViewer } from "./viewer.mts";
import { seedTimePreference } from "./time-preference.mts";
import { hydrated } from "./hydrated.mts";
import { MOCK_API_URL } from "./localizations.mts";
import { formatDayMonth, formatMomentDate } from "../src/lib/format";
import { UTC_DAYS_NOTE } from "../src/lib/utc-day";
import {
  VIEWER_CLOCK_COOKIE,
  VIEWER_ZONE_COOKIE,
} from "../src/lib/viewer-zone";

const LOS_ANGELES = "America%2FLos_Angeles";
const KIRITIMATI = "Pacific%2FKiritimati";
const NEXT_RUN_TIMES_IN_LOS_ANGELES = [
  "Jul 30, 2026, 8:00 PM UTC-7",
  "Jul 30, 2026, 8:01 PM UTC-7",
];
const NEXT_RUN_IN_UTC = "The next run starts Jul 31, 2026, 3:00 AM UTC and";
const UNTRUSTED_ZONES = [
  "%2B0200",
  "Mars%2FOlympus",
  "%E0%A4%A",
  "Europe%2FWarsaw%3B%20path%3D%2F",
];

const TRIALING_IN_JULY = {
  ...TRIALING_PLAN,
  trialEndsAt: "2026-07-11T03:00:00.000Z",
  renewsAt: "2026-07-11T03:00:00.000Z",
};

const openTrial = async (
  page: Page,
  context: BrowserContext,
  zone: string,
): Promise<void> => {
  await seedViewer(context, "trialing");
  await seedSession(page);
  await seedCookies(context, { [VIEWER_ZONE_COOKIE]: zone });
  await openBilling(page, TRIALING_IN_JULY);
};

const serverHtml = async (page: Page, path: string): Promise<string> => {
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  return (await response?.text()) ?? "";
};

const serverText = async (page: Page, path: string): Promise<string> =>
  page.evaluate(
    (html) =>
      new DOMParser().parseFromString(html, "text/html").body.textContent ?? "",
    await serverHtml(page, path),
  );

const budgetSentence = (page: Page) =>
  page.getByRole("main").locator("p", { hasText: "The next run starts" });

const budgetTimes = (page: Page) =>
  budgetSentence(page).locator("time > [aria-hidden]");

const rankingChartDays = async (page: Page): Promise<string[]> => {
  await page.goto("/apps/app-1/rankings");
  const chart = page
    .getByRole("region", { name: "Keyword rank positions" })
    .getByRole("application");
  await expect(chart).toContainText("Today");
  return (await chart.textContent())?.match(/[A-Z][a-z]{2} \d{1,2}/g) ?? [];
};

const feedRows = (page: Page) =>
  page.getByRole("main").getByRole("region").getByRole("listitem");

const feedRow = (page: Page, keyword: string) =>
  feedRows(page).filter({ hasText: `"${keyword}"` });

const dayHeadings = (page: Page) =>
  page.getByRole("main").getByRole("heading", { level: 2 });

const alertsCard = (page: Page) =>
  page
    .getByRole("heading", { name: "Alerts", level: 2 })
    .locator("xpath=ancestor::*[@data-slot='card'][1]");

const alertsHeading = (page: Page) =>
  page.getByRole("main").getByRole("heading", { level: 1, name: "Alerts" });

const zoneCookie = async (context: BrowserContext) =>
  (await context.cookies()).find(({ name }) => name === VIEWER_ZONE_COOKIE)
    ?.value;

const clockCookie = async (context: BrowserContext) =>
  (await context.cookies()).find(({ name }) => name === VIEWER_CLOCK_COOKIE)
    ?.value;

test.describe("the browser's clock", () => {
  test.describe("a browser in Britain", () => {
    test.use({ locale: "en-GB", timezoneId: "Europe/London" });

    test("reads a 24 hour clock after hydration and keeps it in a cookie", async ({
      page,
      context,
    }) => {
      const errors = collectPageErrors(page);
      await page.goto("/settings");

      await expect(budgetTimes(page).first()).toHaveText(
        "Jul 31, 2026, 04:00 UTC+1",
      );
      await expect.poll(() => clockCookie(context)).toBe("24h");
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });

    test("renders the 24 hour clock in the server HTML once the cookie is known", async ({
      page,
      context,
    }) => {
      await seedCookies(context, {
        [VIEWER_CLOCK_COOKIE]: "24h",
        [VIEWER_ZONE_COOKIE]: "Europe%2FLondon",
      });

      const html = await serverHtml(page, "/settings");

      expect(html).toContain(">Jul 31, 2026, 04:00 UTC+1<");
      expect(html).not.toMatch(/\d (AM|PM) UTC/);
    });
  });

  test("an American browser keeps the 12 hour clock", async ({
    page,
    context,
  }) => {
    await page.goto("/settings");

    await expect(budgetSentence(page)).toContainText(NEXT_RUN_IN_UTC);
    await expect.poll(() => clockCookie(context)).toBe("12h");
  });

  test("a clock cookie it cannot trust renders 12 hour and is rewritten", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_CLOCK_COOKIE]: "h23" });

    expect(await serverText(page, "/settings")).toContain(NEXT_RUN_IN_UTC);
    await expect.poll(() => clockCookie(context)).toBe("12h");
  });
});

test.describe("a viewer in Los Angeles", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("the trial end reads the viewer's day in settings and on the wall", async ({
    page,
    context,
  }) => {
    await openTrial(page, context, LOS_ANGELES);

    await page.goto("/settings");
    await expect(
      page.getByText("Trial until Jul 10, 2026, then $10 per month."),
    ).toBeVisible();

    await page.goto("/upgrade");
    await expect(
      page.getByText("Your trial runs until Jul 10, 2026", { exact: false }),
    ).toBeVisible();
  });

  test("a token's expiry and last use read the viewer's day", async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: LOS_ANGELES,
      [API_TOKENS_COOKIE]: "many",
    });
    await page.goto("/integrations");

    const rows = page
      .getByRole("table", { name: "Personal API tokens for automation." })
      .getByRole("row");
    const agent = rows.filter({ hasText: "Desktop agent" });
    await expect(agent.locator("time > [aria-hidden]").first()).toHaveText(
      "Jan 11, 2027",
    );
    await expect(
      agent.locator('time[datetime="2027-01-12T00:00:00.000Z"]'),
    ).toHaveCount(1);
    await expect(
      rows.filter({ hasText: "asb_9f2c41" }).locator("time > [aria-hidden]"),
    ).toContainText(["Oct 14, 2026"]);
  });

  test("a member's join day and an invite's expiry read the viewer's day", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    await page.goto("/settings");

    const team = page.locator("#team");
    await expect(
      team.locator('time[datetime="2026-07-01T00:00:00.000Z"] > [aria-hidden]'),
    ).toHaveText("Jun 30, 2026");
    await expect(
      team
        .locator('time[datetime="2026-08-20T00:00:00.000Z"] > [aria-hidden]')
        .last(),
    ).toHaveText("Aug 19, 2026");
  });

  test("the checkout welcome names the viewer's day of the first charge", async ({
    page,
    context,
  }) => {
    await seedViewer(context, "checkout-pending");
    await seedSession(page);
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    await openBilling(page, OFFERED_PLAN);
    let reconciled = false;
    const accountLoaded = page.waitForResponse("**/api/backend/auth/me");
    await page.route("**/api/backend/billing/reconcile", async (route) => {
      await accountLoaded;
      await seedViewer(context, "trialing");
      reconciled = true;
      await route.fulfill(
        fulfillJson(200, {
          checked: 1,
          corrected: 1,
          orphanSubscriptions: [],
          unreconciled: [],
        }),
      );
    });
    await page.route("**/api/backend/auth/plan", (route) =>
      route.fulfill(
        fulfillJson(200, reconciled ? TRIALING_IN_JULY : OFFERED_PLAN),
      ),
    );

    await page.goto("/?checkout=complete&session_id=cs_e2e");

    await expect(
      page.getByText(
        "Your free trial has started. The first charge is on Jul 10, 2026.",
      ),
    ).toBeVisible();
  });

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

    expect(html).toContain(">The next run starts <");
    expect(html).toContain(`>${NEXT_RUN_TIMES_IN_LOS_ANGELES[0]}<`);
    await expect(budgetSentence(page)).toContainText(/^The next run starts/);
    await expect(budgetTimes(page)).toHaveText(NEXT_RUN_TIMES_IN_LOS_ANGELES);
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test("a first visit paints UTC and switches after hydration", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);

    expect(await serverText(page, "/settings")).toContain(NEXT_RUN_IN_UTC);
    await expect(budgetTimes(page)).toHaveText(NEXT_RUN_TIMES_IN_LOS_ANGELES);
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  for (const value of UNTRUSTED_ZONES) {
    test(`a cookie it cannot trust renders UTC: ${value}`, async ({
      page,
      context,
    }) => {
      await seedCookies(context, { [VIEWER_ZONE_COOKIE]: value });

      expect(await serverText(page, "/settings")).toContain(NEXT_RUN_IN_UTC);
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
    await expect(time).toHaveAttribute("title", / UTC-[78] \(.* UTC\)$/);
  });

  test("the admin area keeps UTC", async ({ page, context }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    await page.goto("/admin/apps");

    await expect(
      page.getByText(/ · read \d{1,2}:\d{2} (AM|PM) UTC$/),
    ).toBeVisible();
  });

  test("the alert feed groups by the viewer's day", async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: LOS_ANGELES,
      [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES,
    });
    await page.goto("/alerts");

    await expect(dayHeadings(page)).toHaveText([
      "Today · 1",
      "Jul 4, 2026 · 1",
      "Jul 3, 2026 · 1",
    ]);
    const evening = feedRow(page, "zone evening").locator("time");
    await expect(evening.locator("[aria-hidden]")).toHaveText("9:00 PM");
    await expect(evening).toHaveAttribute(
      "title",
      "Jul 3, 2026, 9:00 PM UTC-7 (Jul 4, 2026, 4:00 AM UTC)",
    );
    await expect(
      feedRow(page, "zone morning").locator("time > [aria-hidden]"),
    ).toHaveText("3:00 AM");
  });

  test("a local time shows its utc equivalent on hover", async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: LOS_ANGELES,
      [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES,
    });
    await page.goto("/alerts");

    const time = feedRow(page, "zone evening").locator("time");
    await expect(time).toHaveAttribute(
      "title",
      "Jul 3, 2026, 9:00 PM UTC-7 (Jul 4, 2026, 4:00 AM UTC)",
    );
    await expect(time.locator(".sr-only")).toHaveText(
      "Jul 3, 2026, 9:00 PM UTC-7 (Jul 4, 2026, 4:00 AM UTC)",
    );
  });

  test("a time inside a sentence shows its utc equivalent on hover", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: LOS_ANGELES });
    await page.goto("/settings");

    await expect(budgetSentence(page).locator("time").first()).toHaveAttribute(
      "title",
      "Jul 30, 2026, 8:00 PM UTC-7 (Jul 31, 2026, 3:00 AM UTC)",
    );
  });

  test("an alert whose time cannot be read shows a dash and the rest of the feed", async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: LOS_ANGELES,
      [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_UNREADABLE,
    });
    await page.goto("/alerts");

    await expect(feedRow(page, "zone evening")).toContainText("9:00 PM");
    await expect(feedRow(page, "zone unreadable")).toHaveCount(2);
    await expect(feedRow(page, "zone unreadable").first()).toContainText("—");
    await expect(page.getByText("Alerts could not be loaded")).toHaveCount(0);
  });

  test("the dashboard alerts card labels rows by the viewer's day", async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: LOS_ANGELES,
      [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES,
    });
    await page.goto("/");

    const rows = alertsCard(page).getByRole("listitem");
    await expect(rows.filter({ hasText: '"zone now"' })).toContainText("Today");
    await expect(rows.filter({ hasText: '"zone morning"' })).toContainText(
      "Jul 4",
    );
    await expect(rows.filter({ hasText: '"zone evening"' })).toContainText(
      "Jul 3",
    );
  });

  test("a segment that streams after the shell keeps its server markup", async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: LOS_ANGELES,
      [ALERT_EVENTS_COOKIE]: "slow",
    });
    await trackClientElements(page);
    const errors = collectPageErrors(page);
    await page.goto("/alerts");
    await expect(feedRows(page).first()).toBeVisible();

    expect(await madeByServer(alertsHeading(page))).toBe(true);
    expect(await madeByServer(feedRows(page).first().locator("time"))).toBe(
      true,
    );
    expect(errors).toEqual([]);

    await page.goto("/");
    const cardRow = alertsCard(page).getByRole("listitem").first();
    await expect(cardRow).toBeVisible();
    expect(await madeByServer(cardRow)).toBe(false);
  });

  test("a streamed segment hydrates when the zone changes after it", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [ALERT_EVENTS_COOKIE]: "slow" });
    await trackClientElements(page);
    const errors = collectPageErrors(page);
    await page.goto("/alerts");
    await expect(feedRows(page).first()).toBeVisible();

    expect(await madeByServer(alertsHeading(page))).toBe(true);
    await expect(feedRows(page).first().locator("time")).toHaveAttribute(
      "title",
      / UTC-[78] \(.* UTC\)$/,
    );
    expect(errors).toEqual([]);
  });
});

for (const [place, timezoneId, cookie] of [
  ["Los Angeles", "America/Los_Angeles", LOS_ANGELES],
  ["Kiritimati", "Pacific/Kiritimati", KIRITIMATI],
] as const) {
  test.describe(`the days of a chart in ${place}`, () => {
    test.use({ timezoneId });

    test("chart days and By day columns read the UTC days a UTC browser reads", async ({
      page,
      context,
      browser,
    }) => {
      await seedCookies(context, { [VIEWER_ZONE_COOKIE]: cookie });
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
      await keepRunClock(utcContext);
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
}

test.describe("a viewer in Kiritimati", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("the utc days say so beside the local days", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: KIRITIMATI });
    await page.goto("/");

    const heading = page.getByRole("heading", {
      name: "Listing changes",
      exact: true,
      level: 2,
    });
    const changes = heading.locator("xpath=ancestor::*[@data-slot='card'][1]");
    await expect(
      changes.getByText(UTC_DAYS_NOTE, { exact: true }),
    ).toBeVisible();
    await expect(alertsCard(page).getByText(UTC_DAYS_NOTE)).toHaveCount(0);
  });

  test("the listing changes panel and the top charts toolbar say their days are utc", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: KIRITIMATI });
    await page.goto("/apps/app-1/changes");

    const heading = page.getByRole("heading", {
      name: /^Listing changes/,
      level: 2,
    });
    await expect(heading).toHaveText(/^Listing changes( · .+)?$/);
    const panel = page.getByRole("region", { name: /^Listing changes/ });
    await expect(panel.getByText(UTC_DAYS_NOTE, { exact: true })).toHaveCount(
      1,
    );

    await page.goto("/charts");
    await expect(
      page.getByRole("main").getByText(UTC_DAYS_NOTE, { exact: true }),
    ).toHaveCount(1);
  });

  test("a review names the viewer's day it was written", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: KIRITIMATI });
    await page.goto("/apps/app-1/reviews");

    const written = utcTimestampDaysAgo(1);
    const day = formatMomentDate(written, "Pacific/Kiritimati");
    expect(day).not.toBe(formatMomentDate(written, "UTC"));
    const card = page.getByRole("article", {
      name: `5 star review by Casey on ${day}`,
    });
    await expect(card.locator(`time[datetime="${written}"]`)).toContainText(
      day,
    );
  });

  test("the dashboard card and the overview snapshot name the viewer's day", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: KIRITIMATI });
    const captured = utcTimestampDaysAgo(0);
    const day = formatMomentDate(captured, "Pacific/Kiritimati");
    expect(day).not.toBe(formatMomentDate(captured, "UTC"));
    const shownDay = (scope: Locator) =>
      scope.locator(`time[datetime="${captured}"] > [aria-hidden]`).first();

    await page.goto("/?view=cards");
    const updated = page
      .getByRole("main")
      .locator("span", { hasText: /^Updated / })
      .first();
    await expect(shownDay(updated)).toHaveText(day);

    await page.goto("/apps/app-1");
    const snapshot = page.getByRole("listitem").filter({ hasText: "Snapshot" });
    await expect(shownDay(snapshot)).toHaveText(day);
  });

  test("a keyword's Added day is the viewer's", async ({ page, context }) => {
    await seedCookies(context, { [VIEWER_ZONE_COOKIE]: KIRITIMATI });
    await page.goto("/apps/app-1/keywords");
    await page.getByRole("button", { name: "Columns" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Added" }).click();
    await page.keyboard.press("Escape");

    const added = utcTimestampDaysAgo(2);
    await expect(
      page
        .getByRole("row", { name: /time blocking/ })
        .locator(`time[datetime="${added}"] > [aria-hidden]`),
    ).toHaveText(formatMomentDate(added, "Pacific/Kiritimati"));
  });

  test("the trial end reads the viewer's day", async ({ page, context }) => {
    await openTrial(page, context, KIRITIMATI);
    await page.goto("/settings");

    await expect(
      page.getByText("Trial until Jul 11, 2026, then $10 per month."),
    ).toBeVisible();
  });

  test("a store connection names its days as the viewer's own", async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: KIRITIMATI,
      [STORE_CONNECTION_COOKIE]: "active",
    });
    await page.goto("/integrations#store-connections");

    const card = page.getByRole("region", { name: "Store connections" });
    await expect(card).toContainText(
      "Last synced Oct 15, 2026, 7:31 PM UTC+14",
    );
    await expect(
      card.getByRole("definition").filter({ hasText: "Oct 2, 2026" }),
    ).toHaveCount(1);
    await expect(card.getByText("Verified Oct 2, 2026")).toBeVisible();
  });
});

test.describe("a viewer in UTC", () => {
  test("the trial end reads the utc day", async ({ page, context }) => {
    await openTrial(page, context, "UTC");
    await page.goto("/settings");

    await expect(
      page.getByText("Trial until Jul 11, 2026, then $10 per month."),
    ).toBeVisible();
  });

  test("a time inside a sentence carries no utc title", async ({ page }) => {
    await page.goto("/settings");

    await expect(budgetSentence(page)).toContainText(NEXT_RUN_IN_UTC);
    await expect(
      budgetSentence(page).locator("time").first(),
    ).not.toHaveAttribute("title");
  });

  test("a clock still names its full moment", async ({ page, context }) => {
    await seedCookies(context, { [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES });
    await page.goto("/alerts");

    await expect(feedRow(page, "zone evening").locator("time")).toHaveAttribute(
      "title",
      "Jul 4, 2026, 4:00 AM UTC",
    );
  });

  test("keeps the evening alert on its UTC day", async ({ page, context }) => {
    await seedCookies(context, { [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES });
    await page.goto("/alerts");

    await expect(dayHeadings(page)).toHaveText([
      "Today · 1",
      "Jul 4, 2026 · 2",
    ]);
  });
});

const authMeReads = async (page: Page, token: string): Promise<number> => {
  const response = await page.request.get(
    `${MOCK_API_URL}/__log/auth-me-requests/${token}`,
    { failOnStatusCode: true },
  );
  return ((await response.json()) as { count: number }).count;
};

test.describe("a stored time zone and clock", () => {
  test.describe("in a browser in Los Angeles", () => {
    test.use({ timezoneId: "America/Los_Angeles" });

    test("a stored zone wins over the browser", async ({ page, context }) => {
      await seedTimePreference(context, { timeZone: "Europe/Warsaw" });
      await seedCookies(context, { [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES });
      const errors = collectPageErrors(page);

      expect(await serverText(page, "/settings")).toContain(
        "Jul 31, 2026, 5:00 AM UTC+2",
      );
      await expect(budgetTimes(page).first()).toHaveText(
        "Jul 31, 2026, 5:00 AM UTC+2",
      );
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);

      await page.goto("/alerts");
      await expect(feedRow(page, "zone evening")).toContainText("6:00 AM");
    });

    test("a stored zone this browser rejects reads the browser's zone", async ({
      page,
      context,
    }) => {
      const errors = collectPageErrors(page);
      await seedTimePreference(context, { timeZone: "Mars/Olympus" });

      await page.goto("/settings");

      await expect(budgetTimes(page)).toHaveText(NEXT_RUN_TIMES_IN_LOS_ANGELES);
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });

    test("signed out pages make no preference call", async ({
      page,
      context,
    }) => {
      const token = randomUUID();
      await seedCookies(context, { e2e_request_log: token });
      await seedTimePreference(context, { timeZone: "Europe/Warsaw" });
      await context.clearCookies({ name: SESSION_COOKIE });

      const response = await page.goto("/login");
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await authMeReads(page, token)).toBe(0);

      await seedSession(page);
      await page.goto("/settings");
      await expect(budgetTimes(page).first()).toHaveText(
        "Jul 31, 2026, 5:00 AM UTC+2",
      );
    });
  });

  test.describe("in a browser in Kiritimati", () => {
    test.use({ timezoneId: "Pacific/Kiritimati" });

    test("UTC on purpose names every moment in UTC", async ({
      page,
      context,
    }) => {
      await seedTimePreference(context, { timeZone: "UTC" });
      await seedCookies(context, { [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES });

      await page.goto("/settings");
      await expect(budgetSentence(page)).toContainText(NEXT_RUN_IN_UTC);
      for (const time of await budgetTimes(page).all()) {
        await expect(time).toHaveText(/ UTC$/);
      }
      await expect(
        budgetSentence(page).locator("time").first(),
      ).not.toHaveAttribute("title");

      await page.goto("/alerts");
      await expect(dayHeadings(page)).toHaveText([
        "Today · 1",
        "Jul 4, 2026 · 2",
      ]);
      await expect(
        feedRow(page, "zone evening").locator("time"),
      ).toHaveAttribute("title", "Jul 4, 2026, 4:00 AM UTC");
    });
  });

  test.describe("in a British browser", () => {
    test.use({ locale: "en-GB" });

    test("a stored 12 hour clock wins over the browser's", async ({
      page,
      context,
    }) => {
      await seedTimePreference(context, { clockFormat: "12h" });

      expect(await serverText(page, "/settings")).toContain(NEXT_RUN_IN_UTC);
      await hydrated(budgetSentence(page));
      await expect.poll(() => clockCookie(context)).toBe("24h");
      await page.waitForLoadState("networkidle");
      await expect(budgetSentence(page)).toContainText(NEXT_RUN_IN_UTC);
    });
  });

  test("a stored 24 hour clock in an American browser", async ({
    page,
    context,
  }) => {
    await seedTimePreference(context, { clockFormat: "24h" });
    await seedCookies(context, { [ALERT_EVENTS_COOKIE]: ALERT_EVENTS_ZONES });

    expect(await serverText(page, "/settings")).toContain(
      "Jul 31, 2026, 03:00 UTC",
    );
    await expect(budgetSentence(page)).toContainText("Jul 31, 2026, 03:00 UTC");
    await expect(budgetSentence(page)).not.toContainText(/\b(AM|PM)\b/);

    await page.goto("/alerts");
    await expect(feedRow(page, "zone evening").locator("time")).toHaveAttribute(
      "title",
      "Jul 4, 2026, 04:00 UTC",
    );
  });
});
