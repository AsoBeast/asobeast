import type { Page } from "@playwright/test";
import {
  APP_1_DETAIL,
  APP_RIVAL_ID,
  CROWDED_COMPETITORS_COOKIE,
  DELISTED_COOKIE,
  GAP_STATE_COOKIE,
  PRIVATE_FIELD_WORD,
} from "./fixtures.mts";
import {
  AUDIT_ACTIONS_COOKIE,
  PRIVATE_REPORT_COOKIE,
  PRIVATE_WORDS,
  STOPPED_CHECKS_COOKIE,
} from "./report-fixtures.mts";
import { holdRequest, pressFromKeyboard } from "./held-request.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const REPORT = `/apps/${APP_1_DETAIL.id}/report`;

const today = () => new Date().toISOString().slice(0, 10);

const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

const LAST_CHECKED = /^last checked [A-Z][a-z]{2} \d{1,2}$/;

const OLD_MARKET =
  /^The last keyword check here finished on [A-Z][a-z]{2} \d{1,2}, so the positions, counts and moves below are from that day or earlier\.$/;

const OLDER_CHECK =
  "A day under a position means that the checks after it did not finish, so it is the position of that day.";

const printButton = (page: Page) =>
  page.getByRole("button", { name: "Print report" });

test("opens with the score, the main problems and the first fixes", async ({
  page,
}) => {
  await page.goto(REPORT);
  const summary = section(page, "Summary");

  await expect(
    summary.getByRole("img", { name: /^ASO score 74/ }),
  ).toBeVisible();
  await expect(summary.getByText("Good", { exact: true })).toBeVisible();
  await expect(summary.getByText("82% of the rubric measured")).toBeVisible();
  await expect(
    summary.getByText("Counts keywords from every market you track."),
  ).toBeVisible();

  const problems = summary.getByRole("list", { name: "Main problems" });
  await expect(problems.getByRole("listitem")).toHaveCount(2);
  await expect(problems.getByRole("listitem").first()).toContainText(
    "Subtitle",
  );

  const fixes = summary.getByRole("list", { name: "What to do first" });
  await expect(fixes.getByRole("listitem")).toHaveCount(4);
  await expect(fixes.getByRole("listitem").first()).toContainText(
    "Add a subtitle",
  );
  await expect(fixes.getByRole("listitem").first()).toContainText(
    "+4.2 points",
  );
});

test("names the file after the app and the day", async ({ page }) => {
  await page.goto(REPORT);

  await expect(page).toHaveTitle(
    `ASO report: ${APP_1_DETAIL.name}, ${today()}`,
  );
});

test("reads Report in the breadcrumb and adds no sidebar item", async ({
  page,
}) => {
  await page.goto(REPORT);

  await expect(
    page.getByRole("navigation", { name: "breadcrumb" }).getByText("Report", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Report", exact: true }),
  ).toHaveCount(0);
});

test("answers not found for a competitor", async ({ page }) => {
  await page.goto(`/apps/${APP_RIVAL_ID}/report`);

  await expect(printButton(page)).toHaveCount(0);
  await expect(section(page, "Summary")).toHaveCount(0);
  await expect(page.getByText(/not found/i).first()).toBeVisible();
});

test("names a section that failed on screen and on paper, then waits for the retry", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_audit_fail: "1" });
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: { status: "ok", statusPageUrl: "https://status.example.com/" },
    }),
  );
  await page.goto(REPORT);
  const failure = page
    .getByRole("alert")
    .filter({ hasText: "The summary could not be loaded" });
  await expect(failure).toBeVisible({ timeout: 20_000 });
  const statusPage = failure.getByText("If this keeps happening");
  await expect(statusPage).toBeVisible();
  await expect(printButton(page)).not.toHaveAttribute("aria-disabled", "true");

  await page.emulateMedia({ media: "print" });
  await expect(failure).toBeVisible();
  await expect(statusPage).toBeHidden();
  await expect(failure.locator("a:visible, button:visible")).toHaveCount(0);
  await page.emulateMedia({ media: "screen" });

  await context.clearCookies({ name: "e2e_audit_fail" });
  const held = await holdRequest(page, /\/apps\/app-1\/audit$/, "GET");
  await failure.getByRole("button", { name: "Try again" }).click();
  await expect(printButton(page)).toHaveAttribute("aria-disabled", "true");

  held.release();
  await expect(section(page, "Summary").getByRole("img")).toBeVisible();
  await expect(printButton(page)).not.toHaveAttribute("aria-disabled", "true");
});

