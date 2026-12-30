import type { Page } from "@playwright/test";
import { PLAY_NEW_AVERAGE } from "./fixtures.mts";
import {
  COMPARED_THEMES_COOKIE,
  HISTOGRAM_FAILING_COOKIE,
  RATINGS_HISTORY_COOKIE,
} from "./reviews-fixtures.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const REVIEWS = "/apps/app-1/reviews";

test("the page opens with what arrived, what waits and how the rating moved", async ({
  page,
}) => {
  await page.goto(REVIEWS);

  await expect(
    page.getByText("1 new review since yesterday. 3 need a reply. Rating 4."),
  ).toBeVisible();
});

test("an app with nothing stored says so and draws no side panels", async ({
  page,
}) => {
  await page.goto("/apps/app-2/reviews");

  await expect(
    page.getByText(
      "No reviews or ratings are stored yet. They are read on the daily run.",
    ),
  ).toBeVisible();
  await expect(page.getByText("No reviews stored yet")).toBeVisible();
  expect(
    await page.getByRole("heading", { name: "Ratings distribution" }).count(),
  ).toBe(0);
  expect(
    await page.getByRole("heading", { name: "Rating by version" }).count(),
  ).toBe(0);
});

test("the ratings figure switches the chart to new ratings and keeps it on reload", async ({
  page,
}) => {
  await page.goto(REVIEWS);
  const figures = page.getByRole("group", { name: "Ratings figures" });
  const rating = figures.getByRole("button", { name: /^Rating\b(?!s)/ });
  const ratings = figures.getByRole("button", { name: /^Ratings/ });

  await expect(rating).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("region", { name: "Average rating over time" }),
  ).toBeVisible();

  await ratings.click();

  await expect(page).toHaveURL(/ratingsView=volume/);
  await expect(ratings).toHaveAttribute("aria-pressed", "true");
  await expect(ratings).toBeFocused();
  await expect(
    page.getByRole("region", { name: "New ratings between daily reads" }),
  ).toBeVisible();

  await page.reload();

  await expect(
    page.getByRole("region", { name: "New ratings between daily reads" }),
  ).toBeVisible();
});

test("a version row filters the list to that version and clears it again", async ({
  page,
}) => {
  await page.goto(REVIEWS);
  const versions = page.getByRole("region", { name: "Rating by version" });
  const older = versions.getByRole("button", { name: /^v3\.4\.0, 2 reviews/ });

  await expect(
    versions.getByRole("button", {
      name: "v3.4.1, 3 reviews, average rating 4.3, fair",
    }),
  ).toBeVisible();
  await expect(versions.getByText("From all 5 reviews")).toBeVisible();

  await older.click();

  await expect(page).toHaveURL(/version=3\.4\.0/);
  await expect(older).toHaveAttribute("aria-pressed", "true");
  await expect(older).toBeFocused();
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(
    page.getByRole("combobox", { name: "Filter by version" }),
  ).toHaveText("v3.4.0");

  await older.click();

  await expect(page).not.toHaveURL(/version=/);
  await expect(page.getByRole("article")).toHaveCount(5);
});

test("the version panel says when it reads only the newest reviews", async ({
  page,
}) => {
  await page.goto("/apps/app-long/reviews");

  await expect(
    page
      .getByRole("region", { name: "Rating by version" })
      .getByText("From the 50 newest of 60 reviews"),
  ).toBeVisible();
});

test("the distribution names its total, the day it was read and the low share", async ({
  page,
}) => {
  await page.goto(REVIEWS);
  const distribution = page.getByRole("region", {
    name: "Ratings distribution",
  });

  await expect(distribution.getByText(/^23,720 ratings · read /)).toContainText(
    "3.1% at two stars or less",
  );
  await expect(distribution.getByRole("listitem")).toHaveCount(5);
});

test("a history of two reads shows the latest figure instead of a chart", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "short" });
  await page.goto(REVIEWS);

  await expect(page.getByText("Latest average rating")).toBeVisible();
  await expect(
    page.getByText("A trend line needs a few more daily snapshots."),
  ).toBeVisible();

  await page
    .getByRole("group", { name: "Ratings figures" })
    .getByRole("button", { name: /^Ratings/ })
    .click();

  await expect(page.getByText("Ratings so far")).toBeVisible();
});

test("a falling rating reads down in the sentence and on the figure", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "drop" });
  await page.goto(REVIEWS);

  await expect(
    page.getByText(/Rating 4\.2, down 0\.35 over 7 days\./),
  ).toBeVisible();
  await expect(
    page
      .getByRole("group", { name: "Ratings figures" })
      .getByRole("button", { name: /^Rating\b(?!s)/ }),
  ).toContainText("-0.35");
});

