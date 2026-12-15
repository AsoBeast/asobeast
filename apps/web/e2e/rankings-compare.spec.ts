import type { Page } from "@playwright/test";
import type { RankingsComparison } from "@asobeast/shared";
import { expect, test } from "./session.mts";
import { utcDaysAgo } from "./fixtures.mts";
import { holdRequest, pressFromKeyboard } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { COMPARE_FROM_DAYS_AGO } from "./rankings-fixtures.mts";
import {
  CHANGES_STATE_COOKIE,
  RIVAL_FLOOD_OWN_DAYS_AGO,
} from "./changes-fixtures.mts";
import { seedCookies } from "./routes.mts";
import { formatDay, formatDayMonth } from "../src/lib/format";

const COMPARE_URL = "/apps/app-1/rankings?view=compare";
const FROM_DAY = utcDaysAgo(COMPARE_FROM_DAYS_AGO);
const TO_DAY = utcDaysAgo(0);

const side = (page: Page, label: "From" | "To") =>
  page.getByRole("group", { name: label, exact: true });

const pickerOf = (page: Page, label: "From" | "To", day: string) =>
  side(page, label).getByRole("button", {
    name: `Captured day, ${formatDay(day)}`,
  });

const previousDay = (page: Page, label: "From" | "To") =>
  side(page, label).getByRole("button", { name: "Previous captured day" });

const viewTab = (page: Page, name: string) =>
  page
    .getByRole("tablist", { name: "Positions view" })
    .getByRole("tab", { name });

test("opens the compare view and names the days it read", async ({ page }) => {
  await page.goto(COMPARE_URL);

  await expect(viewTab(page, "Compare")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(pickerOf(page, "From", FROM_DAY)).toBeVisible();
  await expect(pickerOf(page, "To", TO_DAY)).toBeVisible();
  await expect(
    page.getByText(
      `Comparing ${formatDay(FROM_DAY)} with ${formatDay(TO_DAY)}`,
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "5 selected" })).toHaveCount(0);
});

test("names the day it read when the day asked for had no check", async ({
  page,
}) => {
  const asked = utcDaysAgo(COMPARE_FROM_DAYS_AGO - 1);
  await page.goto(`${COMPARE_URL}&compareFrom=${asked}`);

  await expect(pickerOf(page, "From", FROM_DAY)).toBeVisible();
  await expect(
    page.getByText(
      `${formatDay(asked)} had no check, so ${formatDay(FROM_DAY)} is shown`,
    ),
  ).toBeVisible();
});

test("reads the default days for an old link the api cannot answer", async ({
  page,
}) => {
  await page.goto(`${COMPARE_URL}&compareFrom=${utcDaysAgo(400)}`);

  await expect(pickerOf(page, "From", FROM_DAY)).toBeVisible();
  await expect(pickerOf(page, "To", TO_DAY)).toBeVisible();
  await expect(page.getByRole("tab", { name: /Entered top 10/ })).toBeVisible();
});

test("reads the default from day for a link with its days reversed", async ({
  page,
}) => {
  await page.goto(
    `${COMPARE_URL}&compareFrom=${TO_DAY}&compareTo=${utcDaysAgo(2)}`,
  );

  await expect(pickerOf(page, "To", utcDaysAgo(2))).toBeVisible();
  await expect(page.getByRole("tab", { name: /Entered top 10/ })).toBeVisible();
});

test("keeps the chosen days in the address and after a reload", async ({
  page,
}) => {
  const earlier = utcDaysAgo(1);
  await page.goto(COMPARE_URL);
  await expect(pickerOf(page, "To", TO_DAY)).toBeVisible();

  await pressFromKeyboard(previousDay(page, "To"));

  await expect(page).toHaveURL(new RegExp(`compareTo=${earlier}`));
  await expect(page).toHaveURL(new RegExp(`compareFrom=${FROM_DAY}`));
  await expect(pickerOf(page, "To", earlier)).toBeVisible();

  await page.reload();

  await expect(pickerOf(page, "To", earlier)).toBeVisible();
  await expect(pickerOf(page, "From", FROM_DAY)).toBeVisible();
});

test("keeps the pair ordered when the to day moves before the from day", async ({
  page,
}) => {
  const fromDay = utcDaysAgo(5);
  await page.goto(
    `${COMPARE_URL}&compareFrom=${fromDay}&compareTo=${utcDaysAgo(4)}`,
  );
  await expect(pickerOf(page, "To", utcDaysAgo(4))).toBeVisible();

  await pressFromKeyboard(previousDay(page, "To"));

  await expect(page).toHaveURL(new RegExp(`compareFrom=${fromDay}`));
  await expect(page).toHaveURL(new RegExp(`compareTo=${fromDay}`));
  await expect(pickerOf(page, "To", fromDay)).toBeVisible();
  await expect(pickerOf(page, "From", fromDay)).toBeVisible();
});

