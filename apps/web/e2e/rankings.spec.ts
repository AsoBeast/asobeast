import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import type { FunnelSpikeReport } from "@asobeast/shared";
import { expect, test } from "./session.mts";
import { hoverForTooltip } from "./hover.mts";
import { hydrated } from "./hydrated.mts";
import { layoutBox } from "./layout-box.mts";
import { seedCookies } from "./routes.mts";
import {
  DAILY_RUNS_COOKIE,
  NO_APPS_COOKIE,
  utcDaysAgo,
  utcTimestampDaysAgo,
} from "./fixtures.mts";
import {
  RANKINGS_EDGE_COOKIE,
  RTL_ENTRANT_KEYWORD,
} from "./rankings-fixtures.mts";
import { CHANGES_STATE_COOKIE } from "./changes-fixtures.mts";
import { formatDayMonth } from "../src/lib/format";

const chartedKeywords = (page: Page) =>
  page
    .getByRole("table", { name: /^Charted keywords/ })
    .locator("tbody tr bdi");

const marketSelect = (page: Page) =>
  page.getByRole("combobox", { name: "Report markets" });

const rankingChart = (page: Page) =>
  page.getByRole("region", { name: "Keyword rank positions" });

const chartMark = (page: Page, kind: string) =>
  rankingChart(page).locator(`[data-kind="${kind}"]`);

const competitorReleases = (page: Page) =>
  page.getByRole("button", { name: "Competitor releases" });

const markKey = (page: Page) => page.getByRole("list", { name: "Chart marks" });

async function hoverMark(page: Page, mark: Locator) {
  const chart = rankingChart(page);
  const box = await mark.boundingBox();
  const frame = await chart.boundingBox();
  if (!box || !frame) throw new Error("The ranking chart is not visible");
  await hoverForTooltip(page, chart, page.getByRole("tooltip"), {
    x: box.x + box.width / 2 - frame.x,
    y: frame.height / 2,
  });
}

async function chooseMarket(page: Page, option: string) {
  await marketSelect(page).click();
  await page.getByRole("option", { name: option }).click();
}

test("rankings page renders the chart and filters series through the url", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const chart = page.getByRole("region", { name: "Keyword rank positions" });
  await expect(chart).toBeVisible();
  await expect(chartedKeywords(page)).toHaveText([
    "focus timer",
    "pomodoro",
    "study timer",
    "productivity app",
    "time blocking",
  ]);

  await expect(page.getByRole("button", { name: "5 selected" })).toBeVisible();
  await page
    .getByRole("button", { name: "Remove focus timer (US) from the chart" })
    .click();

  await expect(page).toHaveURL(/keywords=/);
  await expect(page.getByRole("button", { name: "4 selected" })).toBeVisible();
});

test("the Today label stays inside the chart and clear of the band names", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const chart = rankingChart(page);
  const today = chart.getByText("Today", { exact: true });
  await expect(today).toBeVisible();
  const label = await layoutBox(today);
  const frame = await layoutBox(chart);
  expect(label.x + label.width).toBeLessThanOrEqual(frame.x + frame.width);

  const bands = await chart.getByText(/^Top \d+$/).all();
  expect(bands.length).toBeGreaterThan(0);
  for (const band of bands) {
    const name = await layoutBox(band);
    expect(name.y + name.height).toBeLessThanOrEqual(label.y);
  }
});

test("a range preset writes to the url", async ({ page }) => {
  await page.goto("/apps/app-1/rankings");

  await page
    .getByRole("tablist", { name: "Date range" })
    .getByRole("tab", { name: "7d" })
    .click();

  await expect(page).toHaveURL(/range=7d/);
});

test("the market select scopes the report to one storefront", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  await expect(marketSelect(page)).toHaveText("All markets5");
  await expect(page.getByText("5 keywords in all markets.")).toBeVisible();

  await chooseMarket(page, "United States 5");
  await expect(page).toHaveURL(/country=us/);
  await expect(marketSelect(page)).toHaveText("United States5");
  await expect(marketSelect(page)).toBeFocused();
  await expect(page.getByText("5 keywords in United States.")).toBeVisible();
  await expect(page.getByRole("button", { name: "5 selected" })).toBeVisible();
  await expect(chartedKeywords(page)).toHaveText([
    "focus timer",
    "pomodoro",
    "study timer",
    "productivity app",
    "time blocking",
  ]);

  await chooseMarket(page, "Poland 0");
  await expect(page).toHaveURL(/country=pl/);
  await expect(
    page.getByText("No keywords tracked in Poland yet"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Export CSV of rankings" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Copy image of the rankings chart" }),
  ).toHaveCount(0);

  await chooseMarket(page, "All markets 5");
  await expect(page).not.toHaveURL(/country=/);
  await expect(
    page.getByRole("button", { name: "Export CSV of rankings" }),
  ).toBeEnabled();
});