test("a single read of the ratings shows the count instead of an empty chart", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "single" });
  await page.goto(`${REVIEWS}?ratingsView=volume`);

  await expect(page.getByText("Ratings so far")).toBeVisible();
  expect(await page.getByText("No ratings history yet").count()).toBe(0);
});

test("the reply status switch moves by arrow keys and filters on Enter only", async ({
  page,
}) => {
  await page.goto(REVIEWS);
  const tabs = page.getByRole("tablist", { name: "Reply status" });

  await tabs.getByRole("tab", { name: /All/ }).focus();
  await page.keyboard.press("ArrowRight");

  await expect(tabs.getByRole("tab", { name: /Needs reply/ })).toBeFocused();
  await expect(tabs.getByRole("tab", { name: /All/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(tabs.getByRole("tab", { name: /Needs reply/ })).toHaveAttribute(
    "aria-selected",
    "false",
  );

  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/replyState=needs_reply/);
  await expect(page).toHaveURL(/sort=lowest/);
  await expect(tabs.getByRole("tab", { name: /Needs reply/ })).toBeFocused();
});

test("the panels read in the order they stack on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(REVIEWS);

  const panels = [
    page.getByRole("group", { name: "Ratings figures" }),
    page.getByRole("tablist", { name: "Reply status" }),
    page.getByRole("region", { name: "Ratings distribution" }),
    page.getByRole("region", { name: "Rating by version" }),
    page.getByRole("region", { name: "What people mention" }),
  ];

  await expect(async () => {
    const tops = await Promise.all(
      panels.map((panel) =>
        panel.evaluate((node) => node.getBoundingClientRect().top),
      ),
    );
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  }).toPass();
});

test("a play app with five reply states fits a 320px phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/apps/app-gp/reviews");
  const tabs = page
    .getByRole("tablist", { name: "Reply status" })
    .getByRole("tab");
  await expect(tabs).toHaveCount(5);

  const rights = await tabs.evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().right),
  );
  const infoRight = await page
    .getByRole("button", { name: "About reply status" })
    .evaluate((node) => node.getBoundingClientRect().right);
  const titleWidth = await page
    .getByText("Stürzt ab")
    .evaluate((node) => node.getBoundingClientRect().width);

  expect(Math.max(...rights, infoRight)).toBeLessThanOrEqual(320);
  expect(titleWidth).toBeGreaterThan(80);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("a failing distribution request keeps the reviews page and offers a retry", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [HISTOGRAM_FAILING_COOKIE]: "1" });
  await page.goto(REVIEWS);
  const distribution = page.getByRole("region", {
    name: "Ratings distribution",
  });

  await expect(
    distribution
      .getByRole("alert")
      .filter({ hasText: "Could not load the ratings distribution." }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("article")).toHaveCount(5);

  await context.clearCookies({ name: HISTOGRAM_FAILING_COOKIE });
  const retry = distribution.getByRole("button", { name: "Retry" });
  await retry.focus();
  await page.keyboard.press("Enter");

  await expect(distribution.getByRole("listitem")).toHaveCount(5);
});

const newRatingsSentence = (page: Page, comparison: string) =>
  page.locator("p", { hasText: `over 30 days, ${comparison} your overall` });

test("draws the new ratings average beside the overall average", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "growth" });
  await page.goto(REVIEWS);
  const chart = page.getByRole("region", { name: "Average rating over time" });
  const legend = chart.getByRole("list", { name: "Charted series" });

  await expect(chart.locator(".recharts-line")).toHaveCount(2);
  await expect(legend.getByRole("listitem")).toHaveText([
    "Average rating",
    "New ratings, 7 day average",
  ]);
});

test("says how new ratings compare with the overall average", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "growth" });
  await page.goto(REVIEWS);
  const sentence = newRatingsSentence(page, "above");

  await expect(sentence).toContainText("New ratings average");
  await expect(
    sentence.locator("[data-grade]", {
      hasText: "New ratings average 4.7, strong",
    }),
  ).toBeVisible();
  await expect(
    sentence.locator("[data-grade]", { hasText: "Overall average 4.4, fair" }),
  ).toBeVisible();
  await expect(
    sentence.getByRole("button", { name: "About the new ratings average" }),
  ).toBeVisible();
});

test("keeps the new ratings sentence in the volume view", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "growth" });
  await page.goto(`${REVIEWS}?ratingsView=volume`);

  await expect(
    page.getByRole("region", { name: "New ratings between daily reads" }),
  ).toBeVisible();
  await expect(newRatingsSentence(page, "above")).toBeVisible();
});