test("keeps the print button focused and silent until the report is loaded", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printCalls = String(
        Number(document.documentElement.dataset.printCalls ?? 0) + 1,
      );
    };
  });
  await seedCookies(context, { e2e_audit_slow: "slower" });
  await page.goto(REPORT, { waitUntil: "commit" });
  const button = printButton(page);
  const printed = page.locator("html");

  await pressFromKeyboard(button);
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(button).not.toHaveAttribute("disabled");
  await expect(printed).not.toHaveAttribute("data-print-calls");
  await expect(button).not.toHaveAttribute("aria-disabled", "true");
  await expect(button).toBeFocused();

  await button.press("Enter");
  await expect(printed).toHaveAttribute("data-print-calls", "1");
});

test("enables printing only once no section is still loading on screen", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const report = document.querySelector('[data-slot="report"]');
      const button = report?.querySelector("button");
      if (!button || button.getAttribute("aria-disabled") === "true") return;
      const { dataset } = document.documentElement;
      if (report?.textContent?.includes("had not finished loading")) {
        dataset.printableTooEarly = "yes";
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-disabled"],
    });
  });
  await seedCookies(context, { e2e_audit_slow: "1" });
  await page.goto(REPORT, { waitUntil: "commit" });

  await expect(printButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(printButton(page)).not.toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-printable-too-early",
  );
});

test("waits for the first import status the server could not read", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_first_run_fail: "1" });
  const held = await holdRequest(page, /\/apps\/app-1\/first-run$/, "GET");
  const asked = page.waitForRequest(/\/apps\/app-1\/first-run$/);
  await page.goto(REPORT);
  await asked;
  await expect(page.getByText("Loading this section")).toHaveCount(0);
  await page.waitForTimeout(1_000);
  await expect(printButton(page)).toHaveAttribute("aria-disabled", "true");

  await context.clearCookies({ name: "e2e_first_run_fail" });
  held.release();
  await expect(printButton(page)).not.toHaveAttribute("aria-disabled", "true");
});

test("says that a section is loading, on screen and on paper", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_audit_slow: "1" });
  await page.goto(REPORT, { waitUntil: "commit" });
  await expect(section(page, "Summary").getByRole("status")).toHaveText(
    "Loading this section",
  );
  const line = section(page, "Summary").getByText(
    "This section had not finished loading when the report was printed.",
  );
  await expect(line).toBeAttached();
  await expect(line).toBeHidden();

  await page.emulateMedia({ media: "print" });
  await expect(line).toBeVisible();
  await expect(line).toHaveCount(0);
});

test("quotes no word of the private keyword field", async ({ page }) => {
  await page.goto("/apps/app-long/report");
  const fixes = section(page, "Summary").getByRole("list", {
    name: "What to do first",
  });

  await expect(fixes.getByRole("listitem")).toHaveCount(5);
  await expect(fixes).toContainText("Keyword field");
  await expect(page.locator("main")).not.toContainText(PRIVATE_FIELD_WORD);
});

