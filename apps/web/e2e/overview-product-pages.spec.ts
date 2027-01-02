import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import type {
  StoreFunnelPage,
  StoreFunnelPageSource,
  StoreFunnelSource,
} from "@asobeast/shared";
import { BUSY_ONCE_COOKIE } from "./fixtures.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import {
  APP_1_FUNNEL,
  APP_1_FUNNEL_PL,
  NOT_CONNECTED_FUNNEL,
} from "./store-funnel.mts";
import { STORE_CONNECTION_COOKIE } from "./store-connections.mts";

const FUNNEL_ROUTE = /\/apps\/app-1\/funnel\?/;

const pageRow = (
  title: string,
  conversion: number | null,
  ratio: number | null,
  pageViews = 500,
  gets = 40,
  bySource?: StoreFunnelPageSource[],
): StoreFunnelPage => ({
  title,
  counts: {
    impressions: null,
    uniqueImpressions: null,
    pageViews,
    gets,
    conversion,
  },
  defaultConversion: 0.08,
  ratio,
  ...(bySource === undefined ? {} : { bySource }),
});

const sourceEntry = ({
  sourceType,
  pageViews,
  gets,
  conversion,
  defaultConversion,
  ratio,
}: {
  sourceType: StoreFunnelSource;
  pageViews: number;
  gets: number;
  conversion: number | null;
  defaultConversion: number | null;
  ratio: number | null;
}): StoreFunnelPageSource => ({
  sourceType,
  counts: {
    impressions: null,
    uniqueImpressions: null,
    pageViews,
    gets,
    conversion,
  },
  defaultConversion,
  ratio,
});

const DEFAULT_PAGES: StoreFunnelPage[] = [
  pageRow("Default product page", 0.08, 1),
  pageRow("Summer sale", 0.0437, 0.546),
  pageRow("Onboarding tour", 0.12, 1.5),
];

const SOURCE_PAGES: StoreFunnelPage[] = [
  pageRow("Default product page", 0.08, 1, 450, 36, [
    sourceEntry({
      sourceType: "search",
      pageViews: 300,
      gets: 21,
      conversion: 0.07,
      defaultConversion: 0.07,
      ratio: 1,
    }),
    sourceEntry({
      sourceType: "browse",
      pageViews: 150,
      gets: 15,
      conversion: 0.1,
      defaultConversion: 0.1,
      ratio: 1,
    }),
  ]),
  pageRow("Summer sale", 0.0417, 0.521, 240, 10, [
    sourceEntry({
      sourceType: "search",
      pageViews: 200,
      gets: 6,
      conversion: 0.03,
      defaultConversion: 0.07,
      ratio: 0.429,
    }),
    sourceEntry({
      sourceType: "browse",
      pageViews: 40,
      gets: 4,
      conversion: 0.1,
      defaultConversion: 0.1,
      ratio: 1,
    }),
  ]),
  pageRow("Holiday card", 0.05, 0.625, 60, 3, [
    sourceEntry({
      sourceType: "browse",
      pageViews: 60,
      gets: 3,
      conversion: 0.05,
      defaultConversion: 0.1,
      ratio: 0.5,
    }),
  ]),
  pageRow("Onboarding tour", 0.08, 1, 500, 40),
];

const REFERRER_SILENT_DEFAULT_PAGES: StoreFunnelPage[] = [
  pageRow("Default product page", 0.08, 1, 450, 36, [
    sourceEntry({
      sourceType: "search",
      pageViews: 300,
      gets: 21,
      conversion: 0.07,
      defaultConversion: 0.07,
      ratio: 1,
    }),
  ]),
  pageRow("Summer sale", 0.0417, 0.521, 240, 10, [
    sourceEntry({
      sourceType: "search",
      pageViews: 200,
      gets: 6,
      conversion: 0.03,
      defaultConversion: 0.07,
      ratio: 0.429,
    }),
    sourceEntry({
      sourceType: "referrer",
      pageViews: 50,
      gets: 5,
      conversion: 0.1,
      defaultConversion: null,
      ratio: null,
    }),
  ]),
];