test("the lede says what moved and who entered the top 10", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const lede = page.locator("p", { hasText: "5 keywords in all markets." });
  await expect(lede).toContainText("since yesterday.");
  await expect(lede).toContainText(
    "3 apps entered your top 10 in the last 7 days.",
  );
});

test("the key table reads each charted keyword across the range", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const table = page.getByRole("table", { name: /^Charted keywords/ });
  await expect(
    table.getByRole("columnheader").filter({ hasText: /\S/ }),
  ).toHaveText([
    "Keyword",
    "Position",
    "30d change",
    "Best",
    "Average",
    "Remove",
  ]);

  const focus = table.getByRole("row", { name: /focus timer/ });
  await expect(focus.getByRole("cell").nth(1)).toContainText(
    "Position #3, strong",
  );
  await expect(
    focus.getByRole("img", { name: "up 7 in the last 30 days" }),
  ).toBeVisible();
  await expect(focus.getByRole("cell").nth(3)).toContainText(
    "Best position #3, strong",
  );
  await expect(focus.getByRole("cell").nth(4)).toContainText(
    "Average position #6",
  );

  const stopped = table.getByRole("row", { name: /study timer/ });
  await expect(stopped.getByRole("cell").nth(1)).toContainText("#7");
  await expect(stopped.getByRole("cell").nth(1)).toContainText(
    `last checked ${formatDayMonth(utcDaysAgo(3))}`,
  );

  const unranked = table.getByRole("row", { name: /productivity app/ });
  await expect(unranked.getByRole("cell").nth(1)).toHaveText(">200");
  await expect(unranked.getByRole("cell").nth(2)).toHaveText("Not ranked");
});

test("removing a keyword hands focus to the next row", async ({ page }) => {
  await page.goto("/apps/app-1/rankings");

  await page
    .getByRole("button", { name: "Remove focus timer (US) from the chart" })
    .press("Enter");

  await expect(page.getByRole("button", { name: "4 selected" })).toBeVisible();
  await expect(chartedKeywords(page)).toHaveCount(4);
  await expect(
    page.getByRole("button", { name: "Remove pomodoro (US) from the chart" }),
  ).toBeFocused();
});

test("the by day view lists every checked day, newest first", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  await page
    .getByRole("tablist", { name: "Positions view" })
    .getByRole("tab", { name: "By day" })
    .click();
  await expect(page).toHaveURL(/view=days/);
  await expect(
    page.getByRole("tab", { name: "By day", selected: true }),
  ).toBeFocused();

  const grid = page.getByRole("table", { name: /^The position of each/ });
  await expect(grid.getByRole("columnheader")).toHaveText([
    "Keyword",
    ...[0, 1, 2, 3, 4, 6, 7].map((daysAgo) =>
      formatDayMonth(utcDaysAgo(daysAgo)),
    ),
  ]);
  await expect(
    grid.getByRole("row", { name: /focus timer/ }).getByRole("cell"),
  ).toHaveText(["3", "5", "5", "6", "7", "9", "10"]);
  await expect(
    grid.getByRole("row", { name: /study timer/ }).getByRole("cell"),
  ).toHaveText([
    "–Not checked",
    "–Not checked",
    "–Not checked",
    "7",
    "7",
    "7",
    "7",
  ]);
  await expect(
    grid.getByRole("row", { name: /productivity app/ }).getByRole("cell"),
  ).toHaveText([">200", ">200", ">200", ">200", ">100", ">100", ">100"]);
  await expect(
    page.getByRole("region", { name: "Keyword rank positions" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Copy image of the rankings chart" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Export CSV of rankings" }),
  ).toBeEnabled();
});