test("lists no keyword of the private keyword field", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    e2e_field_keywords: encodeURIComponent("pomodoro,productivity app"),
  });
  await page.goto(REPORT);
  const keywords = section(page, "Keywords");

  await expect(
    keywords.getByText(
      "2 keywords come from your private keyword field, so this report does not list them.",
    ),
  ).toBeVisible();
  await expect(
    keywords.getByRole("table", { name: "Most popular keywords" }),
  ).toContainText("focus timer");
  await expect(
    keywords.getByRole("group", { name: "Biggest fallers" }),
  ).toHaveCount(0);
  await expect(
    section(page, "Opportunities").getByText(
      "The only keywords here come from your private keyword field.",
    ),
  ).toBeVisible();
  await expect(
    section(page, "Opportunities").getByRole("table", { name: "Winnable now" }),
  ).toContainText("study timer");
  await expect(
    section(page, "Competitors").getByText(
      "The only keywords here come from your private keyword field.",
    ),
  ).toBeVisible();

  for (const media of ["screen", "print"] as const) {
    await page.emulateMedia({ media });
    await expect(page.locator("main")).not.toContainText("pomodoro");
    await expect(page.locator("main")).not.toContainText("productivity app");
  }
});

test("never says that no keyword is tracked when the field holds them all", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_field_keywords: "all" });
  await page.goto(REPORT);
  const keywords = section(page, "Keywords");

  await expect(keywords.getByText(/come from your private/)).toBeVisible();
  await expect(keywords.getByRole("table")).toHaveCount(0);
  await expect(keywords.getByText(/^No keyword/)).toHaveCount(0);
});

test("holds no link into the instance on paper", async ({ page }) => {
  await page.goto(REPORT);
  await expect(
    section(page, "Keywords").getByRole("group", { name: "Biggest climbers" }),
  ).toBeVisible();
  await page.emulateMedia({ media: "print" });

  await expect(page.locator('a[href^="/"]:visible')).toHaveCount(0);
});

const KEYWORD_COLUMNS = [
  "Keyword",
  "Position",
  "7 days",
  "Popularity",
  "Difficulty",
  "Opportunity",
];

test("shows visibility, bands, movers and the most popular keywords", async ({
  page,
}) => {
  await page.goto(REPORT);
  const keywords = section(page, "Keywords");

  await expect(
    keywords.getByRole("region", { name: /^Search visibility/ }),
  ).toBeVisible();
  await expect(
    keywords.getByRole("list", { name: "Where your keywords rank" }),
  ).toContainText("#1");
  await expect(
    keywords.getByRole("group", { name: "Biggest climbers" }),
  ).toContainText("focus timer");
  await expect(
    keywords.getByRole("group", { name: "Biggest fallers" }),
  ).toContainText("pomodoro");

  const table = keywords.getByRole("table", { name: "Most popular keywords" });
  await expect(table.getByRole("columnheader")).toHaveText(KEYWORD_COLUMNS);
  await expect(table.getByRole("row", { name: /time blocking/ })).toHaveCount(
    0,
  );
  await expect(
    table.getByRole("row", { name: /productivity app/ }),
  ).toContainText(">200");
});

test("says when a position is from an older check", async ({ page }) => {
  await page.goto(REPORT);
  const table = section(page, "Keywords").getByRole("table", {
    name: "Most popular keywords",
  });

  for (const media of ["screen", "print"] as const) {
    await page.emulateMedia({ media });
    await expect(
      table.getByRole("row", { name: /study timer/ }).getByText(LAST_CHECKED),
    ).toBeVisible();
    await expect(
      table.getByRole("row", { name: /focus timer/ }),
    ).not.toContainText("last checked");
    await expect(page.getByText(OLD_MARKET)).toHaveCount(0);
  }
});

test("says once above the figures that every check is old", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [STOPPED_CHECKS_COOKIE]: "1" });
  await page.goto(REPORT);
  const opportunities = section(page, "Opportunities");
  const missing = opportunities.getByRole("table", {
    name: "Not in your listing yet",
  });
  const winnable = opportunities.getByRole("table", { name: "Winnable now" });

  for (const media of ["screen", "print"] as const) {
    await page.emulateMedia({ media });
    await expect(section(page, "Keywords").getByText(OLD_MARKET)).toBeVisible();
    await expect(page.getByText(OLD_MARKET)).toHaveCount(1);
    for (const table of [missing, winnable]) {
      await expect(
        table
          .getByRole("row", { name: /productivity app/ })
          .getByText(LAST_CHECKED),
      ).toBeVisible();
    }
  }
});