const LOST_PAGES: StoreFunnelPage[] = [
  pageRow("Default product page", 0.08, 1),
  pageRow("Empty page", null, null, 0, 0),
];

const SILENT_DEFAULT_PAGES: StoreFunnelPage[] = [
  pageRow("Default product page", 0, null, 500, 0),
  pageRow("Welcome", 0.04, null),
];

const PL_PAGES: StoreFunnelPage[] = [
  pageRow("Default product page", 0.02, 1, 180, 4),
];

const LONG_PAGE_NAME = "Onboarding tour for students who want to sleep better";

const LONG_NAME_PAGES: StoreFunnelPage[] = [
  pageRow("Default product page", 0.08, 1),
  pageRow(LONG_PAGE_NAME, 0.0437, 0.546),
  pageRow("Summer sale", 0.12, 1.5),
];

const withPages = (
  page: Page,
  pagesOf: (country: string | null) => StoreFunnelPage[] | undefined,
) =>
  page.route(FUNNEL_ROUTE, (route) => {
    const { searchParams } = new URL(route.request().url());
    const country = searchParams.get("country");
    const report =
      country === "pl"
        ? { ...APP_1_FUNNEL_PL, pages: pagesOf("pl") }
        : { ...APP_1_FUNNEL, pages: pagesOf(country) };
    return route.fulfill({ json: report });
  });

const cellTexts = (page: Page) =>
  page
    .locator("section:has(#product-pages) tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) =>
        Array.from(
          row.querySelectorAll("td"),
          (cell) => cell.textContent ?? "",
        ),
      ),
    );

const pagesSection = (page: Page) =>
  page.locator("section:has(#product-pages)");

const noteOf = (page: Page, words: string) =>
  pagesSection(page).locator("p").filter({ hasText: words });

const funnelCard = (page: Page) => page.locator("#store-funnel");

const funnelSettled = async (page: Page) => {
  const card = funnelCard(page);
  await expect(card).toBeVisible();
  await expect(card.locator('[data-slot="skeleton"]')).toHaveCount(0);
};

test("lists each product page in the order the API answers", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => DEFAULT_PAGES);
  await page.goto("/apps/app-1");

  const section = pagesSection(page);
  await expect(page.locator("#product-pages")).toBeVisible();
  expect(await cellTexts(page)).toEqual([
    ["Default product page", "500", "40", "8.0%", "100%"],
    ["Summer sale", "500", "40", "4.4%", "55%"],
    ["Onboarding tour", "500", "40", "12.0%", "150%"],
  ]);
  await expect(
    noteOf(page, "Conversion per page is Get taps over product page views"),
  ).toBeVisible();
  await expect(noteOf(page, "last 28 complete days")).toBeVisible();
  await expect(
    noteOf(
      page,
      "Apple names a page for only part of the traffic, so the pages do not add up to the figures in this card",
    ),
  ).toBeVisible();
  await expect(section.locator("table caption")).toHaveText(
    "Product pages with their product page views, Get taps, conversion and conversion against the default page in all markets.",
  );
});

test("shows a dash with a reason when Apple reports no conversion", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => LOST_PAGES);
  await page.goto("/apps/app-1");

  const empty = page
    .locator("section:has(#product-pages) tbody tr")
    .filter({ hasText: "Empty page" });
  await expect(empty).toBeVisible();
  const views = empty.locator("td").nth(1);
  const taps = empty.locator("td").nth(2);
  const conversion = empty.locator("td").nth(3);
  await expect(views).toContainText("Not reported by Apple");
  await expect(views).toContainText("—");
  await expect(views).not.toContainText("0");
  await expect(taps).toContainText("Not reported by Apple");
  await expect(taps).toContainText("—");
  await expect(taps).not.toContainText("0");
  await expect(conversion).toContainText("Not reported by Apple");
  await expect(conversion).toContainText("—");
  await expect(conversion).not.toContainText("0");
  await expect(empty.locator(".sr-only")).toHaveText([
    "Not reported by Apple",
    "Not reported by Apple",
    "Not reported by Apple",
    "No conversion to compare with the default page",
  ]);
  await expect(empty).not.toContainText("0%");
});