test("the new entrants panel lists apps with their role and a track action", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  await expect(
    page.getByRole("heading", { name: "New in your top 10" }),
  ).toBeVisible();

  const competitorRow = page
    .getByRole("listitem")
    .filter({ hasText: "Rival Focus" });
  await expect(competitorRow.getByText("Competitor")).toBeVisible();
  await expect(competitorRow).toContainText("focus timer · #4");

  const unknownRow = page
    .getByRole("listitem")
    .filter({ hasText: "Newcomer Timer" });
  await expect(
    unknownRow.getByRole("button", { name: "Track Newcomer Timer" }),
  ).toBeVisible();

  await page.getByRole("tab", { name: "14d" }).click();
  await expect(page).toHaveURL(/movers=14/);
});

test("the new entrants panel follows the market select", async ({ page }) => {
  await page.goto("/apps/app-1/rankings?country=us");

  const panel = page
    .locator("[data-slot='card']")
    .filter({ has: page.getByRole("heading", { name: "New in your top 10" }) });
  await expect(panel.getByText("United States · last 7 days")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Rival Focus" }),
  ).toBeVisible();

  await chooseMarket(page, "United Kingdom 0");
  await expect(page).toHaveURL(/country=gb/);
  await expect(panel.getByText("United Kingdom · last 7 days")).toBeVisible();
  await expect(
    page.getByText(
      "Nobody broke into the top 10 for your tracked keywords in United Kingdom",
    ),
  ).toBeVisible();

  await panel.getByRole("button", { name: "Look back 30 days" }).click();
  await expect(page).toHaveURL(/movers=30/);
  await expect(
    panel.getByRole("button", { name: "Look back 30 days" }),
  ).toHaveCount(0);
  await expect(panel.getByRole("tab", { name: "30d" })).toBeFocused();

  await chooseMarket(page, "All markets 5");
  await expect(page).not.toHaveURL(/country=/);
  await expect(panel.getByText("All markets · last 30 days")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Rival Focus" }),
  ).toBeVisible();
});

test("an entrant that is the tracked app reads You and offers no track", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: RANKINGS_EDGE_COOKIE,
      value: "1",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.goto("/apps/app-1/rankings");

  const own = page
    .getByRole("listitem")
    .filter({ hasText: "focus timer · #3" });
  await expect(own.getByText("You", { exact: true })).toBeVisible();
  await expect(own.getByRole("button", { name: "Track" })).toHaveCount(0);
  await expect(
    page.getByText("2 apps entered your top 10 in the last 7 days."),
  ).toBeVisible();

  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: RTL_ENTRANT_KEYWORD })
      .getByRole("button", { name: "Track" }),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Chart marks" })).toContainText(
    "Annotation",
  );
});

test("metadata change markers sit under the plot area", async ({ page }) => {
  await page.goto("/apps/app-1/rankings");

  const chart = page.getByRole("region", { name: "Keyword rank positions" });
  const markers = chart.locator(".metadata-change-marker");
  await expect(markers).toHaveCount(3);

  const tops = await markers.evaluateAll((nodes) =>
    nodes.map((node) => {
      const surface = node.closest("svg")?.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      if (!surface || surface.height === 0) return 0;
      return (box.top - surface.top) / surface.height;
    }),
  );
  for (const top of tops) {
    expect(top).toBeGreaterThan(0.7);
  }
});

test("a release has its own mark and says its version", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  await page.goto("/apps/app-1/rankings");

  await expect(markKey(page).getByRole("listitem")).toHaveText([
    "Release",
    "Screenshots or icon",
    "Listing change",
  ]);
  await hoverMark(page, chartMark(page, "release"));
  await expect(page.getByRole("tooltip")).toContainText(
    "Version 2.5.0 released",
  );
  await expect(page.getByRole("tooltip")).toContainText("Title changed");
});

test("competitor releases are off until asked for", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("owner=competitors")) asked.push(request.url());
  });
  await page.goto("/apps/app-1/rankings");

  await expect(competitorReleases(page)).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(markKey(page)).toContainText("Release");
  await expect(markKey(page)).not.toContainText("Competitor release");
  expect(asked).toEqual([]);
});

test("shows a competitor release on the rankings chart", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  await page.goto("/apps/app-1/rankings");
  const toggle = await hydrated(competitorReleases(page));
  await toggle.focus();
  await page.keyboard.press("Enter");

  await expect(markKey(page)).toContainText("Competitor release");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/competitorReleases=true/);
  await hoverMark(page, chartMark(page, "competitorRelease").last());
  await expect(page.getByRole("tooltip")).toContainText(
    "Deep Work Clock 1.3 released",
  );

  await page.reload();
  await expect(chartMark(page, "competitorRelease")).toHaveCount(2);
});