test("shows no movement when both days read one check", async ({ page }) => {
  await page.goto(`${COMPARE_URL}&compareFrom=${TO_DAY}&compareTo=${TO_DAY}`);

  await expect(pickerOf(page, "From", TO_DAY)).toBeVisible();
  await expect(page.getByRole("tab", { name: /Entered top 10/ })).toHaveCount(
    0,
  );
  await expect(page.getByText("18.4")).toHaveCount(0);
});

test("goes back to the chart view and keeps the compare days", async ({
  page,
}) => {
  const days = `compareFrom=${utcDaysAgo(7)}&compareTo=${utcDaysAgo(2)}`;
  await page.goto(`${COMPARE_URL}&${days}`);
  await expect(pickerOf(page, "To", utcDaysAgo(2))).toBeVisible();

  await viewTab(page, "Chart").click();

  await expect(page).not.toHaveURL(/view=/);
  await expect(page).toHaveURL(new RegExp(days));
  await expect(
    page.getByRole("region", { name: "Keyword rank positions" }),
  ).toBeVisible();
  await expect(side(page, "To")).toHaveCount(0);

  await viewTab(page, "Compare").click();

  await expect(pickerOf(page, "From", utcDaysAgo(7))).toBeVisible();
  await expect(pickerOf(page, "To", utcDaysAgo(2))).toBeVisible();
});

test("keeps focus on the picker while a new day loads", async ({ page }) => {
  await page.goto(COMPARE_URL);
  await expect(pickerOf(page, "To", TO_DAY)).toBeVisible();
  const held = await holdRequest(page, /\/rankings\/compare/, "GET");
  const previous = previousDay(page, "To");

  await pressFromKeyboard(previous);

  await expect(page).toHaveURL(new RegExp(`compareTo=${utcDaysAgo(1)}`));
  await expect(previous).toBeFocused();
  held.release();
  await expect(pickerOf(page, "To", utcDaysAgo(1))).toBeVisible();
  await expect(previous).toBeFocused();
});

test("keeps the from day picked while the next pair still loads", async ({
  page,
}) => {
  const days = `compareFrom=${utcDaysAgo(5)}&compareTo=${utcDaysAgo(2)}`;
  await page.goto(`${COMPARE_URL}&${days}`);
  await expect(pickerOf(page, "From", utcDaysAgo(5))).toBeVisible();
  const held = await holdRequest(page, /\/rankings\/compare/, "GET");

  await pressFromKeyboard(previousDay(page, "From"));
  await expect(page).toHaveURL(new RegExp(`compareFrom=${utcDaysAgo(6)}`));
  await pressFromKeyboard(previousDay(page, "To"));

  await expect(page).toHaveURL(new RegExp(`compareTo=${utcDaysAgo(3)}`));
  await expect(page).toHaveURL(new RegExp(`compareFrom=${utcDaysAgo(6)}`));
  held.release();
  await expect(pickerOf(page, "From", utcDaysAgo(6))).toBeVisible();
  await expect(pickerOf(page, "To", utcDaysAgo(3))).toBeVisible();
});

test("steps one day per press while the next pair still loads", async ({
  page,
}) => {
  await page.goto(COMPARE_URL);
  await expect(pickerOf(page, "To", TO_DAY)).toBeVisible();
  const held = await holdRequest(page, /\/rankings\/compare/, "GET");

  await pressFromKeyboard(previousDay(page, "To"));
  await expect(page).toHaveURL(new RegExp(`compareTo=${utcDaysAgo(1)}`));
  await pressFromKeyboard(previousDay(page, "To"));

  await expect(page).toHaveURL(new RegExp(`compareTo=${utcDaysAgo(2)}`));
  held.release();
  await expect(pickerOf(page, "To", utcDaysAgo(2))).toBeVisible();
});

test("names the day when every check came after it", async ({ page }) => {
  const day = utcDaysAgo(40);
  await page.goto(`${COMPARE_URL}&compareTo=${day}`);

  await expect(
    page.getByText(`No check on or before ${formatDay(day)}`),
  ).toBeVisible();
  await expect(page.getByText("No checks yet")).toHaveCount(0);
});

