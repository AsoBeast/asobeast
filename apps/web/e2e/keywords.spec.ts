import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { KEYWORD_BULK_ADD_LIMIT } from "@asobeast/shared";
import { expect, test } from "./session.mts";
import { hydrated } from "./hydrated.mts";
import {
  chooseKeywordMarket,
  openKeywordFilters,
  showKeywordColumns,
} from "./keyword-controls.mts";
import { seedCookies } from "./routes.mts";
import {
  APP_GP_NO_TERMS_ID,
  NO_APPS_COOKIE,
  PL_HISTORY_COOKIE,
  RANKINGS_FAIL_COOKIE,
  utcDaysAgo,
} from "./fixtures.mts";
import { formatDayMonth } from "../src/lib/format";

test("table renders fixture keywords and distinguishes a paused row", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await expect(page.getByText("Tracking 5 keywords · 4 active")).toBeVisible();
  for (const text of [
    "focus timer Brand keyword",
    "pomodoro Competitor brand keyword",
    "study timer",
    "productivity app",
  ]) {
    await expect(
      page.getByRole("cell", { name: text, exact: true }),
    ).toBeVisible();
  }

  const pausedRow = page.getByRole("row", { name: /time blocking/ });
  await expect(pausedRow).toBeVisible();
  await expect(pausedRow.getByText("Paused")).toBeVisible();
});

test.describe("a keyword awaiting its first check", () => {
  test.beforeEach(async ({ context }) => {
    await seedCookies(context, { e2e_first_check: randomUUID() });
  });

  test("says so and gets its position without a reload", async ({ page }) => {
    await page.goto("/apps/app-1/keywords");

    const fresh = page.getByRole("row", { name: /fresh phrase/ });
    const checking = fresh.getByLabel("Position: checking");
    await expect(checking).toHaveText("Checking…");

    await expect(fresh.getByLabel("Position: checking")).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(fresh.getByText(/^Position 7, /)).toBeAttached();
  });

  test("keeps the dash for a paused keyword that was never checked", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/keywords");

    const dormant = page.getByRole("row", { name: /dormant phrase/ });
    await expect(dormant.getByLabel("Position: not checked yet")).toHaveText(
      "—",
    );
    await expect(dormant.getByLabel("Position: checking")).toHaveCount(0);
  });
});

test("market filter switches to an empty market with an add prompt", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await expect(
    page.getByRole("combobox", { name: "Keyword markets" }),
  ).toHaveText(/^United States/);

  await chooseKeywordMarket(page, /^Poland/);
  await expect(page).toHaveURL(/country=pl/);

  await expect(
    page.getByText(/No keywords tracked in Poland yet/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add keywords" }).first(),
  ).toBeVisible();
});

test("reads an upper case market in the url as that market", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords?country=PL");

  await expect(
    page.getByText(/No keywords tracked in Poland yet/),
  ).toBeVisible();
  await expect(page.getByText(/could not be loaded/)).toHaveCount(0);
});

test("falls back to the default market for a country that is no storefront code", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords?country=ZZZ");

  await expect(
    page.getByRole("combobox", { name: "Keyword markets" }),
  ).toHaveText(/^United States/);
  await expect(page.getByText(/could not be loaded/)).toHaveCount(0);
});

test("clicking a sort header updates the url and reorders rows", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  const firstKeyword = page
    .getByRole("table", { name: /Tracked keywords/ })
    .getByRole("row")
    .nth(1);

  await expect(firstKeyword).toContainText("focus timer");

  await page.getByRole("button", { name: "Popularity", exact: true }).click();

  await expect(page).toHaveURL(/sort=traffic/);
  await expect(firstKeyword).toContainText("pomodoro");
});

const firstDataRow = (page: Page) =>
  page
    .getByRole("table", { name: /Tracked keywords/ })
    .getByRole("row")
    .nth(1);

test("a second click on a sort header flips the direction", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  const popularity = page.getByRole("button", {
    name: "Popularity",
    exact: true,
  });
  await popularity.click();
  await expect(page).toHaveURL(/sort=traffic/);
  await expect(firstDataRow(page)).toContainText("pomodoro");

  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/backend/apps/app-1/keywords")
      requests.push(request.url());
  });

  await popularity.click();

  await expect(page).toHaveURL(/dir=asc/);
  await expect(firstDataRow(page)).toContainText("study timer");
  await expect(
    page
      .getByRole("table", { name: /Tracked keywords/ })
      .getByRole("row")
      .nth(-2),
  ).toContainText("time blocking");
  expect(requests).toEqual([]);
});

test("the reveal column sorts the earliest suggestion first", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await page.getByRole("button", { name: "Columns" }).click();
  await page
    .getByRole("menu")
    .getByRole("menuitemcheckbox", { name: "Reveal" })
    .click();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Reveal", exact: true }).click();

  await expect(page).toHaveURL(/sort=reveal/);
  await expect(firstDataRow(page)).toContainText("focus timer");
  await expect(
    page
      .getByRole("table", { name: /Tracked keywords/ })
      .getByRole("row")
      .nth(2),
  ).toContainText("pomodoro");
});

test("a pasted link with a direction loads in that order and announces it", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords?sort=difficulty&dir=asc");

  await expect(firstDataRow(page)).toContainText("focus timer");
  await expect(
    page.getByRole("columnheader", { name: "Difficulty" }),
  ).toHaveAttribute("aria-sort", "ascending");
  await expect(
    page.getByRole("columnheader", { name: "Popularity" }),
  ).not.toHaveAttribute("aria-sort", /.+/);
});

test("a chosen sort is remembered on a visit without the url param", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await page.getByRole("button", { name: "Popularity", exact: true }).click();
  await expect(page).toHaveURL(/sort=traffic/);
  await expect(firstDataRow(page)).toContainText("pomodoro");

  await page.goto("/apps/app-1/keywords");

  await expect(
    page.getByRole("columnheader", { name: "Popularity" }),
  ).toHaveAttribute("aria-sort", "descending");
  await expect(firstDataRow(page)).toContainText("pomodoro");
});

test("an explicit sort param wins over the remembered sort", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await page.getByRole("button", { name: "Popularity", exact: true }).click();
  await expect(page).toHaveURL(/sort=traffic/);

  await page.goto("/apps/app-1/keywords?sort=keyword");

  await expect(
    page.getByRole("columnheader", { name: "Keyword", exact: true }),
  ).toHaveAttribute("aria-sort", "ascending");
  await expect(
    page.getByRole("columnheader", { name: "Popularity" }),
  ).not.toHaveAttribute("aria-sort", /.+/);
});