test("an own and a competitor release share a day", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  await page.goto("/apps/app-1/rankings?competitorReleases=true");
  const own = chartMark(page, "release");
  const competitor = chartMark(page, "competitorRelease").first();
  await hoverMark(page, competitor);

  await expect(page.getByRole("tooltip")).toContainText(
    "Version 2.5.0 released",
  );
  await expect(page.getByRole("tooltip")).toContainText(
    "Deep Work Clock 1.2 released",
  );
  const plot = await rankingChart(page)
    .locator(".recharts-cartesian-grid")
    .boundingBox();
  const above = await competitor.boundingBox();
  const under = await own.boundingBox();
  if (!plot || !above || !under) throw new Error("A mark is not visible");
  expect(above.x + above.width / 2).toBeCloseTo(under.x + under.width / 2, 0);
  expect(above.y + above.height).toBeLessThanOrEqual(plot.y);
  expect(under.y).toBeGreaterThanOrEqual(plot.y + plot.height);
});

test("a long competitor name stays inside the popover", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  const name = "Pomodoro".repeat(12);
  await page.route(/owner=competitors/, async (route) => {
    const response = await route.fetch();
    const { events } = await response.json();
    await route.fulfill({
      json: {
        events: events.map((event: object) => ({ ...event, appName: name })),
      },
    });
  });
  await page.goto("/apps/app-1/rankings");
  await (await hydrated(competitorReleases(page))).click();
  await hoverMark(page, chartMark(page, "competitorRelease").last());

  const line = await page
    .getByRole("tooltip")
    .getByText(`${name} 1.3 released`)
    .boundingBox();
  const popover = await page.getByRole("tooltip").boundingBox();
  if (!line || !popover) throw new Error("The popover is not visible");
  expect(line.x + line.width).toBeLessThanOrEqual(popover.x + popover.width);
});