test("says the default page has no conversion when no page has a ratio", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => SILENT_DEFAULT_PAGES);
  await page.goto("/apps/app-1");

  const section = pagesSection(page);
  await expect(section).toBeVisible();
  await expect(noteOf(page, "which shows 100%")).toHaveCount(0);
  await expect(noteOf(page, "has no conversion to compare with")).toBeVisible();
  const defaultRow = section.locator("tbody tr").filter({
    has: page.getByRole("cell", { name: "Default product page", exact: true }),
  });
  await expect(defaultRow).toBeVisible();
  await expect(defaultRow).toContainText("0.0%");
  await expect(defaultRow).toContainText("—");
  await expect(defaultRow).not.toContainText("100%");
  await expect(defaultRow.locator(".sr-only")).toHaveText(
    "The default page has no conversion in these days",
  );
  const welcomeRow = section.locator("tbody tr").filter({
    has: page.getByRole("cell", { name: "Welcome", exact: true }),
  });
  await expect(welcomeRow).toBeVisible();
  await expect(welcomeRow.locator(".sr-only")).toHaveText(
    "The default page has no conversion in these days",
  );
});

test("shows no product pages table without pages in the answer", async ({
  page,
}) => {
  await page.goto("/apps/app-1");

  await funnelSettled(page);
  await expect(page.locator("#product-pages")).toHaveCount(0);
});

test("names the real days when the detailed report lags behind", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await page.route(FUNNEL_ROUTE, (route) =>
    route.fulfill({
      json: {
        ...APP_1_FUNNEL,
        pages: DEFAULT_PAGES,
        pagesRange: { from: "2026-09-16", to: "2026-10-08" },
      },
    }),
  );
  await page.goto("/apps/app-1");

  const note = noteOf(page, "The figures cover");
  await expect(note).toBeVisible();
  await expect(note).toContainText("Sep 16, 2026 through Oct 8, 2026");
  await expect(note).not.toContainText("last 28 complete days");
});

test("a link to the pages table opens the overview at its heading", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => DEFAULT_PAGES);
  await page.goto("/apps/app-1?market=us#product-pages");

  const heading = page.locator("#product-pages");
  await expect(heading).toBeVisible();
  await expect
    .poll(() =>
      heading.evaluate((element) => {
        const { top } = element.getBoundingClientRect();
        const header = document.querySelector("header");
        const { bottom } = header?.getBoundingClientRect() ?? { bottom: 0 };
        return top >= bottom && window.scrollY > 0;
      }),
    )
    .toBe(true);
});

test("the table follows the market switch", async ({ page, context }) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, (country) =>
    country === "pl" ? PL_PAGES : DEFAULT_PAGES,
  );
  await page.goto("/apps/app-1");

  await expect(pagesSection(page).locator("tbody tr")).toHaveCount(3);
  await expect(noteOf(page, "in all markets")).toBeVisible();

  await page.getByRole("combobox", { name: "Market" }).click();
  await page.getByRole("option", { name: "PL · Poland" }).click();

  await expect(noteOf(page, "in PL")).toBeVisible();
  await expect(pagesSection(page).locator("table caption")).toHaveText(
    / in PL\.$/,
  );
  const table = pagesSection(page).locator("tbody");
  await expect(table.locator("tr")).toHaveCount(1);
  await expect(table.locator("tr").first()).toContainText(
    "Default product page",
  );
  await expect(table.locator("tr").first()).toContainText("180");
  await expect(table.locator("tr").first()).toContainText("2.0%");
});

