import type { Page } from "@playwright/test";
import { boxOf, hoverDaysAgo } from "./chart-hover.mts";
import { contrastViolations, THEMES } from "./contrast-check.mts";
import { MISSED_DAYS_AGO } from "./daily-runs.mts";
import { APP_RIVAL_ID, DAILY_RUNS_COOKIE, utcDaysAgo } from "./fixtures.mts";
import { hydrated } from "./hydrated.mts";
import {
  PEERS_SEARCH_CHANGE_DAYS_AGO,
  PEERS_SEARCH_CHANGE_SPAN,
  PEERS_STATE_COOKIE,
  type PeersState,
} from "./peer-comparison.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const TOP10 = "/apps/app-1?visView=top10";
const PEERS = `${TOP10}&top10=peers`;
const REGION = "Top 10 share against peers over time";
const PLOTTED_DAYS = 31;
const PEER_REQUEST = /\/apps\/app-1\/peer-comparison\?/;

const region = (page: Page) => page.getByRole("region", { name: REGION });
const peersOption = (page: Page) =>
  page
    .getByRole("tablist", { name: "Top 10 chart" })
    .getByRole("tab", { name: "Against peers" });
const sentence = (page: Page) => page.locator('[data-slot="peer-sentence"]');
const legend = (page: Page) => page.locator(".recharts-legend-wrapper").first();

const dayTitle = (daysAgo: number) =>
  new Date(`${utcDaysAgo(daysAgo)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const openIn = async (page: Page, state: PeersState, path = PEERS) => {
  await seedCookies(page.context(), { [PEERS_STATE_COOKIE]: state });
  await page.goto(path);
};

const tooltipOn = async (page: Page, daysAgo: number) => {
  const chart = region(page);
  const tooltip = chart.getByRole("tooltip");
  await expect(async () => {
    await page.mouse.move(0, 0);
    await hoverDaysAgo(page, chart, daysAgo, PLOTTED_DAYS);
    await expect(tooltip).toContainText(dayTitle(daysAgo), { timeout: 500 });
  }).toPass();
  return tooltip;
};

const bodyHasFocus = (page: Page) =>
  page.evaluate(() => document.activeElement === document.body);

test("switches the top 10 chart to peers", async ({ page }) => {
  await page.goto(TOP10);
  const option = await hydrated(peersOption(page));

  await option.click();

  await expect(page).toHaveURL(/top10=peers/);
  await expect(region(page)).toBeVisible();
  await expect(legend(page)).toContainText("Your app");
  await expect(legend(page)).toContainText("Peers (8 apps)");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await expect(option).toBeFocused();
});

test("says the fall is the app's own", async ({ page }) => {
  await openIn(page, "fall");

  await expect(sentence(page)).toContainText("None of them fell like you");
  await expect(page.getByRole("list", { name: "Chart lines" })).toHaveCount(0);
  await expect(sentence(page)).toContainText("−18.4 points");
});

test("says the market moved", async ({ page }) => {
  await openIn(page, "wave");

  await expect(sentence(page)).toHaveText(
    /so the results of this market moved\.$/,
  );
});

test("names a search change and a missed run in the tooltip", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedCookies(page.context(), { [DAILY_RUNS_COOKIE]: "1" });
  await openIn(page, "wave");
  const key = page.getByRole("list", { name: "Chart lines" });
  await expect(key).toHaveText("Search reading changed");

  for (const daysAgo of [
    PEERS_SEARCH_CHANGE_DAYS_AGO,
    PEERS_SEARCH_CHANGE_DAYS_AGO - PEERS_SEARCH_CHANGE_SPAN + 1,
  ]) {
    const changed = await tooltipOn(page, daysAgo);
    await expect(changed).toContainText(
      "This day's step may compare two ways AsoBeast read this store's search",
    );
  }
  const before = await tooltipOn(page, PEERS_SEARCH_CHANGE_DAYS_AGO + 1);
  await expect(before).not.toContainText("AsoBeast read this store's search");

  const missed = await tooltipOn(page, MISSED_DAYS_AGO);
  await expect(missed).toContainText("No daily run that day");
});

test("reads the gains and losses of a day in the tooltip", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openIn(page, "fall");

  const tooltip = await tooltipOn(page, 6);

  await expect(tooltip).toContainText(/Your app\s*45\.8%/);
  await expect(tooltip).toContainText(/Peers\s*51\.0%/);
  await expect(tooltip).toContainText("Lost 22 top 10 places");
});

test("draws only the own line with few peers", async ({ page }) => {
  await openIn(page, "fewPeers");

  await expect(region(page)).toBeVisible();
  await expect(legend(page)).toContainText("Your app");
  await expect(legend(page)).not.toContainText("Peers");
  await expect(sentence(page)).toHaveText(
    "Fewer than 3 apps from other developers share your top 10s often enough to draw a peers' line, so only your own share is shown.",
  );
});

for (const { state, title } of [
  { state: "thin", title: "Not enough keywords to compare yet" },
  { state: "noKeywords", title: "No keywords tracked in this market" },
] as const) {
  test(`explains a ${state} market at the chart's height`, async ({ page }) => {
    await page.goto(TOP10);
    const bands = await boxOf(
      page.getByRole("region", { name: "Tracked keywords by rank band" }),
    );

    await openIn(page, state);

    const notice = page.getByText(title, { exact: true });
    await expect(notice).toBeVisible();
    const frame = await boxOf(notice.locator(".."));
    expect(frame.bottom - frame.top).toBe(bands.bottom - bands.top);
  });
}