test("a direction without a sort names the default sort, not the remembered one", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await page.getByRole("button", { name: "Popularity", exact: true }).click();
  await expect(page).toHaveURL(/sort=traffic/);

  await page.goto("/apps/app-1/keywords?dir=asc");

  await expect(
    page.getByRole("columnheader", { name: "Opportunity" }),
  ).toHaveAttribute("aria-sort", "ascending");
  await expect(
    page.getByRole("columnheader", { name: "Popularity" }),
  ).not.toHaveAttribute("aria-sort", /.+/);
});

test("the keyword, source and weekly change headers sort too", async ({
  page,
}) => {
  await showKeywordColumns(page, ["source"]);
  await page.goto("/apps/app-1/keywords");
  const rows = page
    .getByRole("table", { name: /Tracked keywords/ })
    .getByRole("row");

  await page.getByRole("button", { name: "Keyword", exact: true }).click();
  await expect(page).toHaveURL(/sort=keyword/);
  await expect(rows.nth(1)).toContainText("focus timer");
  await expect(rows.nth(2)).toContainText("pomodoro");
  await expect(rows.nth(-2)).toContainText("time blocking");

  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect(page).toHaveURL(/sort=source/);
  await expect(rows.nth(1)).toContainText("time blocking");
  await expect(rows.nth(-2)).toContainText("focus timer");

  await page.getByRole("button", { name: "Last 7 days", exact: true }).click();
  await expect(page).toHaveURL(/sort=delta7d/);
  await expect(rows.nth(1)).toContainText("focus timer");
  await expect(rows.nth(2)).toContainText("study timer");
  await expect(rows.nth(-2)).toContainText("productivity app");
});

test("a play app shows play installs per search term and sorts by them", async ({
  page,
}) => {
  await page.goto("/apps/app-gp/keywords");
  const table = page.getByRole("table", {
    name: /Play installs per search term/,
  });
  const rows = table.getByRole("row");

  await expect(
    table.getByRole("button", { name: "Installs", exact: true }),
  ).toBeVisible();
  await table.getByRole("button", { name: "About Play installs" }).click();
  await expect(
    page.getByRole("dialog", { name: "Play installs" }),
  ).toContainText("acquisitions and store listing visitors");
  await expect(
    rows
      .filter({ hasText: "lernphasen timer" })
      .getByLabel(
        "180 acquisitions from 2,400 store listing visitors in September 2026",
      ),
  ).toBeVisible();
  await expect(
    rows.filter({ hasText: "fokus app" }).getByLabel("No Play Console data"),
  ).toBeVisible();

  await table.getByRole("button", { name: "Installs", exact: true }).click();
  await expect(page).toHaveURL(/sort=acquisitions/);
  await expect(rows.nth(1)).toContainText("lernphasen timer");
  await expect(rows.nth(2)).toContainText("pomodoro timer");
  await expect(rows.nth(-2)).toContainText("fokus app");
});

test("a dash explains the month whose play report named no search terms", async ({
  page,
}) => {
  await page.goto(`/apps/${APP_GP_NO_TERMS_ID}/keywords`);
  const table = page.getByRole("table", {
    name: /Play installs per search term/,
  });
  const rows = table.getByRole("row");

  await (
    await hydrated(table.getByRole("button", { name: "About Play installs" }))
  ).click();
  await expect(
    page.getByRole("dialog", { name: "Play installs" }),
  ).toContainText("October 2026 report named no search terms");
  await expect(
    rows
      .filter({ hasText: "fokus app" })
      .getByLabel(
        "Google Play Console's October 2026 report named no search terms for this app.",
      ),
  ).toBeVisible();
});

test("an app store app has no play installs column, even from a play sort link", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const table = page.getByRole("table", { name: /Tracked keywords/ });
  const first = await table.getByRole("row").nth(1).textContent();
  await page.goto("/apps/app-1/keywords?sort=acquisitions");

  await expect(table.getByRole("row").nth(1)).toHaveText(first ?? "");
  await expect(
    table.getByRole("columnheader", { name: /Opportunity/ }),
  ).toHaveAttribute("aria-sort", "descending");
  await expect(
    table.getByRole("button", { name: "Installs", exact: true }),
  ).toHaveCount(0);
  await expect(table).not.toHaveAccessibleName(/Play installs/);
});

test("position deltas render arrows, a bare position and the captured-depth marker", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await expect(page.getByLabel("up 2 since yesterday")).toBeVisible();
  await expect(page.getByLabel("down 3 since yesterday")).toBeVisible();

  const unchangedRow = page.getByRole("row", { name: /study timer/ });
  await expect(unchangedRow).toContainText("7");
  await expect(unchangedRow.getByLabel(/since yesterday/)).toHaveCount(0);

  const unrankedRow = page.getByRole("row", { name: /productivity app/ });
  await expect(unrankedRow).toContainText(">200");
});

test("a stale position carries a clock and names the day of its last check", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  const staleRow = page.getByRole("row", { name: /study timer/ });
  const history = staleRow.getByRole("button", {
    name: `Position history: study timer (US), last checked ${formatDayMonth(utcDaysAgo(3))}`,
  });
  await expect(history).toBeVisible();
  await expect(staleRow.locator('[data-slot="stale-check"]')).toHaveText(
    `last checked ${formatDayMonth(utcDaysAgo(3))}`,
  );

  await history.click();
  await expect(page.getByRole("dialog")).toContainText(
    "the checks since then did not finish",
  );
  await page.keyboard.press("Escape");

  for (const fresh of [/focus timer/, /time blocking/]) {
    await expect(
      page
        .getByRole("row", { name: fresh })
        .getByRole("button", { name: /last checked/ }),
    ).toHaveCount(0);
  }
});

test("the seven day delta announces its direction, not only its colour", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await expect(
    page
      .getByRole("row", { name: /focus timer/ })
      .getByLabel("up 7 over 7 days"),
  ).toBeVisible();
  await expect(
    page
      .getByRole("row", { name: /pomodoro/ })
      .getByLabel("down 6 over 7 days"),
  ).toBeVisible();
});

test("volatility column labels low, high and unavailable rows", async ({
  page,
}) => {
  await showKeywordColumns(page, ["volatility"]);
  await page.goto("/apps/app-1/keywords");

  const lowRow = page.getByRole("row", { name: /focus timer/ });
  await expect(lowRow.getByLabel("Low volatility, 8 out of 100")).toBeVisible();

  const highRow = page.getByRole("row", { name: /pomodoro/ });
  await expect(
    highRow.getByLabel("High volatility, 72 out of 100"),
  ).toBeVisible();

  const nullRow = page.getByRole("row", { name: /productivity app/ });
  await expect(nullRow.getByLabel(/volatility, \d+ out of 100/)).toHaveCount(0);
});