test("shows what the listing misses and what is winnable", async ({ page }) => {
  await page.goto(REPORT);
  const opportunities = section(page, "Opportunities");

  await expect(
    opportunities.getByRole("table", { name: "Not in your listing yet" }),
  ).toContainText("productivity app");
  const winnable = opportunities.getByRole("table", { name: "Winnable now" });
  await expect(winnable).toContainText("Rival Focus");
  await expect(
    winnable
      .getByText(/^Competitor position #\d+, (strong|fair|weak|poor)$/)
      .first(),
  ).toBeAttached();
  await expect(
    winnable.getByRole("row", { name: /productivity app/ }),
  ).toContainText(">200");
  await expect(
    winnable.getByRole("row", { name: /study timer/ }),
  ).toContainText("150");
  await expect(
    opportunities.getByText("1 keyword", { exact: true }),
  ).toBeVisible();
});

test("says how much of a long keyword list is shown", async ({ page }) => {
  await page.goto("/apps/app-bulk/report");
  const table = section(page, "Keywords").getByRole("table", {
    name: "Most popular keywords",
  });

  await expect(table.getByRole("row")).toHaveCount(26);
  await expect(
    section(page, "Keywords").getByText(/^25 of [\d,]+ keywords$/),
  ).toBeVisible();
});

test("says what is still being collected for an app imported today", async ({
  page,
}) => {
  await page.goto("/apps/app-new/report");
  const keywords = section(page, "Keywords");

  await expect(
    keywords.getByText(/^Positions are being collected now\./),
  ).toBeVisible();
  await expect(keywords.getByText("No visibility recorded yet")).toBeVisible();
  await expect(
    keywords.getByRole("row", { name: /break timer/ }),
  ).toContainText("—");
  await expect(keywords.getByText("0", { exact: true })).toHaveCount(0);
});

test("says once that an app without keywords has none", async ({ page }) => {
  await page.goto("/apps/app-2/report");

  await expect(
    section(page, "Keywords").getByText(/^No keywords are tracked in /),
  ).toBeVisible();
  await expect(section(page, "Keywords").getByRole("table")).toHaveCount(0);
  await expect(section(page, "Opportunities").getByRole("table")).toHaveCount(
    0,
  );
});

test("never mentions a subtitle for a Google Play app", async ({ page }) => {
  await page.goto("/apps/app-ar/report");
  const listing = section(page, "Listing");
  await expect(listing.getByText("Short description")).toBeVisible();

  await expect(listing.getByText("Keyword field")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/subtitle/i);
});

test("explains the shorter lists of Google Play", async ({ page }) => {
  await page.goto("/apps/app-gp/report");

  await expect(section(page, "How to read this")).toContainText(
    "The public pages and search results of Google Play. Popularity, difficulty and opportunity are estimates made from them.",
  );
  await expect(section(page, "How to read this")).toContainText(
    "usually lists about 30 apps",
  );
  await expect(section(page, "How to read this")).toContainText(OLDER_CHECK);
});

test("never claims that the listing covers every keyword", async ({ page }) => {
  await page.goto("/apps/app-new/report");

  await expect(
    section(page, "Opportunities").getByText(
      "No keyword worth adding is known to be missing from your listing.",
    ),
  ).toBeVisible();
});

test("puts the questions of a reader in order", async ({ page }) => {
  await page.goto(REPORT);

  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Summary",
    "Keywords",
    "Opportunities",
    "Competitors",
    "Listing",
    "Ratings and reviews",
    "Next steps",
    "How to read this",
  ]);
});

