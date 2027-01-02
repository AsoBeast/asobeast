import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./session.mts";
import { TRIAL_ROUTES, seedCookies } from "./routes.mts";
import { startedSetup } from "./setup-session.mts";

const STRUCTURAL_RULES = [
  "aria-valid-attr-value",
  "aria-prohibited-attr",
  "empty-table-header",
];

const violationsOf = async (page: Page, rules: string[]) => {
  const { violations } = await new AxeBuilder({ page })
    .withRules(rules)
    .analyze();
  return violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map((node) => node.target.join(" ")),
  }));
};

const structuralViolations = (page: Page) =>
  violationsOf(page, STRUCTURAL_RULES);

const scrollViolations = (page: Page) =>
  violationsOf(page, ["scrollable-region-focusable"]);

for (const path of [
  "/",
  "/actions",
  "/apps/app-1",
  "/apps/app-1/changes",
  "/apps/app-1/rankings",
  "/apps/app-1/reviews",
  "/apps/app-1/keywords",
  "/apps/app-floor/keywords",
  "/apps/app-map/keywords?view=map",
  "/apps/app-1/competitors",
  "/settings",
  "/integrations",
]) {
  test(`${path} names every range tab, star rating and table header`, async ({
    page,
  }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");

    expect(await structuralViolations(page)).toEqual([]);
  });
}

for (const [name, path, cookies] of TRIAL_ROUTES) {
  test(`${name} names every control on the trial path`, async ({
    page,
    context,
  }) => {
    await seedCookies(context, cookies);
    await page.goto(path);
    await page.waitForLoadState("networkidle");

    expect(await structuralViolations(page)).toEqual([]);
  });
}

test("the competitors page with every section collapsed names no missing control", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    asobeast_collapsed:
      "competitors.tracked%2Ccompetitors.standing%2Ccompetitors.gaps%2Ccompetitors.discovery%2Ccompetitors.matrix",
  });
  await page.goto("/apps/app-1/competitors");
  await page.waitForLoadState("networkidle");

  expect(await structuralViolations(page)).toEqual([]);
});

test("/apps/app-1/setup names the panel of every picker tab", async ({
  page,
  context,
}) => {
  await startedSetup(context, "app-1");
  await page.goto("/apps/app-1/setup");
  await expect(
    page.getByRole("tab", { name: "From your listing" }),
  ).toHaveAttribute("aria-selected", "true");
  await page.waitForLoadState("networkidle");

  expect(await structuralViolations(page)).toEqual([]);
});

test("the import dialog names the panel of every store tab", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Import app" }).click();
  const dialog = page.getByRole("dialog", { name: "Import an app" });
  await expect(dialog.getByRole("tab")).toHaveCount(2);

  expect(await structuralViolations(page)).toEqual([]);
});

const SCROLLING_TABLES: Array<{
  path: string;
  table: string;
  region: string;
  scrollsNarrow: boolean;
}> = [
  {
    path: "/apps/app-1/audit",
    table: "How your listing compares with 3 competitors",
    region: "Competitor comparison",
    scrollsNarrow: true,
  },
  {
    path: "/apps/app-1/metadata",
    table: "Which of your markets read each localization",
    region: "Localization matrix",
    scrollsNarrow: true,
  },
  {
    path: "/apps/app-1/keywords",
    table: "Tracked keywords with source",
    region: "Tracked keywords",
    scrollsNarrow: true,
  },
  {
    path: "/apps/app-1/competitors",
    table: "Your keyword positions compared with each tracked competitor",
    region: "Comparison matrix",
    scrollsNarrow: false,
  },
];

const containerOf = (page: Page, table: string) =>
  page
    .locator('[data-slot="table-container"]')
    .filter({ has: page.getByRole("table", { name: table }) });

for (const { path, table, region, scrollsNarrow } of SCROLLING_TABLES) {
  if (scrollsNarrow) {
    test(`${path} lets a keyboard scroll its table at 375px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(path);
      const container = containerOf(page, table);
      await expect(container).toBeVisible();
      expect(
        await container.evaluate((node) => node.scrollWidth > node.clientWidth),
      ).toBe(true);

      await expect.poll(() => scrollViolations(page)).toEqual([]);

      const scroller = page.getByRole("region", { name: region });
      await scroller.focus();
      await page.keyboard.press("ArrowRight");
      await expect(scroller).toBeFocused();
      await expect
        .poll(() => scroller.evaluate((node) => node.scrollLeft))
        .toBeGreaterThan(0);
    });
  }

  test(`${path} adds no tab stop while its table fits at 1440px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    const container = containerOf(page, table);
    await expect(container).toBeVisible();
    expect(
      await container.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);

    await expect(page.getByRole("region", { name: region })).toHaveCount(0);
    expect(await scrollViolations(page)).toEqual([]);
  });
}

const RATINGS_TABLE_WIDTHS = [
  { width: 375, captured: false },
  { width: 1440, captured: true },
];

for (const { width, captured } of RATINGS_TABLE_WIDTHS) {
  test(`the ratings by market table fits ${width}px without a scroll region`, async ({
    page,
    context,
  }) => {
    await seedCookies(context, { e2e_ratings_markets: "wide" });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/apps/app-1");
    const container = containerOf(
      page,
      "Rating and number of ratings on the newest listing captured in each market",
    );
    await expect(container).toBeVisible();

    expect(
      await container.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await expect(
      container.getByRole("columnheader", { name: "Captured" }),
    ).toBeVisible({ visible: captured });
    await expect(
      page.getByRole("region", { name: "Market ratings table" }),
    ).toHaveCount(0);
    expect(await scrollViolations(page)).toEqual([]);
  });
}

for (const width of [320, 375, 1440]) {
  test(`the map names every control and adds no scroll region at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/apps/app-map/keywords?view=map");
    const map = page.getByRole("region", { name: "Keyword opportunity map" });
    await expect(map).toBeVisible();
    await page.waitForLoadState("networkidle");

    expect(await structuralViolations(page)).toEqual([]);
    expect(await scrollViolations(page)).toEqual([]);
    await expect(
      page
        .locator('[data-slot="card"]', { hasText: "Opportunity map" })
        .getByRole("region"),
    ).toHaveCount(1);
  });
}