const scoreDetails = (page: Page) =>
  page.getByRole("dialog", { name: /scoring details$/ });

test("a row draws its last 7 days and names the top apps of its results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /focus timer/ });

  await expect(
    row.getByRole("img", {
      name: "Position over the last 7 days, from 10 to 3",
    }),
  ).toBeVisible();
  await expect(
    row.getByRole("button", {
      name: "View search results for focus timer",
      exact: true,
    }),
  ).toHaveAccessibleDescription(
    "Top apps: #1 Tomato Clock (competitor), #2 Rival Focus (competitor), #3 Focus Timer (your app)",
  );
  await expect(row.locator('[data-role="own"]')).toHaveCount(1);

  const unranked = page.getByRole("row", { name: /productivity app/ });
  await expect(unranked.locator('[data-slot="position-trend"]')).toHaveCount(0);
  await expect(
    page
      .getByRole("row", { name: /time blocking/ })
      .getByText("No search results from today or yesterday"),
  ).toBeAttached();
});

test("the volatility header sorts and explains itself on a click", async ({
  page,
}) => {
  await showKeywordColumns(page, ["volatility"]);
  await page.goto("/apps/app-1/keywords");

  await (
    await hydrated(page.getByRole("button", { name: "About volatility" }))
  ).click();
  await expect(page.getByRole("dialog", { name: "Volatility" })).toContainText(
    "How much the top 10 changed day to day",
  );
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Volatility", exact: true }).click();
  await expect(page).toHaveURL(/sort=volatility/);
});

test("exporting keywords downloads a bom-prefixed csv", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV of keywords" }).click(),
  ]);

  expect(download.suggestedFilename()).toMatch(
    /^keywords-app-1-\d{4}-\d{2}-\d{2}\.csv$/,
  );
  const content = readFileSync(await download.path(), "utf8");
  expect(content.startsWith("﻿keyword,source,active,position")).toBe(true);
  expect(content.split("\r\n")[0]).toContain(
    "volatility,popularity,difficulty,opportunity",
  );
  expect(content.split("\r\n")[0]).toContain(
    "relevance,added,competitorsInTop10,scoredAt",
  );
  expect(content.split("\r\n")[0]).toContain(",bucket,keywordClass,relevance,");
  const focusTimer = content
    .split("\r\n")
    .find((line) => line.startsWith("focus timer,"));
  expect(focusTimer).toContain(",primary,ownBrand,");
  expect(content.split("\r\n")[0]).toContain(
    "scoredAt,scoringSource,formulaVersion,confidence,capturedAt",
  );
  expect(content).toContain("APPLE_SEARCH_SIGNALS,app-store-v2,HIGH");
  expect(content.split("\r\n")[0]).toContain(
    "suggestReach,serpFlags,officialPopularity,officialPopularityState",
  );
  expect(content.split("\r\n")[0]).toContain(
    ",scoreOutdated,scoreComparability,",
  );
  expect(content).toContain(
    "Apple App Store and Google Play popularity and volume scores use different public signals and are not directly comparable",
  );
  expect(content.split("\r\n")[0].endsWith(",tags,note,country")).toBe(true);
  expect(
    content.split("\r\n").find((line) => line.startsWith("time blocking,")),
  ).toContain(',testing,"Seasonal <push> in May\nKeep for exam season"');
});

test("score details open from the keyboard, stay open and are store specific", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  await page.getByRole("button", { name: "About popularity" }).click();
  await expect(page.getByRole("dialog", { name: "Popularity" })).toContainText(
    "not directly comparable",
  );
  await page.keyboard.press("Escape");

  const appleScore = page
    .getByRole("row", { name: /focus timer/ })
    .getByRole("button", { name: /Popularity 5000.*High confidence/ });
  await appleScore.focus();
  await page.keyboard.press("Enter");
  await expect(scoreDetails(page)).toContainText("App Store search signals");
  await expect(scoreDetails(page)).toContainText("Formula app-store-v2");
  await expect(scoreDetails(page)).toContainText("High confidence");
  await expect(scoreDetails(page)).toContainText(
    "input completeness, not ranking accuracy",
  );
  await expect(scoreDetails(page)).toContainText(
    "Estimated from the first 25 App Store results and search suggestions",
  );
  await expect(scoreDetails(page)).not.toContainText("The store suggests");
  await appleScore.press("Escape");
  await expect(scoreDetails(page)).toHaveCount(0);

  const playScore = page
    .getByRole("row", { name: /pomodoro/ })
    .getByRole("button", { name: /Popularity 9000.*Medium confidence/ });
  await playScore.focus();
  await page.keyboard.press("Enter");
  await expect(scoreDetails(page)).toContainText("Google Play suggest reach");
  await playScore.press("Escape");

  const brandDifficulty = page
    .getByRole("row", { name: /pomodoro/ })
    .getByRole("button", { name: /Difficulty 70.*Medium confidence/ });
  await brandDifficulty.focus();
  await page.keyboard.press("Enter");
  await expect(
    scoreDetails(page).filter({
      hasText: "A brand search: one app dominates this page.",
    }),
  ).toBeVisible();
  await expect(scoreDetails(page).getByRole("listitem").first()).toHaveText(
    "Level: Hard",
  );
  await brandDifficulty.press("Escape");

  const invalidTimeScore = page
    .getByRole("row", { name: /study timer/ })
    .getByRole("button", { name: /Popularity 3000.*Older formula/ });
  await invalidTimeScore.focus();
  await page.keyboard.press("Enter");
  const invalidTimeDetails = scoreDetails(page).filter({
    hasText: "Capture time unavailable",
  });
  await expect(invalidTimeDetails).toBeVisible();
  await expect(invalidTimeDetails).not.toContainText("The store suggests");
  await expect(invalidTimeDetails).toContainText(
    "Scored by an older formula. It is rescored automatically; the new number replaces this one within a day.",
  );
  await invalidTimeScore.press("Escape");

  const opportunityScore = page
    .getByRole("row", { name: /focus timer/ })
    .getByRole("button", { name: /Opportunity \d+, strong\. Derived score/ });
  await opportunityScore.focus();
  await page.keyboard.press("Enter");
  const opportunityDetails = scoreDetails(page).filter({
    hasText: "Calculated from popularity",
  });
  await expect(opportunityDetails).toBeVisible();
  await expect(opportunityDetails).not.toContainText("Formula app-store-v2");
  await expect(opportunityDetails).not.toContainText("confidence");
  await opportunityScore.press("Escape");

  const legacyScore = page
    .getByRole("row", { name: /productivity app/ })
    .getByRole("button", { name: /Popularity 8000.*Older formula/ });
  await legacyScore.focus();
  await page.keyboard.press("Enter");
  await expect(
    scoreDetails(page).filter({
      hasText: "Legacy score — provenance unavailable",
    }),
  ).toBeVisible();

  const unscoredRow = page.getByRole("row", { name: /time blocking/ });
  await expect(
    unscoredRow.getByLabel("Popularity: not scored yet"),
  ).toBeVisible();
});