for (const view of [
  { name: "By day", url: /view=days/ },
  { name: "Compare", url: /view=compare/ },
]) {
  test(`the ${view.name} view hides the competitor toggle and keeps the choice`, async ({
    page,
  }) => {
    await page.goto("/apps/app-1/rankings?competitorReleases=true");
    await expect(competitorReleases(page)).toBeVisible();
    const views = page.getByRole("tablist", { name: "Positions view" });
    await (await hydrated(views.getByRole("tab", { name: view.name }))).click();

    await expect(page).toHaveURL(view.url);
    await expect(competitorReleases(page)).toHaveCount(0);
    await views.getByRole("tab", { name: "Chart" }).click();
    await expect(competitorReleases(page)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
}

test("has no competitor toggle without competitors", async ({ page }) => {
  await page.goto("/apps/app-2/rankings?competitorReleases=true");

  await expect(page.getByRole("tablist", { name: "Date range" })).toBeVisible();
  await expect(competitorReleases(page)).toHaveCount(0);
});

const changeEvent = (daysAgo: number, fields: object) => ({
  id: `change-${daysAgo}`,
  appId: "app-1",
  appName: "Focus Timer",
  isCompetitor: false,
  capturedAt: utcTimestampDaysAgo(daysAgo),
  ...fields,
});

test("marks the releases of today", async ({ page }) => {
  const release = { field: "version", before: "3.1", after: "3.2" };
  await page.route(/owner=(yours|competitors)/, (route) => {
    const isCompetitor = route.request().url().includes("owner=competitors");
    return route.fulfill({
      json: { events: [changeEvent(0, { ...release, isCompetitor })] },
    });
  });
  await page.goto("/apps/app-1/rankings?competitorReleases=true");

  await expect(chartMark(page, "release")).toHaveCount(1);
  await expect(chartMark(page, "competitorRelease")).toHaveCount(1);
  await expect(markKey(page).getByRole("listitem")).toHaveText([
    "Release",
    "Competitor release",
  ]);
  const frame = await rankingChart(page).boundingBox();
  const mark = await chartMark(page, "release").boundingBox();
  if (!frame || !mark) throw new Error("The mark is not visible");
  expect(mark.x + mark.width).toBeLessThanOrEqual(frame.x + frame.width);
});

const funnelSpikes = (daysAgo: number): FunnelSpikeReport => ({
  appId: "app-1",
  store: "APP_STORE",
  country: null,
  connected: true,
  judgedThrough: utcDaysAgo(3),
  spikes: [
    {
      signal: "install",
      from: utcDaysAgo(daysAgo),
      to: utcDaysAgo(daysAgo - 1),
      peak: { date: utcDaysAgo(daysAgo - 1), value: 84 },
      usual: 21,
    },
  ],
});

const spikeLine = (daysAgo: number) =>
  `Get taps peaked at 84 on ${formatDayMonth(utcDaysAgo(daysAgo - 1))}, usually about 21.`;

const answerSpikes = (page: Page, report: FunnelSpikeReport) =>
  page.route(/\/funnel\/spikes/, (route) => route.fulfill({ json: report }));

test("marks a store funnel spike on the rankings chart", async ({ page }) => {
  await answerSpikes(page, funnelSpikes(5));
  await page.goto("/apps/app-1/rankings");
  const spike = chartMark(page, "spike");

  await expect(spike).toHaveCount(1);
  await expect(markKey(page)).toContainText("Store funnel spike");
  await hoverMark(page, spike);
  await expect(page.getByRole("tooltip")).toContainText(spikeLine(5));
  const plot = await rankingChart(page)
    .locator(".recharts-cartesian-grid")
    .boundingBox();
  const above = await spike.boundingBox();
  if (!plot || !above) throw new Error("The mark is not visible");
  expect(above.y + above.height).toBeLessThanOrEqual(plot.y);
});

test("a spike and a competitor release of one day share a shape", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  await answerSpikes(page, funnelSpikes(5));
  await page.goto("/apps/app-1/rankings?competitorReleases=true");

  await expect(chartMark(page, "spike")).toHaveCount(1);
  await expect(chartMark(page, "competitorRelease")).toHaveCount(1);
  await hoverMark(page, chartMark(page, "spike"));
  await expect(page.getByRole("tooltip")).toContainText(spikeLine(5));
  await expect(page.getByRole("tooltip")).toContainText(
    "Deep Work Clock 1.2 released",
  );
});

test("has no spike without a store connection", async ({ page }) => {
  await answerSpikes(page, {
    ...funnelSpikes(5),
    connected: false,
    judgedThrough: null,
    spikes: [],
  });
  const read = page.waitForResponse(/\/funnel\/spikes/);
  await page.goto("/apps/app-1/rankings");
  await (await read).finished();

  await expect(rankingChart(page)).toBeVisible();
  await expect(chartMark(page, "spike")).toHaveCount(0);
  await expect(page.getByText("Store funnel spike")).toHaveCount(0);
});

test("the spikes follow the market", async ({ page }) => {
  await page.route(/\/funnel\/spikes/, (route) => {
    const american = route.request().url().includes("country=us");
    const report = funnelSpikes(5);
    return route.fulfill({
      json: american ? { ...report, spikes: [] } : report,
    });
  });
  await page.goto("/apps/app-1/rankings");
  await expect(chartMark(page, "spike")).toHaveCount(1);

  const read = page.waitForResponse(/\/funnel\/spikes.*country=us/);
  await chooseMarket(page, "United States 5");
  await read;
  await expect(chartMark(page, "spike")).toHaveCount(0);
});

test("marks the first day of the range and no release seen before it", async ({
  page,
}) => {
  const release = { field: "version", before: "3.1", after: "3.2" };
  const timeline = [
    { daysAgo: 3, field: "subtitle", before: "Timer", after: "Focus timer" },
    { daysAgo: 5, localization: "de-DE", ...release },
    { daysAgo: 7, field: "icon", before: "old", after: "new" },
    { daysAgo: 15, ...release },
  ];
  await page.route(/owner=yours/, (route) => {
    const days = Number(
      new URL(route.request().url()).searchParams.get("days"),
    );
    return route.fulfill({
      json: {
        events: timeline
          .filter(({ daysAgo }) => daysAgo < days)
          .map(({ daysAgo, ...event }) => changeEvent(daysAgo, event)),
      },
    });
  });
  await page.goto("/apps/app-1/rankings?range=7d");

  await expect(markKey(page).getByRole("listitem")).toHaveText([
    "Screenshots or icon",
    "Listing change",
  ]);
});

test("a failed own changes read offers a retry", async ({ page, context }) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  let down = true;
  await page.route(/owner=yours/, (route) =>
    down ? route.fulfill({ status: 500, json: {} }) : route.continue(),
  );
  await page.goto("/apps/app-1/rankings");

  await expect(
    page.getByText("The listing changes could not be loaded."),
  ).toBeVisible({ timeout: 15_000 });
  down = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(chartMark(page, "release")).toHaveCount(1);
});

test("a failed competitor read leaves the own marks on the chart", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [CHANGES_STATE_COOKIE]: "releases" });
  await page.route(/owner=competitors/, (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await page.goto("/apps/app-1/rankings?competitorReleases=true");

  const failure = page.getByText(
    "The competitor releases could not be loaded.",
  );
  await expect(failure).toBeVisible({ timeout: 15_000 });
  await expect(chartMark(page, "release")).toHaveCount(1);

  await competitorReleases(page).click();
  await expect(failure).toHaveCount(0);
});