test("the caption and the note stay inside the card at a phone width", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => DEFAULT_PAGES);
  await page.goto("/apps/app-1");

  await expect(pagesSection(page).locator("tbody tr")).toHaveCount(3);
  const card = funnelCard(page);
  const right = await card.evaluate(
    (node) => node.getBoundingClientRect().right,
  );

  const edges = await pagesSection(page).evaluate((section) => {
    const range = document.createRange();
    return ["in all markets", "Apple names a page"].map((words) => {
      const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
      const found: DOMRect[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.includes(words)) continue;
        if (node.parentElement?.closest(".sr-only")) continue;
        range.selectNodeContents(node);
        found.push(...range.getClientRects());
      }
      return Array.from(found, (rect) => rect.right);
    });
  });
  for (const line of edges) {
    expect(line.length).toBeGreaterThan(0);
    for (const edge of line) {
      expect(edge).toBeLessThanOrEqual(right);
    }
  }
  await expect(pagesSection(page).locator("table caption")).toHaveText(
    / in all markets\.$/,
  );
});

test("a long page name is cut so the figures stay in view on a phone", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => LONG_NAME_PAGES);
  await page.goto("/apps/app-1");

  await expect(pagesSection(page).locator("tbody tr")).toHaveCount(3);
  const card = funnelCard(page);
  const cardRight = await card.evaluate(
    (node) => node.getBoundingClientRect().right,
  );
  const longRow = pagesSection(page)
    .locator("tbody tr")
    .filter({ hasText: LONG_PAGE_NAME });
  await expect(longRow).toBeVisible();
  const viewsRight = await longRow
    .locator("td")
    .nth(1)
    .evaluate((node) => node.getBoundingClientRect().right);
  expect(viewsRight).toBeLessThanOrEqual(cardRight);

  const name = longRow.locator("td").first().locator("span");
  const overflow = await name.evaluate((node) => ({
    scrollWidth: node.scrollWidth,
    clientWidth: node.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeGreaterThan(overflow.clientWidth);
  await expect(name).toHaveAttribute("title", LONG_PAGE_NAME);
  await expect(name).toHaveText(LONG_PAGE_NAME);
});

test("shows no product pages table on google play", async ({ page }) => {
  await page.goto("/apps/app-gp");

  await funnelSettled(page);
  await expect(page.locator("#product-pages")).toHaveCount(0);
});

test("the weak pages action opens the card when the answer has no pages", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => undefined);
  await page.goto("/apps/app-1?market=us#store-funnel");

  const card = funnelCard(page);
  await expect(card).toBeVisible();
  await funnelSettled(page);
  await expect(page.locator("#product-pages")).toHaveCount(0);
  await expect
    .poll(() =>
      card.evaluate((element) => {
        const { top } = element.getBoundingClientRect();
        const header = document.querySelector("header");
        const { bottom } = header?.getBoundingClientRect() ?? { bottom: 0 };
        return top >= bottom && window.scrollY > 0;
      }),
    )
    .toBe(true);
});

test("the weak pages action opens the card when the store reports nothing", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
    [STORE_CONNECTION_COOKIE]: "active",
  });
  await page.route(FUNNEL_ROUTE, (route) =>
    route.fulfill({ json: NOT_CONNECTED_FUNNEL("app-1") }),
  );
  await page.goto("/apps/app-1?market=us#store-funnel");

  const card = funnelCard(page);
  await expect(card).toBeVisible();
  await funnelSettled(page);
  await expect(page.locator("#product-pages")).toHaveCount(0);
  await expect(
    card.getByText("reports nothing for this app yet"),
  ).toBeVisible();
});

const sourceSelect = (page: Page) =>
  pagesSection(page).getByRole("combobox", { name: /^Traffic source/ });

const chooseSource = async (page: Page, option: string) => {
  await sourceSelect(page).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};