test("scores and positions carry their grade in colour and in words", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /pomodoro/ });

  const popularity = row.getByRole("button", { name: /^Popularity/ });
  await expect(popularity).toHaveAttribute("data-grade", "strong");
  await expect(popularity).toHaveAccessibleName(
    /Popularity \d+, (strong|fair|weak|poor)\./,
  );
  await expect(popularity).toHaveAccessibleName(
    /Popularity 9000.*Medium confidence/,
  );
  await expect(
    row.getByRole("button", { name: /^Difficulty/ }),
  ).toHaveAttribute("data-grade", "weak");
  await expect(
    row.getByRole("button", { name: /^Difficulty/ }),
  ).toHaveAccessibleName(/Difficulty 70, weak\..*Medium confidence/);
  await expect(
    row.getByRole("button", { name: /^Opportunity/ }),
  ).toHaveAttribute("data-grade", "strong");
  await expect(
    row.locator("[data-grade]", { hasText: "Position 12, weak" }),
  ).toHaveAttribute("data-grade", "weak");
});

test("an unscored keyword grades nothing but its position", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /time blocking/ });

  await expect(row.getByLabel("Popularity: not scored yet")).toBeVisible();
  await expect(
    row.getByLabel("Popularity: not scored yet"),
  ).not.toHaveAttribute("data-grade", /.+/);
  await expect(row.locator("[data-grade]")).toHaveCount(1);
  await expect(
    row.locator("[data-grade]", { hasText: "Position 45, poor" }),
  ).toHaveAttribute("data-grade", "poor");
});

test("searching narrows the rows, counts them and lives in the url", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const rows = page
    .getByRole("table", { name: /Tracked keywords/ })
    .getByRole("row");
  const search = page.getByRole("textbox", { name: "Search keywords" });

  await expect(page.getByText("5 of 5 keywords")).toBeVisible();
  await search.fill("pomo");

  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("pomodoro");
  await expect(page.getByText("1 of 5 keywords")).toBeVisible();
  await expect(page).toHaveURL(/q=pomo/);

  await search.fill("");

  await expect(rows).toHaveCount(7);
  await expect(page).not.toHaveURL(/q=/);
});

test("a search that matches nothing offers to clear the filters", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords?q=zzzz");

  await expect(page.getByText("No keywords match these filters")).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Popularity" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Clear filters" }).click();

  await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByText("5 of 5 keywords")).toBeVisible();
});

test("the export follows the search", async ({ page }) => {
  await page.goto("/apps/app-1/keywords?q=pomo");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV of keywords" }).click(),
  ]);

  const lines = readFileSync(await download.path(), "utf8")
    .split("\r\n")
    .filter((line) => line.length > 0);
  expect(lines).toHaveLength(2);
  expect(lines[1].startsWith("pomodoro,")).toBe(true);
});

test("a source facet narrows the rows and shows a removable chip", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const rows = page
    .getByRole("table", { name: /Tracked keywords/ })
    .getByRole("row");

  await openKeywordFilters(page);

  await page.getByRole("button", { name: "Filter by source" }).click();
  await page.getByRole("option", { name: /Manual/ }).click();
  await page.keyboard.press("Escape");

  await expect(page).toHaveURL(/source=MANUAL/);
  await expect(
    page.getByRole("button", { name: "Filter by source, 1 selected" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("productivity app");
  await expect(page.getByText("Source: Manual")).toBeVisible();

  await page.getByRole("button", { name: "Remove Source: Manual" }).click();

  await expect(page).not.toHaveURL(/source=/);
  await expect(rows).toHaveCount(7);
});

test.describe("the type facet", () => {
  const rowsOf = (page: Page) =>
    page.getByRole("table", { name: /Tracked keywords/ }).getByRole("row");

  test("counts each class, narrows the rows and writes the url", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/keywords");
    const rows = rowsOf(page);

    await openKeywordFilters(page);

    await page.getByRole("button", { name: "Filter by type" }).click();
    await expect(page.getByRole("option")).toHaveText([
      /Own brand\s*1/,
      /Competitor brand\s*1/,
      /Generic\s*3/,
    ]);
    await page.getByRole("option", { name: /Own brand/ }).click();

    await expect(page).toHaveURL(/type=ownBrand/);
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText("focus timer");
    await expect(page.getByText("1 of 5 keywords")).toBeVisible();

    await page.getByRole("option", { name: /Competitor brand/ }).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await expect(page).toHaveURL(/type=ownBrand,competitorBrand/);
    await expect(rows).toHaveCount(4);
    await expect(
      page.getByText("Type: Own brand, Competitor brand"),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Remove Type: Own brand, Competitor brand" })
      .click();

    await expect(page).not.toHaveURL(/type=/);
    await expect(rows).toHaveCount(7);
  });

  test("opens a shared link with the generic rows and the facet ticked", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/keywords?type=generic");

    await expect(rowsOf(page)).toHaveCount(5);
    await expect(page.getByText("Type: Generic")).toBeVisible();
    await openKeywordFilters(page);
    await expect(
      page.getByRole("button", { name: "Filter by type, 1 selected" }),
    ).toBeVisible();
  });

  test("the phone sheet offers the type facet", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/apps/app-1/keywords");
    await page.waitForLoadState("networkidle");

    await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Filter by type" }),
    ).toBeVisible();
  });

  test("a keyword without a class matches no type and shows without one", async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [PL_HISTORY_COOKIE]: "1" });
    const table = page.getByRole("table", { name: /Tracked keywords/ });

    await page.goto("/apps/app-1/keywords?country=pl");
    await expect(table).toContainText("minutnik skupienia");

    await page.goto("/apps/app-1/keywords?country=pl&type=generic");
    await expect(page.getByText("Type: Generic")).toBeVisible();
    await openKeywordFilters(page);
    await expect(table).not.toContainText("minutnik skupienia");
  });
});