test("compares you with the competitors you track", async ({ page }) => {
  await page.goto(REPORT);
  const competitors = section(page, "Competitors");
  const standing = competitors.getByRole("table", {
    name: "Visibility and rating",
  });

  await expect(standing.getByRole("row", { name: /Focus Timer/ })).toHaveText(
    "Focus Timer (you)62.44.6Rating 4.6, strong",
  );
  await expect(
    competitors.getByText("1 competitor", { exact: true }),
  ).toBeVisible();
  await expect(
    competitors.getByText(
      "Visibility counts keywords from every market you track. A keyword not checked yet for an app counts as not ranked.",
    ),
  ).toBeVisible();

  const rival = competitors
    .getByRole("list", { name: "What the listings say" })
    .getByRole("listitem")
    .filter({ hasText: "Rival Focus" });
  await expect(rival).toContainText("11/30");
  await expect(rival).toContainText("No subtitle recorded");

  await expect(
    competitors
      .getByRole("table", { name: "Against the median competitor" })
      .getByRole("row", { name: /^Screenshots/ }),
  ).toContainText("Ahead");
  await expect(
    competitors.getByRole("list", { name: "Threats" }),
  ).toContainText(/Overtook you on /);
});

test("shows five of many competitors and always you", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CROWDED_COMPETITORS_COOKIE]: "1" });
  await page.goto(REPORT);
  const competitors = section(page, "Competitors");
  const standing = competitors.getByRole("table", {
    name: "Visibility and rating",
  });

  await expect(standing.getByRole("row")).toHaveCount(7);
  await expect(standing).toContainText("(you)");
  await expect(standing.getByText("No rating yet")).toHaveCount(1);
  await expect(competitors.getByText(/^5 of \d+ competitors$/)).toBeVisible();
});

test("shows the listing fields, the stars and what reviews mention", async ({
  page,
}) => {
  await page.goto("/apps/app-long/report");
  const fields = section(page, "Listing").getByRole("listitem");
  await expect(fields.filter({ hasText: /^Title/ })).toContainText("11/30");
  await expect(fields.filter({ hasText: "Description" })).toContainText(
    "No social proof",
  );

  await page.goto(REPORT);
  const reviews = section(page, "Ratings and reviews");
  await expect(
    reviews.getByTitle(/^Average rating [\d.]+ of 5, (strong|fair|weak|poor)$/),
  ).toBeVisible();
  await expect(reviews.getByText(/ from [\d,]+ ratings\.$/)).toBeVisible();
  await expect(
    reviews
      .getByRole("list", { name: "Ratings by stars" })
      .getByRole("listitem")
      .first(),
  ).toHaveText("5 stars17,23072.6%");
  await expect(
    reviews.getByRole("list", { name: "What people complain about" }),
  ).toContainText("crashes");
  await expect(
    reviews.getByRole("list", { name: "What people praise" }),
  ).toContainText("focus timer");
});

test("ends with the open actions and how to read the figures", async ({
  page,
}) => {
  await page.goto(REPORT);
  const steps = section(page, "Next steps").getByRole("list", {
    name: "Most important open actions",
  });

  await expect(steps.getByRole("listitem")).toHaveCount(4);
  await expect(steps.getByRole("listitem").first()).toContainText(
    "habit tracker",
  );
  const reading = section(page, "How to read this");
  await expect(reading).toContainText(">200");
  await expect(reading).toContainText(OLDER_CHECK);
  await expect(reading).toContainText(
    "The public pages and search results of the App Store, and Apple's own search popularity where it is available.",
  );
});

test("prints nothing private on screen or on paper", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [PRIVATE_REPORT_COOKIE]: "1" });
  await page.goto(REPORT);
  const main = page.locator("main");
  await expect(
    section(page, "Listing")
      .getByRole("listitem")
      .filter({ hasText: "Keyword field" }),
  ).toContainText("2 problems found");
  await expect(section(page, "Next steps").getByRole("listitem")).toHaveCount(
    5,
  );
  await expect(printButton(page)).not.toHaveAttribute("aria-disabled", "true");

  for (const media of ["screen", "print"] as const) {
    await page.emulateMedia({ media });
    for (const word of PRIVATE_WORDS) {
      await expect(main).not.toContainText(word);
    }
  }
});