test("the product pages table reads one traffic source", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => SOURCE_PAGES);
  await page.goto("/apps/app-1");

  await expect(sourceSelect(page)).toHaveAccessibleName(
    "Traffic source, All traffic",
  );
  await chooseSource(page, "App Store search");

  await expect(sourceSelect(page)).toHaveAccessibleName(/App Store search$/);
  await expect
    .poll(() => cellTexts(page))
    .toEqual([
      ["Default product page", "300", "21", "7.0%", "100%"],
      ["Summer sale", "200", "6", "3.0%", "43%"],
      [
        "Holiday card",
        "—Not reported by Apple",
        "—Not reported by Apple",
        "—Not reported by Apple",
        "—No conversion to compare with the default page",
      ],
      [
        "Onboarding tourNot split by traffic source",
        "—Not split by traffic source",
        "—Not split by traffic source",
        "—Not split by traffic source",
        "—Not split by traffic source",
      ],
    ]);
  await expect(pagesSection(page).locator("table caption")).toHaveText(
    /from App Store search alone\.$/,
  );
  await expect(noteOf(page, "The figures cover")).toHaveText(
    /from App Store search alone\.$/,
  );
});

test("a page with no figures from the source reads as not reported", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => SOURCE_PAGES);
  await page.goto("/apps/app-1");

  await chooseSource(page, "App Store search");

  const missing = pagesSection(page)
    .locator("tbody tr")
    .filter({ hasText: "Holiday card" });
  await expect(missing).toBeVisible();
  const views = missing.locator("td").nth(1);
  const taps = missing.locator("td").nth(2);
  const conversion = missing.locator("td").nth(3);
  const ratio = missing.locator("td").nth(4);
  await expect(views).toContainText("—");
  await expect(views).not.toContainText("0");
  await expect(taps).toContainText("—");
  await expect(taps).not.toContainText("0");
  await expect(conversion).toContainText("—");
  await expect(conversion).not.toContainText("0");
  await expect(ratio).toContainText("—");
  await expect(missing.locator(".sr-only")).toHaveText([
    "Not reported by Apple",
    "Not reported by Apple",
    "Not reported by Apple",
    "No conversion to compare with the default page",
  ]);
});

test("a page from before the split says so in a source view", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => SOURCE_PAGES);
  await page.goto("/apps/app-1");

  await chooseSource(page, "App Store search");

  const unsplit = pagesSection(page)
    .locator("tbody tr")
    .filter({ hasText: "Onboarding tour" });
  await expect(unsplit).toBeVisible();
  await expect(
    unsplit.locator("td").first().getByText("Not split by traffic source"),
  ).toBeVisible();
  for (const index of [1, 2, 3, 4]) {
    await expect(unsplit.locator("td").nth(index)).toContainText("—");
  }
  await expect(unsplit.locator(".sr-only")).toHaveText([
    "Not split by traffic source",
    "Not split by traffic source",
    "Not split by traffic source",
    "Not split by traffic source",
  ]);
  const unsplitNote = noteOf(
    page,
    "A page marked Not split by traffic source has days from before traffic sources were stored",
  );
  await expect(unsplitNote).toBeVisible();

  await chooseSource(page, "All traffic");

  await expect(unsplit.getByText("Not split by traffic source")).toHaveCount(0);
  await expect(unsplitNote).toHaveCount(0);
  await expect
    .poll(() => cellTexts(page))
    .toContainEqual(["Onboarding tour", "500", "40", "8.0%", "100%"]);
});

test("the ratio note stays when the default page has nothing from the source", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => REFERRER_SILENT_DEFAULT_PAGES);
  await page.goto("/apps/app-1");

  await chooseSource(page, "Referrers");

  const section = pagesSection(page);
  await expect(noteOf(page, "which shows 100%")).toHaveCount(0);
  await expect(noteOf(page, "has no conversion to compare with")).toBeVisible();
  const summer = section.locator("tbody tr").filter({ hasText: "Summer sale" });
  await expect(summer).toBeVisible();
  await expect(summer.locator("td").nth(1)).toHaveText("50");
  await expect(summer.locator("td").nth(2)).toHaveText("5");
  await expect(summer.locator("td").nth(3)).toHaveText("10.0%");
  await expect(summer.locator("td").nth(4)).toContainText("—");
  await expect(summer.locator(".sr-only")).toHaveText(
    "The default page has no conversion in these days",
  );
});