test("the status filter keeps paused rows and clear all empties the url", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords?q=tim");
  const rows = page
    .getByRole("table", { name: /Tracked keywords/ })
    .getByRole("row");

  const status = page.getByRole("combobox", { name: "Filter by status" });
  await (
    await hydrated(page.getByRole("button", { name: /^Filters/ }))
  ).click();
  await status.click();
  await page.getByRole("option", { name: "Paused" }).click();
  await page.keyboard.press("Escape");

  await expect(page).toHaveURL(/status=paused/);
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("time blocking");
  await expect(page.getByText("Status: Paused")).toBeVisible();

  await page.getByRole("button", { name: "Clear all" }).click();

  await expect(page).not.toHaveURL(/status=|q=/);
  await expect(rows).toHaveCount(7);
});

test("the market menu names its value before the page hydrates", async ({
  page,
}) => {
  await page.route("**/_next/static/chunks/**", (route) => route.abort());
  await page.goto("/apps/app-1/keywords");

  await expect(
    page.getByRole("combobox", { name: "Keyword markets" }),
  ).toHaveText(/United States\s*5/);
});

test("each width offers one filters button, and widening closes the phone filters onto it", async ({
  page,
}) => {
  const filters = page.getByRole("button", { name: /^Filters/ });
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/apps/app-1/keywords");
  await expect(filters).toHaveCount(1);
  await (await hydrated(filters)).click();
  await expect(sheet).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });

  await expect(sheet).toHaveCount(0);
  await expect(filters).toHaveCount(1);
  await expect(filters).toBeFocused();
});

test("the phone filters open at a width the larger default font keeps narrow", async ({
  page,
}) => {
  const browserSettings = await page.context().newCDPSession(page);
  await browserSettings.send("Page.setFontSizes", {
    fontSizes: { standard: 20 },
  });
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto("/apps/app-1/keywords");

  await (
    await hydrated(page.getByRole("button", { name: /^Filters/ }))
  ).click();

  await expect(page.getByRole("dialog", { name: "Filters" })).toBeVisible();
});

test("a grade facet keeps only rows of that grade", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");
  const table = page.getByRole("table", { name: /Tracked keywords/ });

  await openKeywordFilters(page);

  await page.getByRole("button", { name: "Filter by popularity" }).click();
  await page.getByRole("option", { name: /strong/ }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await expect(page).toHaveURL(/pop=strong/);
  await expect(table.getByRole("row")).toHaveCount(6);
  await expect(table.getByText("time blocking")).toHaveCount(0);
  const popularity = table.getByRole("button", { name: /^Popularity \d+/ });
  await expect(popularity).toHaveCount(4);
  for (const cell of await popularity.all()) {
    await expect(cell).toHaveAttribute("data-grade", "strong");
  }
  await expect(page.getByText("Popularity: strong")).toBeVisible();
});

test("the position facet finds keywords that do not rank", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");
  const rows = page
    .getByRole("table", { name: /Tracked keywords/ })
    .getByRole("row");

  await openKeywordFilters(page);

  await page.getByRole("button", { name: "Filter by position" }).click();
  await page.getByRole("option", { name: /Not ranking/ }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await expect(page).toHaveURL(/pos=unranked/);
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("productivity app");
  await expect(rows.nth(1)).toContainText(">200");
});

test("the columns menu hides a column and remembers it", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");
  const difficultyHeader = page.getByRole("columnheader", {
    name: "Difficulty",
  });
  await expect(difficultyHeader).toBeVisible();

  await page.getByRole("button", { name: "Columns" }).click();
  const menu = page.getByRole("menu");
  await expect(
    menu.getByRole("menuitemcheckbox", { name: "Keyword" }),
  ).toHaveCount(0);
  await expect(
    menu.getByRole("menuitemcheckbox").filter({ hasNotText: "Listing marks" }),
  ).toHaveCount(14);
  await menu.getByRole("menuitemcheckbox", { name: "Difficulty" }).click();
  await page.keyboard.press("Escape");

  await expect(difficultyHeader).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("columnheader", { name: "Popularity" }),
  ).toBeVisible();
  await expect(difficultyHeader).toHaveCount(0);
});

test("a phone starts with the columns that fit and offers the rest", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/apps/app-1/keywords");
  await page.waitForLoadState("networkidle");

  for (const name of ["Keyword", "Position", "Change"]) {
    await expect(
      page.getByRole("columnheader", { name, exact: true }),
    ).toBeVisible();
  }
  for (const name of [
    "Source",
    "Opportunity",
    "Popularity",
    "Difficulty",
    "Last 7 days",
    "Volatility",
  ]) {
    await expect(page.getByRole("columnheader", { name })).toHaveCount(0);
  }

  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Source" }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("columnheader", { name: "Source" }),
  ).toBeVisible();

  await page.getByRole("button", { name: /^Filters/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Filter by source" })
    .click();
  await page.getByRole("option", { name: /Manual/ }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Source: Manual")).toBeVisible();

  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
});

test("bulk actions only reach selected keywords the filters still show", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  await page.getByRole("checkbox", { name: "Select focus timer" }).click();
  await page.getByRole("checkbox", { name: "Select pomodoro" }).click();
  const bulk = page.getByRole("group", { name: "Bulk keyword actions" });
  await expect(bulk).toContainText("2 selected");

  await page.getByRole("textbox", { name: "Search keywords" }).fill("pomo");
  await expect(page).toHaveURL(/q=pomo/);

  await expect(bulk).toContainText("1 selected");
  await expect(
    page.getByRole("checkbox", { name: "Select all keywords" }),
  ).toBeChecked();

  const changes: unknown[] = [];
  await page.route("**/api/backend/apps/app-1/keywords/bulk", (route) => {
    changes.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        action: "pause",
        requested: 1,
        changed: 1,
        unchanged: 0,
        missing: [],
      },
    });
  });
  await bulk.getByRole("button", { name: "Pause" }).click();
  await expect.poll(() => changes.length).toBe(1);
  expect(changes[0]).toEqual({ action: "pause", keywordIds: ["kw-2"] });
});

test("a column shown on a phone does not hide the rest on a wider screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/apps/app-1/keywords");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Source" }).click();
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();

  for (const name of ["Source", "Popularity", "Difficulty", "Last 7 days"]) {
    await expect(page.getByRole("columnheader", { name })).toBeVisible();
  }
});

test("a column hidden on a wide screen stays hidden after a phone change", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/apps/app-1/keywords");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Popularity" }).click();
  await page.keyboard.press("Escape");
  const popularity = page.getByRole("columnheader", { name: "Popularity" });
  await expect(popularity).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Source" }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("columnheader", { name: "Source", exact: true }),
  ).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();

  await expect(
    page.getByRole("columnheader", { name: "Difficulty", exact: true }),
  ).toBeVisible();
  await expect(popularity).toHaveCount(0);
});