test("says in one sentence what an app has none of", async ({ page }) => {
  await page.goto("/apps/app-2/report");

  await expect(
    section(page, "Competitors").getByText(/^No competitor is tracked/),
  ).toBeVisible();
  await expect(section(page, "Competitors").getByRole("table")).toHaveCount(0);
  await expect(
    section(page, "Ratings and reviews").getByText(/^No review is stored yet/),
  ).toBeVisible();
  await expect(
    section(page, "Next steps").getByText(
      "No action of high or critical priority to list here.",
    ),
  ).toBeVisible();
});

for (const [state, sentence] of [
  ["all-delisted", "Every competitor you track is delisted."],
  ["not-compared", "Your competitors have not been checked yet."],
  ["nothing-to-win", "No competitor passed you or is closing in right now."],
] as const) {
  test(`says why there is no threat when the gaps are ${state}`, async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [GAP_STATE_COOKIE]: state });
    await page.goto(REPORT);

    await expect(
      section(page, "Competitors").getByText(sentence),
    ).toBeVisible();
  });
}

test("gives only a competitor that was never checked no visibility", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [GAP_STATE_COOKIE]: "new-rival" });
  await page.goto(REPORT);
  const visibilityOf = (name: RegExp) =>
    section(page, "Competitors")
      .getByRole("table", { name: "Visibility and rating" })
      .getByRole("row", { name })
      .getByRole("cell")
      .nth(1);

  await expect(visibilityOf(/^New Rival/)).toHaveText("—Not checked yet");
  await expect(visibilityOf(/^Rival Focus/)).toHaveText("58.1");
  await expect(visibilityOf(/\(you\)/)).toHaveText("62.4");
});

test("says which competitor is delisted", async ({ page, context }) => {
  await seedCookies(context, {
    [GAP_STATE_COOKIE]: "all-delisted",
    [DELISTED_COOKIE]: "comp-1",
  });
  await page.goto(REPORT);
  const competitors = section(page, "Competitors");

  await expect(
    competitors
      .getByRole("table", { name: "Visibility and rating" })
      .getByText("(delisted)"),
  ).toBeVisible();
  await expect(
    competitors
      .getByRole("list", { name: "What the listings say" })
      .getByText("(delisted)"),
  ).toBeVisible();
});

test("explains no part of the app that the report does not have", async ({
  page,
}) => {
  await page.goto(REPORT);
  const reading = section(page, "How to read this");

  await expect(reading.getByText("Replies to reviews")).toBeVisible();
  await expect(reading.getByText(/in-app events/)).toHaveCount(0);
});

test("claims nothing about the open actions it leaves out", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [AUDIT_ACTIONS_COOKIE]: "1" });
  await page.goto(REPORT);

  await expect(
    section(page, "Next steps").getByText(
      "No action of high or critical priority to list here.",
    ),
  ).toBeVisible();
});

const palette = async (page: Page) => {
  await page.getByRole("button", { name: "Open command palette" }).click();
  await expect(page.getByRole("option", { name: "Audit" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Apps" })).toBeVisible();
};

test("opens from the overview without printing it", async ({ page }) => {
  await page.goto(`/apps/${APP_1_DETAIL.id}`);
  const link = page.getByRole("link", { name: "Full report" });

  await page.emulateMedia({ media: "print" });
  await expect(link).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  await link.click();
  await expect(page).toHaveURL(REPORT);
  await expect(section(page, "Summary")).toBeVisible();
});

test("opens from the command palette", async ({ page }) => {
  await page.goto(`/apps/${APP_1_DETAIL.id}/keywords`);
  await palette(page);

  await page.getByRole("option", { name: "Full report" }).click();
  await expect(page).toHaveURL(REPORT);
});

test("is not offered for a competitor", async ({ page }) => {
  await page.goto(`/apps/${APP_RIVAL_ID}`);
  await expect(printButton(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Full report" })).toHaveCount(0);

  await palette(page);
  await expect(page.getByRole("option", { name: "Full report" })).toHaveCount(
    0,
  );
});