test("names the last check of the app beside an older comparison", async ({
  page,
}) => {
  await page.goto(`${COMPARE_URL}&compareTo=${utcDaysAgo(3)}`);

  await expect(
    page.getByText(`Last check ${formatDay(TO_DAY)}`, { exact: true }),
  ).toBeVisible();
});

test("shows no checks yet for an app whose keywords were never checked", async ({
  page,
}) => {
  await page.goto("/apps/app-unchecked/rankings?view=compare");

  await expect(page.getByText("No checks yet")).toBeVisible();
});

test("asks an app without keywords to track some", async ({ page }) => {
  await page.goto("/apps/app-2/rankings?view=compare");

  await expect(page.getByText("No keywords tracked yet")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Go to keywords" }),
  ).toBeVisible();
});

test("names a market without keywords", async ({ page }) => {
  await page.goto("/apps/app-unchecked/rankings?view=compare&country=de");

  await expect(
    page.getByText("No keywords tracked in Germany yet"),
  ).toBeVisible();
});

test("compares the rank bands and figures of both days", async ({ page }) => {
  await page.goto(COMPARE_URL);

  const bars = page.locator('[data-slot="rank-band-bar"]');
  await expect(bars).toHaveCount(2);
  await expect(bars.first()).toHaveAccessibleName(
    "Rank bands: 0 at #1, 0 at #2–3, 2 at #4–10, 1 at #11–50, 1 at #51+, 1 unranked",
  );
  await expect(bars.last()).toHaveAccessibleName(
    "Rank bands: 0 at #1, 1 at #2–3, 2 at #4–10, 1 at #11–50, 0 at #51+, 2 unranked",
  );
  const figures = page.locator("dl").filter({ hasText: "Average position" });
  await expect(figures.locator("dt")).toHaveText([
    "Ranked",
    "Top 10",
    "Visibility",
    "Average position",
  ]);
  await expect(page.getByText("6 keywords · 1 unchecked")).toBeVisible();
  await expect(page.getByText("6 keywords · 1 new")).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: `up 12.0 since ${formatDayMonth(FROM_DAY)}`,
    }),
  ).toBeVisible();
});

const listTab = (page: Page, name: string) =>
  page
    .getByRole("tablist", { name: "Keywords that moved" })
    .getByRole("tab", { name });

const keywordRow = (page: Page, text: string) =>
  page.getByRole("link", { name: new RegExp(`^${text}`) });