test("a queued job says queued, not done", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");

  await page.getByRole("button", { name: "Keyword actions" }).first().click();
  await page.getByRole("menuitem", { name: "Score now" }).click();

  await expect(page.getByText(/^Queued · scoring$/)).toBeVisible();
});

test("the top apps of a row open its search results and take focus back", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /focus timer/ });
  const apps = await hydrated(
    row.getByRole("button", {
      name: "View search results for focus timer",
      exact: true,
    }),
  );

  await apps.click();
  const sheet = page.getByRole("dialog", { name: "Search results" });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/serp=kw-1/);
  await page.keyboard.press("Escape");

  await expect(sheet).toBeHidden();
  await expect(apps).toBeFocused();
});

test("search results opened from the row menu give focus back to the menu", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /focus timer/ });
  const menu = await hydrated(
    row.getByRole("button", { name: "Keyword actions for focus timer" }),
  );
  await expect(
    row.getByRole("button", { name: "View search results for focus timer" }),
  ).toBeVisible();

  await menu.click();
  await page.getByRole("menuitem", { name: "View search results" }).click();
  const sheet = page.getByRole("dialog", { name: "Search results" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(sheet).toBeHidden();
  await expect(menu).toBeFocused();
});

test("a row without fresh results opens them from its menu and takes focus back", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /time blocking/ });
  const menu = await hydrated(
    row.getByRole("button", { name: "Keyword actions for time blocking" }),
  );

  await expect(menu).toBeVisible();
  await menu.click();
  await page.getByRole("menuitem", { name: "View search results" }).click();
  const sheet = page.getByRole("dialog", { name: "Search results" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(sheet).toBeHidden();
  await expect(menu).toBeFocused();
});

test("with the top apps hidden the search results give focus back to the row menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /focus timer/ });
  const menu = await hydrated(
    row.getByRole("button", { name: "Keyword actions for focus timer" }),
  );
  await expect(
    row.getByRole("button", { name: /^View search results/ }),
  ).toHaveCount(0);

  await menu.click();
  await page.getByRole("menuitem", { name: "View search results" }).click();
  const sheet = page.getByRole("dialog", { name: "Search results" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(sheet).toBeHidden();
  await expect(menu).toBeFocused();
});

test("a narrower table gives up the second insight, then the 7 day line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1700, height: 900 });
  await page.goto("/apps/app-1/keywords");
  const row = page.getByRole("row", { name: /pomodoro/ });
  const trend = row.locator('[data-slot="position-trend"]');
  const second = row.getByText("Page 1 close");
  const folded = row.getByText("+1", { exact: true });
  const ownRank = page
    .getByRole("row", { name: /focus timer/ })
    .getByText("you #3", { exact: true });

  await expect(second).toBeVisible();
  await expect(folded).toBeHidden();
  await expect(trend).toBeVisible();
  await expect(ownRank).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 900 });

  await expect(second).toBeHidden();
  await expect(folded).toBeVisible();
  await expect(trend).toBeVisible();
  await expect(ownRank).toBeHidden();

  await page.setViewportSize({ width: 1366, height: 800 });

  await expect(folded).toBeVisible();
  await expect(trend).toBeHidden();
  await expect(row.getByLabel("down 6 over 7 days")).toBeVisible();
});

test("the narrowest table shows a sort arrow only on the sorted column", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/apps/app-1/keywords");
  const header = (name: string) =>
    page.getByRole("columnheader", { name }).locator("svg").first();

  await expect(header("Opportunity")).toBeVisible();
  await expect(header("Position")).toBeHidden();

  await page.getByRole("button", { name: "Position", exact: true }).click();

  await expect(header("Position")).toBeVisible();
  await expect(header("Opportunity")).toBeHidden();
});

const frameOverflow = async (page: Page): Promise<number> => {
  const frame = page
    .getByRole("table", { name: /Tracked keywords/ })
    .locator("xpath=..");
  await expect(frame).toBeVisible();
  return frame.evaluate((node) => node.scrollWidth - node.clientWidth);
};

const TREND_FITS = [
  { days: 7, path: "/apps/app-1/keywords" },
  { days: 30, path: "/apps/app-1/keywords?trend=30d" },
] as const;

for (const width of [1280, 1366, 1440]) {
  for (const { days, path } of TREND_FITS) {
    test(`the default columns fit the table frame at ${width} px with the ${days} day trend`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await expect(
        page
          .getByRole("row", { name: /pomodoro/ })
          .getByLabel(`down 6 over ${days} days`),
      ).toBeAttached();

      expect(await frameOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
}

test("a failed 30 day read keeps the narrowest table inside its frame", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RANKINGS_FAIL_COOKIE]: "1" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/apps/app-1/keywords?trend=30d");

  await expect(
    page.getByRole("row", { name: /pomodoro/ }).getByText("Not loaded"),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("tfoot").getByText("Not loaded")).toBeAttached();

  expect(await frameOverflow(page)).toBeLessThanOrEqual(0);
});

test("the pinned columns leave the source column visible, keep the row menu in reach and share the row tint", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/apps/app-1/keywords");

  const header = page.getByRole("row").first();
  await expect(header).toBeVisible();

  const gaps = await header.evaluate((row) => {
    const cells = [...row.children]
      .slice(0, -1)
      .map((cell) => cell.getBoundingClientRect());
    return cells
      .slice(0, -1)
      .map((cell, index) => Math.round(cells[index + 1].left - cell.right));
  });

  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0);

  const frame = page
    .getByRole("table", { name: /Tracked keywords/ })
    .locator("xpath=..");
  const reach = await page
    .getByRole("button", { name: "Keyword actions for focus timer" })
    .evaluate(
      (menu, box) => {
        const edge = (box as Element).getBoundingClientRect().right;
        return edge - menu.getBoundingClientRect().right;
      },
      await frame.elementHandle(),
    );
  expect(reach).toBeGreaterThanOrEqual(0);

  await page.getByRole("checkbox", { name: "Select focus timer" }).click();

  const backgrounds = await page
    .locator('tr[data-state="selected"]')
    .evaluate((row) => {
      const painted = [...row.children]
        .map((cell) => getComputedStyle(cell).backgroundColor)
        .filter((color) => !color.startsWith("rgba(0, 0, 0, 0"));
      return { row: getComputedStyle(row).backgroundColor, painted };
    });

  expect(backgrounds.painted.length).toBeGreaterThan(0);
  for (const color of backgrounds.painted) {
    expect(color).toBe(backgrounds.row);
  }
});