test("the ranking tooltip shows each captured-depth marker", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const chart = page.getByRole("region", { name: "Keyword rank positions" });
  await hoverForTooltip(page, chart, page.getByText(">100").first());

  const box = await chart.boundingBox();
  if (!box) throw new Error("Ranking chart is not visible");
  await hoverForTooltip(page, chart, page.getByText(">200").first(), {
    x: box.width * 0.85,
    y: box.height / 2,
  });
});

test("the ranking chart takes keyboard focus and announces positions", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const chart = page.getByRole("region", { name: "Keyword rank positions" });
  const plot = chart.getByRole("application");

  await plot.focus();
  await expect(plot).toBeFocused();

  const tooltip = chart.getByRole("tooltip");
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("focus timer");

  const before = await tooltip.innerText();
  await plot.press("ArrowRight");

  await expect.poll(async () => await tooltip.innerText()).not.toBe(before);
  await expect(tooltip).toContainText("focus timer");
});

async function tooltipOn(page: Page, day: string) {
  const chart = page.getByRole("region", { name: "Keyword rank positions" });
  const plot = chart.getByRole("application");
  const tooltip = chart.getByRole("tooltip");
  await plot.focus();
  await expect(tooltip).toBeVisible();
  const title = formatDayMonth(day);
  for (
    let step = 0;
    step < 10 && !(await tooltip.innerText()).includes(title);
    step += 1
  ) {
    await plot.press("ArrowRight");
  }
  await expect(tooltip).toContainText(title);
  return tooltip;
}

test("a day where every check failed still opens the tooltip", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const tooltip = await tooltipOn(page, utcDaysAgo(5));
  await expect(tooltip).toBeVisible();
  await expect(tooltip.getByText("Not checked")).toHaveCount(5);
});

test("a keyword whose checks stopped reads not checked on the later days", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const tooltip = await tooltipOn(page, utcDaysAgo(0));
  await expect(tooltip).toContainText("study timer");
  await expect(tooltip.getByText("Not checked")).toHaveCount(1);
});

test("a day without a daily run says so in the tooltip", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });
  await page.goto("/apps/app-1/rankings");

  const tooltip = await tooltipOn(page, utcDaysAgo(5));
  await expect(tooltip.getByText("No daily run that day")).toHaveCount(1);
  await expect(tooltip.getByText("Not checked")).toHaveCount(5);
});

test("a day the daily run happened adds no note", async ({ page, context }) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });
  await page.goto("/apps/app-1/rankings");

  const tooltip = await tooltipOn(page, utcDaysAgo(0));
  await expect(tooltip.getByText("Not checked")).toHaveCount(1);
  await expect(tooltip.getByText("No daily run that day")).toHaveCount(0);
});

test("a failed daily runs read leaves the tooltip as it was", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });
  await page.route("**/jobs/daily-runs**", (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.goto("/apps/app-1/rankings");

  const tooltip = await tooltipOn(page, utcDaysAgo(5));
  await expect(tooltip.getByText("Not checked")).toHaveCount(5);
  await expect(tooltip.getByText("No daily run that day")).toHaveCount(0);
  await expect(
    page.getByText(/could not be loaded|could not load/i),
  ).toHaveCount(0);
});

test("ranking exports preserve historical captured-depth markers", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV of rankings" }).click();
  const download = await downloadPromise;
  const path = await download.path();

  expect(path).not.toBeNull();
  if (path === null) throw new Error("Ranking export did not produce a file");
  const csv = readFileSync(path, "utf8");
  expect(csv).toContain(">100");
  expect(csv).toContain(">200");
});