test("the traffic source choice stays out without split pages", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => DEFAULT_PAGES);
  await page.goto("/apps/app-1");

  await funnelSettled(page);
  await expect(sourceSelect(page)).toHaveCount(0);

  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await page.goto("/apps/app-1?pagesSource=search");
  await funnelSettled(page);
  await expect(sourceSelect(page)).toHaveCount(0);
  await expect
    .poll(() => cellTexts(page))
    .toEqual([
      ["Default product page", "500", "40", "8.0%", "100%"],
      ["Summer sale", "500", "40", "4.4%", "55%"],
      ["Onboarding tour", "500", "40", "12.0%", "150%"],
    ]);
  await expect(pagesSection(page).locator("table caption")).toHaveText(
    / in all markets\.$/,
  );
  await expect(noteOf(page, "The figures cover")).toHaveText(
    / in all markets\.$/,
  );
});

test("the traffic source choice survives a reload and the way back", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => SOURCE_PAGES);
  await page.goto("/apps/app-1");

  await chooseSource(page, "App Store search");
  await expect(page).toHaveURL(/pagesSource=search/);
  await expect(sourceSelect(page)).toHaveAccessibleName(/App Store search$/);

  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await page.reload();
  await funnelSettled(page);
  expect(page.url()).toContain("pagesSource=search");
  await expect(sourceSelect(page)).toHaveAccessibleName(/App Store search$/);
  await expect
    .poll(() => cellTexts(page))
    .toEqual([
      ["Default product page", "300", "21", "7.0%", "100%"],
      ["Summer sale", "200", "6", "3.0%", "43%"],
      [
        "Holiday card",
        "—Not reported by Apple",
        "—Not reported by Apple",
        "—Not reported by Apple",
        "—No conversion to compare with the default page",
      ],
      [
        "Onboarding tourNot split by traffic source",
        "—Not split by traffic source",
        "—Not split by traffic source",
        "—Not split by traffic source",
        "—Not split by traffic source",
      ],
    ]);

  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await page.goBack();
  await expect(page).not.toHaveURL(/pagesSource=/);
  await expect(sourceSelect(page)).toHaveAccessibleName(
    "Traffic source, All traffic",
  );
  await expect
    .poll(() => cellTexts(page))
    .toEqual([
      ["Default product page", "450", "36", "8.0%", "100%"],
      ["Summer sale", "240", "10", "4.2%", "52%"],
      ["Holiday card", "60", "3", "5.0%", "63%"],
      ["Onboarding tour", "500", "40", "8.0%", "100%"],
    ]);
});

test("the traffic source choice stays inside the card at a phone width", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await seedCookies(context, {
    [BUSY_ONCE_COOKIE]: `${randomUUID()}:/apps/app-1/funnel`,
  });
  await withPages(page, () => SOURCE_PAGES);
  await page.goto("/apps/app-1?pagesSource=search");

  await expect(pagesSection(page).locator("tbody tr")).toHaveCount(4);
  const select = sourceSelect(page);
  await expect(select).toBeVisible();
  await select.scrollIntoViewIfNeeded();
  const card = funnelCard(page);
  const cardBox = await card.boundingBox();
  const selectBox = await select.boundingBox();
  expect(cardBox).not.toBeNull();
  expect(selectBox).not.toBeNull();
  if (cardBox && selectBox) {
    expect(selectBox.x).toBeGreaterThanOrEqual(cardBox.x);
    expect(selectBox.x + selectBox.width).toBeLessThanOrEqual(
      cardBox.x + cardBox.width,
    );
    expect(selectBox.y).toBeGreaterThanOrEqual(cardBox.y);
    expect(selectBox.y + selectBox.height).toBeLessThanOrEqual(
      cardBox.y + cardBox.height,
    );
  }
  await expect(
    noteOf(
      page,
      "A page marked Not split by traffic source has days from before traffic sources were stored",
    ),
  ).toBeVisible();
});