test.describe("a market typed into the add keywords dialog", () => {
  const typeMarket = async (page: Page, code: string) => {
    await page.goto("/apps/app-1/keywords");
    const add = page.getByRole("button", { name: "Add keywords" }).first();
    await (await hydrated(add)).click();
    await page.getByRole("combobox", { name: "Keyword market" }).click();
    await page.getByRole("option", { name: "Other…" }).click();
    await page
      .getByRole("textbox", { name: "Storefront country code" })
      .fill(code);
    await page
      .getByRole("textbox", { name: "Keywords", exact: true })
      .fill("focus");
  };

  test("refuses a code that is not an app store storefront before sending it", async ({
    page,
  }) => {
    const probes: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/market-availability")) {
        probes.push(request.url());
      }
    });

    await typeMarket(page, "zz");

    const code = page.getByRole("textbox", { name: "Storefront country code" });
    await expect(
      page.getByText("zz is not an App Store storefront"),
    ).toBeVisible();
    await expect(code).toHaveAttribute("aria-invalid", "true");
    await expect(code).toHaveAccessibleDescription(
      "zz is not an App Store storefront",
    );
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Add keywords" }),
    ).toBeDisabled();
    expect(probes.filter((url) => url.includes("country=zz"))).toEqual([]);
  });

  test("accepts an app store storefront outside the offered list", async ({
    page,
  }) => {
    await typeMarket(page, "xk");

    await expect(page.getByText(/is not an App Store storefront/)).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("textbox", { name: "Storefront country code" }),
    ).not.toHaveAttribute("aria-invalid", "true");
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Add keywords" }),
    ).toBeEnabled();
  });
});

test("a row shows three of its tags and names them all", async ({ page }) => {
  await showKeywordColumns(page, ["tags"]);
  await page.goto("/apps/app-1/keywords");

  const tags = page
    .getByRole("row", { name: /focus timer/ })
    .getByRole("group", {
      name: "Tags: core, testing, students, exam season, brand",
    });
  await expect(tags).toBeVisible();
  await expect(tags).toHaveText("core, testing, students+2");
});

const NOTE_NAME = "Note: Seasonal <push> in May Keep for exam season";

test("a note reads as plain text from the keyboard", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");

  const note = page.getByRole("button", { name: NOTE_NAME });
  await note.focus();
  await page.keyboard.press("Enter");

  const popover = page.getByRole("dialog", { name: "Keyword note" });
  await expect(popover).toContainText("Seasonal <push> in May");
  await expect(popover.locator("push")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(note).toBeFocused();
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("a tap opens the note and a second tap closes it", async ({ page }) => {
    await page.goto("/apps/app-1/keywords");

    const note = page.getByRole("button", { name: NOTE_NAME });
    await note.tap();

    const popover = page.getByRole("dialog", { name: "Keyword note" });
    await expect(popover).toBeVisible();
    await expect(popover).toContainText("Keep for exam season");
    await expect(note).toHaveAttribute("aria-expanded", "true");

    await note.tap();
    await expect(popover).toBeHidden();
  });
});

test("clicking the note button shows the note", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");

  await page.getByRole("button", { name: NOTE_NAME }).click();

  await expect(
    page.getByRole("dialog", { name: "Keyword note" }),
  ).toContainText("Seasonal <push> in May");
});

test("a phone hides the tags column and the column menu offers it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/apps/app-1/keywords");
  await page.waitForLoadState("networkidle");

  const header = page.getByRole("columnheader", { name: "Tags", exact: true });
  await expect(header).toHaveCount(0);
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Tags" }).click();
  await page.keyboard.press("Escape");
  await expect(header).toBeVisible();
});

test.describe("the tags facet", () => {
  const rowsOf = (page: import("@playwright/test").Page) =>
    page.getByRole("table", { name: /Tracked keywords/ }).getByRole("row");

  test("keeps only rows carrying the tag and writes it to the url", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/keywords");

    await openKeywordFilters(page);

    await page.getByRole("button", { name: "Filter by tags" }).click();
    await page.getByRole("option", { name: /^core/ }).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await expect(page).toHaveURL(/tag=core/);
    await expect(rowsOf(page)).toHaveCount(4);
    await expect(rowsOf(page).nth(1)).toContainText("focus timer");
    await expect(rowsOf(page).nth(2)).toContainText("pomodoro");
  });

  test("keeps rows carrying either of two tags", async ({ page }) => {
    await page.goto("/apps/app-1/keywords?tag=core,testing");

    await expect(rowsOf(page)).toHaveCount(5);
    await expect(rowsOf(page).filter({ hasText: "time blocking" })).toHaveCount(
      1,
    );
  });

  test("counts tags within the other filters", async ({ page }) => {
    await page.goto("/apps/app-1/keywords?status=paused");

    await openKeywordFilters(page);

    await page.getByRole("button", { name: "Filter by tags" }).click();
    const options = page.getByRole("option");
    await expect(options).toHaveCount(1);
    await expect(options.first()).toContainText("testing");
    await expect(options.first()).toContainText("1");
  });

  test("the chip and clear all remove the tag filter", async ({ page }) => {
    await page.goto("/apps/app-1/keywords?tag=core");

    await page.getByRole("button", { name: "Remove Tag: core" }).click();
    await expect(page).not.toHaveURL(/tag=/);
    await expect(rowsOf(page)).toHaveCount(7);

    await page.goto("/apps/app-1/keywords?tag=core&status=active");
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(page).not.toHaveURL(/tag=|status=/);
  });

  test("the phone sheet offers the tags facet", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/apps/app-1/keywords");
    await page.waitForLoadState("networkidle");

    await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Filter by tags" }),
    ).toBeVisible();
  });

  test("the search box does not match a tag", async ({ page }) => {
    await page.goto("/apps/app-1/keywords?q=brand");

    await expect(
      page.getByText("No keywords match these filters"),
    ).toBeVisible();
  });
});

for (const [where, market] of [
  ["the shown market", null],
  ["a market that is not loaded", /^FR/],
] as const) {
  test(`tells the user an add to ${where} failed while offline instead of waiting for the network`, async ({
    page,
    context,
  }) => {
    await page.goto("/apps/app-1/keywords");
    const add = page.getByRole("button", { name: "Add keywords" }).first();
    await (await hydrated(add)).click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("textbox", { name: "Keywords", exact: true })
      .fill("offline test phrase");

    if (market !== null) {
      await dialog.getByRole("combobox", { name: "Keyword market" }).click();
      await page.getByRole("option", { name: market }).click();
    }

    await context.setOffline(true);
    await dialog.getByRole("button", { name: "Add keywords" }).click();

    await expect(dialog.getByText("Could not add keywords")).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Add keywords" }),
    ).toBeEnabled();
    await context.setOffline(false);
  });
}