test("says when there are too few new ratings", async ({ page, context }) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "thin" });
  await page.goto(REVIEWS);

  await expect(
    page.getByText(
      "Too few new ratings over 30 days to work out their average.",
    ),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Average rating over time" })
      .locator(".recharts-line"),
  ).toHaveCount(1);
});

test("reads the new ratings average across a reset", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "reset" });
  await page.goto(REVIEWS);

  await expect(
    newRatingsSentence(page, "above").locator("[data-grade]", {
      hasText: "New ratings average 4.6, strong",
    }),
  ).toBeVisible();
  const lines = page
    .getByRole("region", { name: "Average rating over time" })
    .locator(".recharts-line-curve");
  await expect(lines).toHaveCount(2);
  const newLine = await lines.nth(1).getAttribute("d");
  expect(newLine?.match(/M/g)).toHaveLength(2);
});

const PLAY_REVIEWS = "/apps/app-gp/reviews";

const averageChart = (page: Page) =>
  page.getByRole("region", { name: "Average rating over time" });

const playFigure = new RegExp(
  `New ratings average ${PLAY_NEW_AVERAGE.toFixed(1)}, \\w+`,
);

test("draws the new ratings average beside the overall average on Google Play", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "playGrowth" });
  await page.goto(PLAY_REVIEWS);
  const chart = averageChart(page);

  await expect(chart.locator(".recharts-line")).toHaveCount(2);
  await expect(
    chart.getByRole("list", { name: "Charted series" }).getByRole("listitem"),
  ).toHaveText(["Average rating", "New ratings, 7 day average"]);
});

test("says how new ratings compare with the overall average on Google Play", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "playGrowth" });
  await page.goto(PLAY_REVIEWS);
  const sentence = newRatingsSentence(page, "above");

  await expect(
    sentence.locator("[data-grade]", { hasText: playFigure }),
  ).toBeVisible();
  const help = sentence.getByRole("button", {
    name: "About the new ratings average",
  });
  await expect(help).toBeVisible();
  await help.click();
  await expect(
    page.getByText(/worked out from the number of ratings at each star/),
  ).toBeVisible();
});

test("reads the new ratings average across a reset on Google Play", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "playReset" });
  await page.goto(PLAY_REVIEWS);

  await expect(
    newRatingsSentence(page, "above").locator("[data-grade]", {
      hasText: playFigure,
    }),
  ).toBeVisible();
  const lines = averageChart(page).locator(".recharts-line-curve");
  await expect(lines).toHaveCount(2);
  const newLine = await lines.nth(1).getAttribute("d");
  expect(newLine?.match(/M/g)).toHaveLength(2);
});

test("shows no new ratings average for a Google Play app without star counts", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "playBare" });
  await page.goto(PLAY_REVIEWS);
  const chart = averageChart(page);

  await expect(chart.locator(".recharts-line")).toHaveCount(1);
  await expect(chart.getByRole("list", { name: "Charted series" })).toHaveCount(
    0,
  );
  await expect(page.getByText("New ratings average")).toHaveCount(0);
});

test("says too few new ratings on google play", async ({ page, context }) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "playThin" });
  await page.goto(PLAY_REVIEWS);

  await expect(
    page.getByText(
      "Too few new ratings over 30 days to work out their average.",
    ),
  ).toBeVisible();
});

test("keeps the overview rating chart as it was", async ({ page, context }) => {
  await seedCookies(context, { [RATINGS_HISTORY_COOKIE]: "growth" });
  await page.goto("/apps/app-1?visView=rating");
  const chart = page.getByRole("region", { name: "Average rating over time" });

  await expect(chart.locator(".recharts-line")).toHaveCount(1);
  await expect(chart.getByRole("list", { name: "Charted series" })).toHaveCount(
    0,
  );
});

const COMPARED_REVIEWS = `${REVIEWS}?since=30d`;

const mentionsOf = (page: Page) =>
  page.getByRole("region", { name: "What people mention" });

const themesRequestsOf = (page: Page) => {
  const asked: URL[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/reviews/themes")) asked.push(url);
  });
  return asked;
};