test("shows the share alone over too few days for a line", async ({ page }) => {
  await openIn(page, "fewDays");
  const card = page.getByText("Top 10 share", { exact: true }).locator("..");

  await expect(card).toContainText("45.8%");
  await expect(card).toContainText(
    "A trend line needs a few more daily checks.",
  );
  await expect(region(page)).toHaveCount(0);
});

test("keeps each peer row inside its width at 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openIn(page, "fall");
  const toggle = await hydrated(
    page.getByRole("button", { name: /^(Show|Hide) the/ }),
  );
  await toggle.click();

  const rows = page
    .getByRole("list", { name: "Peers and the change in their top 10 share" })
    .getByRole("listitem");
  await expect(rows).toHaveCount(10);
  const overlaps = await rows.evaluateAll((items) =>
    items.flatMap((item) => {
      const change = item.lastElementChild?.getBoundingClientRect();
      const row = item.getBoundingClientRect();
      if (!change) return ["missing change"];
      return Array.from(item.querySelectorAll("span span"))
        .map((part) => part.getBoundingClientRect())
        .filter((box) => box.right > change.left || box.right > row.right)
        .map(() => item.textContent ?? "");
    }),
  );
  expect(overlaps).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("lists the peers", async ({ page }) => {
  await openIn(page, "fall");
  const toggle = await hydrated(
    page.getByRole("button", { name: /^(Show|Hide) the/ }),
  );
  await expect(toggle).toHaveText("Show the 10 apps, 8 in the peers' line");

  await toggle.click();

  const list = page.getByRole("list", {
    name: "Peers and the change in their top 10 share",
  });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  await expect(list.getByText("Competitor", { exact: true })).toHaveCount(2);
  await expect(
    list.getByText("Same developer, not in the peers' line", { exact: true }),
  ).toHaveCount(1);
  await expect(
    list.getByText("Too few shared keywords for the peers' line", {
      exact: true,
    }),
  ).toHaveCount(1);
  await expect(toggle).toHaveText("Hide the peers");
  await expect(toggle).toBeFocused();
});

test("reads the home market when every market is shown", async ({ page }) => {
  await page.goto(TOP10);
  const request = page.waitForRequest(PEER_REQUEST);

  await (await hydrated(peersOption(page))).click();

  expect(new URL((await request).url()).searchParams.get("country")).toBe("us");
  await expect(
    page.getByRole("heading", {
      name: "Top 10 share against peers · US, home market",
    }),
  ).toBeVisible();
});

test("follows the chosen market", async ({ page }) => {
  await page.goto(`${TOP10}&market=pl`);
  const request = page.waitForRequest(PEER_REQUEST);

  await (await hydrated(peersOption(page))).click();

  expect(new URL((await request).url()).searchParams.get("country")).toBe("pl");
  await expect(
    page.getByRole("heading", { name: "Top 10 share against peers · PL" }),
  ).toBeVisible();
});

test("keeps the switch mounted while a new range loads", async ({ page }) => {
  await openIn(page, "fall");
  const chartCard = page
    .locator('[data-slot="card"]')
    .filter({ has: region(page) });
  const ninety = await hydrated(chartCard.getByRole("tab", { name: "90d" }));
  await seedCookies(page.context(), { e2e_api_latency: "800" });
  const loaded = page.waitForResponse(PEER_REQUEST);

  await ninety.click();
  await loaded;

  await expect(page).toHaveURL(/range=90d/);
  await expect(region(page)).toBeVisible();
  await expect(ninety).toBeFocused();
  await expect(peersOption(page)).toHaveAttribute("aria-selected", "true");
  expect(await bodyHasFocus(page)).toBe(false);
});

test("keeps a competitor on its rank bands", async ({ page }) => {
  const peerReads: string[] = [];
  page.on("request", (request) => {
    if (/\/peer-comparison\?/.test(request.url())) {
      peerReads.push(request.url());
    }
  });

  await page.goto(`/apps/${APP_RIVAL_ID}?visView=top10&top10=peers`);

  await expect(
    page.getByRole("heading", { name: /^Tracked keywords by rank band/ }),
  ).toBeVisible();
  await expect(page.getByRole("tablist", { name: "Top 10 chart" })).toHaveCount(
    0,
  );
  expect(peerReads).toEqual([]);
});

test("server renders the peers chart", async ({ page }) => {
  const clientReads: string[] = [];
  page.on("request", (request) => {
    if (PEER_REQUEST.test(request.url())) clientReads.push(request.url());
  });

  await openIn(page, "fall");
  await hydrated(peersOption(page));

  await expect(region(page)).toBeVisible();
  await expect(sentence(page)).toBeVisible();
  expect(clientReads).toEqual([]);
});

for (const theme of THEMES) {
  test(`keeps the peer chart and its list legible in the ${theme} theme`, async ({
    page,
  }) => {
    await seedCookies(page.context(), { [PEERS_STATE_COOKIE]: "fall" });

    const violations = await contrastViolations(
      page,
      theme,
      PEERS,
      async () => {
        await (
          await hydrated(
            page.getByRole("button", {
              name: "Show the 10 apps, 8 in the peers' line",
            }),
          )
        ).click();
        await expect(
          page.getByRole("list", {
            name: "Peers and the change in their top 10 share",
          }),
        ).toBeVisible();
      },
    );

    expect(violations).toEqual([]);
  });
}