test("announces a refusal over the add limit", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");
  const add = page.getByRole("button", { name: "Add keywords" }).first();
  await (await hydrated(add)).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Keywords", exact: true })
    .fill(
      Array.from(
        { length: KEYWORD_BULK_ADD_LIMIT + 1 },
        (_, index) => `phrase ${index}`,
      ).join("\n"),
    );

  await dialog.getByRole("button", { name: "Add keywords" }).click();

  await expect(
    dialog
      .getByRole("alert")
      .filter({ hasText: `One request may add ${KEYWORD_BULK_ADD_LIMIT}` }),
  ).toBeVisible();
});

test("keeps focus in the search field after clearing it from the keyboard", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const search = page.getByRole("textbox", { name: /Search keywords/ });
  await (await hydrated(search)).fill("todo");
  await page.getByRole("button", { name: "Clear search" }).focus();

  await page.keyboard.press("Enter");

  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
});

const rankingsRequests = (page: Page): string[] => {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/api/backend/apps/app-1/rankings"
    ) {
      urls.push(request.url());
    }
  });
  return urls;
};

async function chooseTrendWindow(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemradio", { name: label }).click();
}

test("the trend column reads 7 days without asking for a series", async ({
  page,
}) => {
  const requests = rankingsRequests(page);
  await page.goto("/apps/app-1/keywords");

  const row = page.getByRole("row", { name: /pomodoro/ });
  await expect(
    page.getByRole("button", { name: "Last 7 days", exact: true }),
  ).toBeVisible();
  await expect(row.getByLabel("down 6 over 7 days")).toBeAttached();
  await page.waitForLoadState("networkidle");

  expect(requests).toEqual([]);
});

test("the trend column switches to 30 days through the URL", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1700, height: 900 });
  const requests = rankingsRequests(page);
  await page.goto("/apps/app-1/keywords");
  await hydrated(page.getByRole("button", { name: "Columns" }));

  await chooseTrendWindow(page, "Last 30 days");

  await expect(page).toHaveURL(/trend=30d/);
  await expect(
    page.getByRole("button", { name: "Last 30 days", exact: true }),
  ).toBeVisible();
  const row = page.getByRole("row", { name: /focus timer/ });
  await expect(row.getByLabel("up 7 over 30 days")).toBeAttached();
  await expect(
    row.getByRole("img", {
      name: "Position over the last 30 days, from 10 to 3",
    }),
  ).toBeAttached();
  expect(requests).toHaveLength(1);
  const params = new URL(requests[0]).searchParams;
  expect(params.get("country")).toBe("us");
  expect(params.get("includePaused")).toBe("true");
  expect(params.get("from")).toBe(utcDaysAgo(29));
  expect(params.get("to")).toBe(utcDaysAgo(0));
  await expect(
    page
      .getByRole("row", { name: /time blocking/ })
      .getByRole("img", { name: /Position over the last 30 days/ }),
  ).toBeAttached();

  await page.getByRole("button", { name: "Last 30 days", exact: true }).click();
  await expect(page).toHaveURL(/sort=delta7d/);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Last 30 days", exact: true }),
  ).toBeVisible();
});

test("a row with too few ranked checks says so in text", async ({ page }) => {
  await page.setViewportSize({ width: 1700, height: 900 });
  await page.goto("/apps/app-1/keywords?trend=30d");

  const unranked = page.getByRole("row", { name: /productivity app/ });
  const notice = unranked.getByText("Not enough checks");

  await expect(notice).toBeVisible();
  await expect(unranked.locator('[data-slot="position-trend"]')).toHaveCount(0);
  expect(
    await notice.evaluate((node) => node.scrollWidth - node.clientWidth),
  ).toBeLessThanOrEqual(0);
});

test("a market without keywords asks for no series on the 30 day window", async ({
  page,
}) => {
  const requests = rankingsRequests(page);
  await page.goto("/apps/app-1/keywords?country=gb&trend=30d");

  await expect(page.getByText(/No keywords tracked/i).first()).toBeVisible();
  await page.waitForLoadState("networkidle");

  expect(requests).toEqual([]);
});

test("a hidden trend column asks for no series on the 30 day window", async ({
  page,
}) => {
  await page.addInitScript(() =>
    window.localStorage.setItem(
      "asobeast.columns.keywords",
      JSON.stringify({ delta7d: false }),
    ),
  );
  const requests = rankingsRequests(page);
  await page.goto("/apps/app-1/keywords?trend=30d");

  await expect(page.getByRole("row", { name: /pomodoro/ })).toBeVisible();
  await page.waitForLoadState("networkidle");

  expect(requests).toEqual([]);
});

test("a failed 30 day read says so and retries", async ({ page, context }) => {
  await seedCookies(context, { [RANKINGS_FAIL_COOKIE]: "1" });
  await page.goto("/apps/app-1/keywords?trend=30d");

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Could not load the 30 day trend." }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("row", { name: /pomodoro/ }).getByText("Not loaded"),
  ).toBeVisible();

  await context.clearCookies({ name: RANKINGS_FAIL_COOKIE });
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Could not load the 30 day trend.")).toBeHidden();
  await expect(
    page
      .getByRole("row", { name: /pomodoro/ })
      .getByLabel("down 6 over 30 days"),
  ).toBeAttached();
});

test.describe("a keyword whose search lists no apps", () => {
  test.beforeEach(async ({ context }) => {
    await seedCookies(context, { [NO_APPS_COOKIE]: "1" });
  });

  test("the position cell reads No apps with the sentence in its name", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/keywords");

    const row = page.getByRole("row", { name: /productivity app/ });
    await expect(
      row.locator('[title="The store lists no apps for this search"]'),
    ).toBeVisible();
    await expect(row).toHaveAccessibleName(
      /No apps: The store lists no apps for this search/,
    );
    await expect(row.getByText("No apps", { exact: true })).toBeVisible();
    await expect(row.getByText(">200")).toHaveCount(0);
  });

  test("the csv export writes No apps in that row", async ({ page }) => {
    await page.goto("/apps/app-1/keywords");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export CSV of keywords" }).click(),
    ]);
    const content = readFileSync(await download.path(), "utf8");

    expect(content).toContain("productivity app,MANUAL,true,No apps,");
  });
});

test("the keyword csv keeps the bound without a result count", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV of keywords" }).click(),
  ]);
  const content = readFileSync(await download.path(), "utf8");

  expect(content).toContain("productivity app,MANUAL,true,>200,");
});