test("says which themes are new, rising or fading once a period is chosen", async ({
  page,
}) => {
  const asked = themesRequestsOf(page);
  await page.goto(REVIEWS);
  const mentions = mentionsOf(page);
  await expect(mentions.getByText("of reviews")).toHaveCount(0);

  await page.getByRole("combobox", { name: "Filter by date" }).click();
  await page.getByRole("option", { name: "Last 30 days" }).click();

  await expect(
    mentions.getByRole("button", {
      name: "crashes rising · 15% of reviews, was 4.8% in 12 reviews, 11 at 2 stars or less",
    }),
  ).toBeVisible();
  await expect(
    mentions.getByRole("button", {
      name: /^cannot restore purchases new · 10% of reviews in 8 reviews/,
    }),
  ).toBeVisible();
  await expect(
    mentions.getByRole("button", {
      name: /^focus timer fading · 2\.5% of reviews, was 12% in 2 reviews/,
    }),
  ).toBeVisible();
  await expect(
    mentions.getByRole("button", { name: /^dark mode in 9 reviews/ }),
  ).toBeVisible();
  expect(asked.at(-1)?.searchParams.get("compare")).toBe("previous");
  expect(asked.at(-1)?.searchParams.get("from")).toBeTruthy();
});

test("asks for no comparison without a period", async ({ page }) => {
  await page.goto(REVIEWS);
  const mentions = mentionsOf(page);

  await expect(
    mentions.getByText("From 5 reviews matching the filters"),
  ).toBeVisible();
  await expect(mentions.getByText("Faded")).toHaveCount(0);
  await expect(mentions.getByText(/days in UTC|Too few reviews/)).toHaveCount(
    0,
  );
});

test("lists what faded apart, with its kind and without a button", async ({
  page,
}) => {
  await page.goto(COMPARED_REVIEWS);
  const faded = mentionsOf(page).getByRole("list", { name: "Faded" });

  await expect(faded.getByRole("listitem")).toHaveText([
    "encountered a fatal errorcomplaint · 0% of reviews, was 9%",
    "easy to use widgetpraise · 1.3% of reviews, was 8%",
  ]);
  await expect(faded.getByRole("button")).toHaveCount(0);
});

test("names the two periods it compares", async ({ page }) => {
  await page.goto(COMPARED_REVIEWS);

  await expect(
    mentionsOf(page).getByText(
      /^\w{3} \d+, \d{4} to \w{3} \d+, \d{4} \(80 reviews\) against \w{3} \d+, \d{4} to \w{3} \d+, \d{4} \(newest 500 reviews\), days in UTC$/,
    ),
  ).toBeVisible();
});

test("says when there are too few reviews to compare", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [COMPARED_THEMES_COOKIE]: "few" });
  await page.goto(COMPARED_REVIEWS);
  const mentions = mentionsOf(page);

  await expect(
    mentions.getByText("Too few reviews to compare with the period before"),
  ).toBeVisible();
  await expect(
    mentions.getByRole("button", { name: /^crashes in 1 review/ }),
  ).toBeVisible();
  await mentions
    .getByRole("button", { name: "About what people mention" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "What people mention" }),
  ).not.toContainText("Rising and fading");
});

test("explains the words in the tip", async ({ page }) => {
  await page.goto(COMPARED_REVIEWS);
  await mentionsOf(page)
    .getByRole("button", { name: "About what people mention" })
    .click();

  await expect(
    page.getByRole("dialog", { name: "What people mention" }),
  ).toContainText(
    "No word means a smaller change, or one that could be chance",
  );
});

test("keeps the panel when only faded themes are left", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [COMPARED_THEMES_COOKIE]: "faded" });
  await page.goto(COMPARED_REVIEWS);
  const mentions = mentionsOf(page);

  await expect(
    mentions.getByRole("list", { name: "Faded" }).getByRole("listitem"),
  ).toHaveCount(2);
  await expect(
    mentions.getByRole("heading", { name: "Complaints" }),
  ).toHaveCount(0);
});

test("still searches for a theme with its words under it", async ({ page }) => {
  await page.goto(COMPARED_REVIEWS);
  const crashes = mentionsOf(page).getByRole("button", { name: /^crashes/ });

  await crashes.click();

  await expect(page).toHaveURL(/q=%22crashes%22/);
  await expect(crashes).toHaveAttribute("aria-pressed", "true");
});

test("asks for the compared themes once, on the server", async ({ page }) => {
  const asked = themesRequestsOf(page);
  await page.goto(COMPARED_REVIEWS);

  await expect(
    mentionsOf(page).getByRole("button", { name: /^crashes rising/ }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
});

for (const width of [375, 320]) {
  test(`fits the words of a theme on a ${width}px phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(COMPARED_REVIEWS);
    const words = mentionsOf(page).getByText("rising · 15% of reviews, was");
    await expect(words).toBeVisible();

    expect(
      await words.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}
