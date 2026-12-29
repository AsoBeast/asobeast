import type { Page } from "@playwright/test";
import { expect, test } from "./session.mts";
import {
  MATRIX_COMPETITOR_COUNT,
  MATRIX_ROW_COUNT,
  SCALE_COMPARISON_COOKIE,
} from "./fixtures.mts";

const MATRIX_CAPTION = "compared with each tracked competitor";

const matrix = (page: Page) =>
  page.getByRole("table", { name: MATRIX_CAPTION });

const scroller = (page: Page) =>
  page.locator("[data-slot=table-container]").filter({ has: matrix(page) });

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    {
      name: SCALE_COMPARISON_COOKIE,
      value: "1",
      domain: "localhost",
      path: "/",
    },
  ]);
});

test("the matrix lists every competitor column and reports its size", async ({
  page,
}) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  await expect(
    page.getByText(`${MATRIX_ROW_COUNT} of ${MATRIX_ROW_COUNT} keywords`),
  ).toBeVisible();
  await expect(
    matrix(page).getByRole("columnheader", { name: /Matrix Rival/ }),
  ).toHaveCount(MATRIX_COMPETITOR_COUNT);
});

test("only a window of rows is rendered", async ({ page }) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  const rendered = await matrix(page)
    .locator("tbody tr:not([aria-hidden])")
    .count();
  expect(rendered).toBeGreaterThan(0);
  expect(rendered).toBeLessThan(MATRIX_ROW_COUNT / 4);
});

test("the first screen of rows is in the HTML the server sends", async ({
  page,
  request,
}) => {
  const cookie = (await page.context().cookies())
    .map(({ name, value }) => `${name}=${value}`)
    .join("; ");
  const response = await request.get("/apps/app-bulk/competitors", {
    headers: { cookie },
  });
  const body = await response.text();
  const caption = body.indexOf(MATRIX_CAPTION);
  expect(caption).toBeGreaterThan(-1);
  const sheet = body.slice(caption, body.indexOf("</table>", caption));
  const indexed = (sheet.match(/aria-rowindex="\d+"/g) ?? []).length;
  expect(indexed).toBeGreaterThan(0);
  expect(indexed).toBeLessThan(MATRIX_ROW_COUNT / 4);
});

test("the header stays visible while the rows scroll", async ({ page }) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  const box = scroller(page);
  await box.scrollIntoViewIfNeeded();
  await box.evaluate((node) => {
    node.scrollTop = 4000;
  });

  await expect(
    matrix(page).getByRole("columnheader", { name: "Keyword", exact: true }),
  ).toBeInViewport();
});

test("the last row is reachable by scrolling", async ({ page }) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  const box = scroller(page);
  await box.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });

  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[rows.length - 1]?.dataset.index ?? -1);
      }),
    )
    .toBe(MATRIX_ROW_COUNT - 1);
});

test("the table reports its full row count to assistive tech", async ({
  page,
}) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  await expect(matrix(page)).toHaveAttribute(
    "aria-rowcount",
    String(MATRIX_ROW_COUNT + 2),
  );
  await expect(matrix(page).locator("tfoot tr")).toHaveAttribute(
    "aria-rowindex",
    String(MATRIX_ROW_COUNT + 2),
  );
});

test("the totals footer stays in the viewport after scrolling to the end", async ({
  page,
}) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  const box = scroller(page);
  await box.scrollIntoViewIfNeeded();
  await box.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });

  await expect(matrix(page).locator("tfoot")).toBeInViewport();
});

test("a filter change scrolls the matrix back to the top", async ({ page }) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  const box = scroller(page);
  await box.scrollIntoViewIfNeeded();
  await box.evaluate((node) => {
    node.scrollTop = 20000;
  });

  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[rows.length - 1]?.dataset.index ?? -1);
      }),
    )
    .toBeGreaterThan(300);

  await page.getByPlaceholder("Search keywords").fill("matrix keyword 1");

  await expect.poll(async () => box.evaluate((node) => node.scrollTop)).toBe(0);
  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[0]?.dataset.index ?? -1);
      }),
    )
    .toBe(0);
});

test("a sort change scrolls the matrix back to the top", async ({ page }) => {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");

  const box = scroller(page);
  await box.scrollIntoViewIfNeeded();
  await box.evaluate((node) => {
    node.scrollTop = 20000;
  });

  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[rows.length - 1]?.dataset.index ?? -1);
      }),
    )
    .toBeGreaterThan(300);

  await page.getByPlaceholder("Search keywords").fill("");
  await matrix(page)
    .getByRole("columnheader", { name: /Popularity/ })
    .click();

  await expect.poll(async () => box.evaluate((node) => node.scrollTop)).toBe(0);
  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[0]?.dataset.index ?? -1);
      }),
    )
    .toBe(0);
});