async function bandLabelBoxes(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("svg text")]
      .filter((node) => /^Top \d+$/.test(node.textContent?.trim() ?? ""))
      .map((node) => {
        const box = node.getBoundingClientRect();
        return {
          label: node.textContent?.trim() ?? "",
          top: box.top,
          bottom: box.bottom,
          left: box.left,
          right: box.right,
        };
      }),
  );
}

for (const width of [320, 375, 768, 1440] as const) {
  test(`the rank band labels do not overlap at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/apps/app-1/rankings");
    await expect(
      page.getByRole("region", { name: "Keyword rank positions" }),
    ).toBeVisible();
    await expect(page.getByText(/^Top 10$/).first()).toBeVisible();

    const boxes = await bandLabelBoxes(page);

    for (const [index, box] of boxes.entries()) {
      const next = boxes[index + 1];
      if (next === undefined) continue;
      expect(next.top, `${box.label} and ${next.label}`).toBeGreaterThanOrEqual(
        box.bottom,
      );
    }
  });
}

test("every rank band is named at the default chart size", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/apps/app-1/rankings");
  await expect(
    page.getByRole("region", { name: "Keyword rank positions" }),
  ).toBeVisible();
  await expect(page.getByText(/^Top 25$/).first()).toBeVisible();

  expect((await bandLabelBoxes(page)).map((box) => box.label)).toEqual([
    "Top 3",
    "Top 10",
    "Top 25",
  ]);
});

for (const width of [320, 1440] as const) {
  test(`the rank axis reads 1, 10, 25, 50, 100 and 200 from the top at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/apps/app-1/rankings");
    const chart = page.getByRole("region", { name: "Keyword rank positions" });
    await expect(chart.getByText(/^Top 10$/).first()).toBeVisible();

    const ticks = await chart
      .locator(".recharts-yAxis-tick-labels text")
      .evaluateAll((nodes) =>
        nodes
          .map((node) => {
            const box = node.getBoundingClientRect();
            return {
              text: node.textContent?.trim() ?? "",
              top: box.top,
              bottom: box.bottom,
            };
          })
          .sort((a, b) => a.top - b.top),
      );

    expect(ticks.map((tick) => tick.text)).toEqual([
      "1",
      "10",
      "25",
      "50",
      "100",
      "200",
    ]);
    for (const [index, tick] of ticks.entries()) {
      const next = ticks[index + 1];
      if (next !== undefined) {
        expect(next.top).toBeGreaterThanOrEqual(tick.bottom);
      }
    }
  });
}

test.describe("a keyword whose search lists no apps", () => {
  test.beforeEach(async ({ context }) => {
    await seedCookies(context, { [NO_APPS_COOKIE]: "1" });
  });

  test("the key table reads the newest day as No apps", async ({ page }) => {
    await page.goto("/apps/app-1/rankings");

    const row = page.getByRole("row", { name: /productivity app/ });
    await expect(row.getByText("No apps", { exact: true })).toBeVisible();
    await expect(row.getByText(">200")).toHaveCount(0);
  });

  test("the tooltip reads No apps on a no-apps day and the bound on a normal day", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/rankings");

    const newest = await tooltipOn(page, utcDaysAgo(0));
    await expect(newest.getByText("No apps", { exact: true })).toHaveCount(1);
    await expect(newest.getByText(">200")).toHaveCount(0);

    await page.reload();
    const older = await tooltipOn(page, utcDaysAgo(2));
    await expect(older.getByText(">200", { exact: true })).toHaveCount(1);
  });

  test("the by day grid swaps the two newest chips for No apps", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/rankings");

    await page
      .getByRole("tablist", { name: "Positions view" })
      .getByRole("tab", { name: "By day" })
      .click();
    const grid = page.getByRole("table", { name: /^The position of each/ });

    await expect(
      grid.getByRole("row", { name: /productivity app/ }).getByRole("cell"),
    ).toHaveText([
      "No apps",
      "No apps",
      ">200",
      ">200",
      ">100",
      ">100",
      ">100",
    ]);
  });

  test("the rankings csv writes No apps for the no-apps days", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/rankings");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export CSV of rankings" }).click(),
    ]);
    const csv = readFileSync(await download.path(), "utf8");

    expect(csv).toContain("No apps");
    expect(csv).toContain(">200");
    expect(csv).toContain(">100");
  });
});
