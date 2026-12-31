import type { Page } from "@playwright/test";
import { hydrated } from "./hydrated.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const PAGE = "/apps/app-1/competitors";
const DISCOVERY = "Apps you don’t track yet";
const MATRIX = "Your position against every competitor";
const MATRIX_CAPTION = "compared with each tracked competitor";
const DISCOVERY_PATH = "/api/backend/apps/app-1/competitors/discovery";
const COMPARE_PATH = "/api/backend/apps/app-1/keywords/compare";
const COLLAPSED_COOKIE = "asobeast_collapsed";
const HEIGHT_TOLERANCE = 64;

const collapsed = (id: string) => ({
  [COLLAPSED_COOKIE]: encodeURIComponent(id),
});

async function trackDiscoverySlot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const heights: number[] = [];
    Object.assign(window, { discoveryHeights: heights });
    const slot = () => {
      const root = document.querySelector<HTMLElement>(".page-full");
      const column = root?.matches(".flex-col")
        ? root
        : root?.firstElementChild;
      return column?.children.item(column.children.length - 2) ?? null;
    };
    const sample = () => {
      const height = Math.round(slot()?.getBoundingClientRect().height ?? 0);
      if (height > 0 && heights.at(-1) !== height) heights.push(height);
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

const discoveryHeights = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { discoveryHeights: number[] }).discoveryHeights,
  );

async function expectSteadyDiscoveryHeight(page: Page): Promise<void> {
  await page.goto(PAGE);
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("button", { name: DISCOVERY, exact: true }),
  ).toBeVisible();

  const heights = await discoveryHeights(page);
  const settled = heights.at(-1) ?? 0;
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) {
    expect(
      Math.abs(height - settled),
      `the card was ${height}px tall and settled at ${settled}px (${heights.join(", ")})`,
    ).toBeLessThanOrEqual(HEIGHT_TOLERANCE);
  }
}

test("the discovery card keeps its height while the page streams in, open", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_api_latency: "1500" });
  await trackDiscoverySlot(page);

  await expectSteadyDiscoveryHeight(page);
});

test("opening a collapsed section still animates", async ({
  page,
  context,
}) => {
  await seedCookies(context, collapsed("competitors.discovery"));
  await page.goto(PAGE);
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: DISCOVERY, exact: true }).click();

  const content = page
    .getByRole("region", { name: DISCOVERY })
    .locator("[data-slot=collapsible-content]");
  await expect
    .poll(() =>
      content.evaluate((node) => getComputedStyle(node).animationName),
    )
    .toBe("collapsible-down");
});

const discoveryReads = (page: Page) => {
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/competitors/discovery")) {
      reads.push(request.url());
    }
  });
  return reads;
};

test("the page hands the discovery list to the browser instead of reading it again", async ({
  page,
}) => {
  const reads = discoveryReads(page);
  await page.goto(`${PAGE}?days=90`);
  await page.waitForLoadState("networkidle");

  await expect(
    page.getByRole("region", { name: DISCOVERY }).getByRole("table"),
  ).toBeVisible();
  expect(reads).toEqual([]);
});

test("a collapsed discovery card reads nothing until it opens", async ({
  page,
  context,
}) => {
  await seedCookies(context, collapsed("competitors.discovery"));
  const reads = discoveryReads(page);
  await page.goto(PAGE);
  await page.waitForLoadState("networkidle");
  expect(reads).toEqual([]);

  await page.getByRole("button", { name: DISCOVERY, exact: true }).click();
  await expect(
    page.getByRole("region", { name: DISCOVERY }).getByRole("table"),
  ).toBeVisible();
  expect(reads).toHaveLength(1);
});

const matrixOf = (page: Page) =>
  page.getByRole("table", { name: new RegExp(MATRIX_CAPTION) });

const isComparison = (url: URL) => url.pathname === COMPARE_PATH;

for (const search of ["", "?onlyGaps=true"]) {
  test(`the server leaves the matrix of ${PAGE}${search} to the browser`, async ({
    page,
  }) => {
    const html = await (await page.request.get(`${PAGE}${search}`)).text();
    expect(html).toContain(MATRIX);
    expect(html).not.toContain(MATRIX_CAPTION);

    const reads: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (isComparison(url)) reads.push(url.search);
    });
    await page.goto(`${PAGE}${search}`);
    await expect(matrixOf(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(reads).toEqual([search]);
  });
}

test("a comparison that fails leaves the rest of the page and loads on retry", async ({
  page,
}) => {
  let failing = true;
  await page.route(isComparison, (route) =>
    failing
      ? route.fulfill({ status: 500, json: { statusCode: 500 } })
      : route.fallback(),
  );
  await page.goto(PAGE);

  const card = page.getByRole("region", { name: MATRIX });
  await expect(
    card.getByText("The comparison could not be loaded."),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("region", { name: DISCOVERY }).getByRole("table"),
  ).toBeVisible();

  failing = false;
  await card.getByRole("button", { name: "Retry" }).press("Enter");

  await expect(matrixOf(page)).toBeVisible();
  await expect(card.locator(":focus")).toHaveCount(1);
});

test("a discovery list that fails leaves the rest of the page and loads on retry", async ({
  page,
}) => {
  let failing = true;
  await page.route(
    (url) =>
      url.pathname === DISCOVERY_PATH && url.searchParams.get("days") === "90",
    (route) =>
      failing
        ? route.fulfill({ status: 500, json: { statusCode: 500 } })
        : route.fallback(),
  );
  await page.goto(PAGE);
  const card = page.getByRole("region", { name: DISCOVERY });
  await (await hydrated(card.getByRole("tab", { name: "90d" }))).click();

  const failure = card
    .getByRole("alert")
    .filter({ hasText: "These apps could not be loaded" });
  await expect(failure).toBeVisible();
  await expect(matrixOf(page)).toBeVisible();

  failing = false;
  await failure.getByRole("button", { name: "Try again" }).press("Enter");

  await expect(card.getByRole("table")).toBeVisible();
  await expect(page.locator("body")).not.toBeFocused();
});

test("another discovery window reads again after one that failed", async ({
  page,
}) => {
  await page.route(
    (url) =>
      url.pathname === DISCOVERY_PATH && url.searchParams.get("days") === "90",
    (route) => route.fulfill({ status: 500, json: { statusCode: 500 } }),
  );
  await page.goto(PAGE);
  const card = page.getByRole("region", { name: DISCOVERY });
  await (await hydrated(card.getByRole("tab", { name: "90d" }))).click();
  await expect(card.getByRole("alert")).toBeVisible();

  await card.getByRole("tab", { name: "30d" }).click();

  await expect(card.getByRole("table")).toBeVisible();
  await expect(card.getByRole("alert")).toHaveCount(0);
});