test("lists the keywords that entered the top 10 and the new one", async ({
  page,
}) => {
  await page.goto(COMPARE_URL);

  await expect(listTab(page, "Entered top 10 · 3")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(keywordRow(page, "focus timer")).toContainText("14 → 3");
  await expect(keywordRow(page, "study timer")).toContainText(">200 → 7");
  await expect(keywordRow(page, "deep work")).toContainText("New → 9");
  await expect(keywordRow(page, "deep work")).toContainText("new keyword");
});

test("prints a lost keyword with its depth and a no apps check", async ({
  page,
}) => {
  await page.goto(COMPARE_URL);

  await listTab(page, "Left top 10 · 2").click();
  await expect(keywordRow(page, "focus music")).toContainText("4 → >200");
  await expect(keywordRow(page, "pomodoro")).toContainText("6 → 12");

  await listTab(page, "Stopped ranking · 2").click();
  await expect(keywordRow(page, "productivity app")).toContainText(
    "55 → No apps",
  );
});

test("keeps the chosen list in the address", async ({ page }) => {
  await page.goto(COMPARE_URL);

  await listTab(page, "Stopped ranking · 2").click();
  await expect(page).toHaveURL(/compareList=unranked/);

  await page.reload();

  await expect(listTab(page, "Stopped ranking · 2")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await listTab(page, "Entered top 10 · 3").click();
  await expect(page).not.toHaveURL(/compareList=/);
});

test("opens a keyword's chart from the list", async ({ page }) => {
  await page.goto(COMPARE_URL);

  await keywordRow(page, "focus timer").click();

  await expect(page).toHaveURL(/\/apps\/app-1\/rankings\?keywords=kw-1$/);
  await expect(page.getByRole("button", { name: "1 selected" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Keyword rank positions" }),
  ).toBeVisible();
});

test("lists the changes and annotations between the days", async ({ page }) => {
  await page.goto(COMPARE_URL);

  const between = page.getByRole("region", { name: "Between these days" });
  await expect(between.getByRole("listitem")).toHaveCount(3);
  await expect(between.getByRole("listitem").nth(0)).toContainText("Title");
  await expect(between.getByRole("listitem").nth(0)).toContainText(
    "Focus Timer Pro",
  );
  await expect(between.getByRole("listitem").nth(1)).toContainText(
    "Release 5.18.0",
  );
  await expect(between.getByRole("listitem").nth(2)).toContainText("Subtitle");
});

test("fits the compare view on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(COMPARE_URL);
  await expect(keywordRow(page, "focus timer")).toBeVisible();

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

const presetButton = (page: Page) =>
  page.getByRole("button", { name: "Before my last update" });

test("compares from the day before the last update", async ({ page }) => {
  const days = `compareFrom=${utcDaysAgo(7)}&compareTo=${utcDaysAgo(3)}`;
  await page.goto(`${COMPARE_URL}&${days}`);
  await expect(pickerOf(page, "To", utcDaysAgo(3))).toBeVisible();
  await expect(presetButton(page)).not.toHaveAttribute("aria-disabled");

  await presetButton(page).click();

  await expect(page).toHaveURL(new RegExp(`compareFrom=${utcDaysAgo(2)}`));
  await expect(page).not.toHaveURL(/compareTo=/);
  await expect(pickerOf(page, "From", utcDaysAgo(2))).toBeVisible();
  await expect(pickerOf(page, "To", TO_DAY)).toBeVisible();
  await expect(presetButton(page)).toBeFocused();

  await page.goBack();

  await expect(page).toHaveURL(new RegExp(days));
  await expect(pickerOf(page, "To", utcDaysAgo(3))).toBeVisible();
});

test("finds the last update behind many competitor changes", async ({
  context,
  page,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "rivalFlood" });
  await page.goto(COMPARE_URL);
  await expect(presetButton(page)).not.toHaveAttribute("aria-disabled");

  await presetButton(page).click();

  await expect(page).toHaveURL(
    new RegExp(`compareFrom=${utcDaysAgo(RIVAL_FLOOD_OWN_DAYS_AGO + 1)}`),
  );
});

test("offers the preset only when the listing changed", async ({ page }) => {
  await page.goto("/apps/app-2/rankings?view=compare");
  await expect(page.getByText("No keywords tracked yet")).toBeVisible();

  await expect(presetButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(presetButton(page)).toHaveAccessibleDescription(
    "No change to your home listing in the last 365 days",
  );
  await pressFromKeyboard(presetButton(page));

  await expect(presetButton(page)).toBeFocused();
  await expect(page).not.toHaveURL(/compareFrom=/);
});

test("says when the listing changes could not be read", async ({ page }) => {
  await page.route(/\/apps\/app-1\/changes/, (route) =>
    route.fulfill({ status: 500, json: { message: "Unavailable" } }),
  );
  await page.goto(COMPARE_URL);

  await expect(presetButton(page)).toHaveAccessibleDescription(
    "Your listing changes could not be loaded",
    { timeout: 15_000 },
  );
});

test("wraps a long annotation label on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto(COMPARE_URL);
  await expect(pickerOf(page, "To", TO_DAY)).toBeVisible();
  await page.route(
    /\/rankings\/compare/,
    async (route) => {
      const response = await route.fetch();
      const comparison = (await response.json()) as RankingsComparison;
      await route.fulfill({
        response,
        json: {
          ...comparison,
          annotations: comparison.annotations.map((annotation) => ({
            ...annotation,
            label: "Release".repeat(20),
          })),
        },
      });
    },
    { times: 1 },
  );

  await pressFromKeyboard(previousDay(page, "To"));

  const label = page.getByText("Release".repeat(20));
  await expect(label).toBeVisible();
  const panel = page.getByRole("region", { name: "Between these days" });
  const [labelBox, panelBox] = [
    await label.boundingBox(),
    await panel.boundingBox(),
  ];
  expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(
    panelBox!.x + panelBox!.width + 1,
  );
});

test("exports the comparison as a csv", async ({ page }) => {
  await page.goto(COMPARE_URL);
  const exportButton = await hydrated(
    page.getByRole("button", { name: "Export CSV of the rankings comparison" }),
  );
  const download = page.waitForEvent("download");

  await exportButton.click();

  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    new RegExp(`^rankings-compare-app-1-${FROM_DAY}-${TO_DAY}-.+\\.csv$`),
  );
  const path = await file.path();
  const { readFileSync } = await import("node:fs");
  const [header, first] = readFileSync(path, "utf8")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/);
  expect(header).toBe("list,keyword,country,from,to,new");
  expect(first).toBe("Entered top 10,focus timer,us,14,3,");
});
