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

async function openMatrix(page: Page) {
  await page.goto("/apps/app-bulk/competitors");
  await page.waitForLoadState("networkidle");
  await expect(matrix(page)).toBeVisible();
  await expect(
    matrix(page).locator("tbody tr[data-index]").first(),
  ).toBeVisible();
}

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
  await openMatrix(page);

  await expect(
    page.getByText(`${MATRIX_ROW_COUNT} of ${MATRIX_ROW_COUNT} keywords`),
  ).toBeVisible();
  await expect(
    matrix(page).getByRole("columnheader", { name: /Matrix Rival/ }),
  ).toHaveCount(MATRIX_COMPETITOR_COUNT);
});

test("only a window of rows is rendered", async ({ page }) => {
  await openMatrix(page);

  const rendered = await matrix(page)
    .locator("tbody tr:not([aria-hidden])")
    .count();
  expect(rendered).toBeGreaterThan(0);
  expect(rendered).toBeLessThan(MATRIX_ROW_COUNT / 4);
});

test("the header stays visible while the rows scroll", async ({ page }) => {
  await openMatrix(page);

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
  await openMatrix(page);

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
  await openMatrix(page);

  await expect(matrix(page)).toHaveAttribute(
    "aria-rowcount",
    String(MATRIX_ROW_COUNT + 2),
  );
  await expect(matrix(page).locator("tfoot tr")).toHaveAttribute(
    "aria-rowindex",
    String(MATRIX_ROW_COUNT + 2),
  );
});

test("the totals footer stays in the viewport in the middle of the list", async ({
  page,
}) => {
  await openMatrix(page);

  const box = scroller(page);
  await box.evaluate((node) => {
    node.scrollIntoView({ block: "center" });
    node.scrollTop = Math.round((node.scrollHeight - node.clientHeight) / 2);
  });

  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[0]?.dataset.index ?? -1);
      }),
    )
    .toBeGreaterThan(MATRIX_ROW_COUNT / 3);
  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[rows.length - 1]?.dataset.index ?? -1);
      }),
    )
    .toBeLessThan(MATRIX_ROW_COUNT - 30);

  await expect(matrix(page).locator("tfoot")).toBeInViewport();
});

test("a filter change scrolls the matrix back to the top", async ({ page }) => {
  await openMatrix(page);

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
  await openMatrix(page);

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

test("hands focus to the scroll box when a focused row leaves the window", async ({
  page,
}) => {
  await openMatrix(page);

  const box = scroller(page);
  await box.scrollIntoViewIfNeeded();
  const firstRow = matrix(page).locator("tbody tr[data-index]").first();
  const firstIndex = await firstRow.getAttribute("data-index");
  if (firstIndex === null) throw new Error("the first row has no index");
  const control = firstRow.locator("[data-breakdown-keyword]");
  await control.focus();
  await expect(control).toBeFocused();

  await box.evaluate((node) => {
    node.scrollTop = 8000;
  });

  await expect(
    matrix(page).locator(`tbody tr[data-index="${firstIndex}"]`),
  ).toHaveCount(0);
  await expect(box).toBeFocused();

  const beforeScroll = await box.evaluate((node) => node.scrollTop);
  const beforePageY = await page.evaluate(() => window.scrollY);
  await page.keyboard.press("PageDown");

  await expect
    .poll(() => box.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(beforeScroll);
  expect(await page.evaluate(() => window.scrollY)).toBe(beforePageY);
});

test("keeps tabbed rows clear of the sticky header and totals", async ({
  page,
}) => {
  await openMatrix(page);

  const box = scroller(page);
  await box.evaluate((node) => {
    node.scrollIntoView({ block: "center" });
  });
  await matrix(page)
    .locator("tbody tr[data-index]")
    .first()
    .locator("[data-breakdown-keyword]")
    .focus();

  const assertFocusedClear = async (step: string) => {
    const result = await matrix(page).evaluate((table) => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) {
        return { ok: false, detail: "no focused element" };
      }
      const container = table.closest<HTMLElement>(
        "[data-slot=table-container]",
      );
      const head = table.querySelector("thead");
      const foot = table.querySelector("tfoot");
      if (!container || !head || !foot) {
        return { ok: false, detail: "missing table frame" };
      }
      const activeRect = active.getBoundingClientRect();
      const boxRect = container.getBoundingClientRect();
      const headRect = head.getBoundingClientRect();
      const footRect = foot.getBoundingClientRect();
      const clearTop = activeRect.top >= headRect.bottom - 1;
      const clearBottom = activeRect.bottom <= footRect.top + 1;
      const inBox =
        activeRect.left >= boxRect.left - 1 &&
        activeRect.right <= boxRect.right + 1 &&
        activeRect.top >= boxRect.top - 1 &&
        activeRect.bottom <= boxRect.bottom + 1;
      return {
        ok: clearTop && clearBottom && inBox,
        detail: `active=${Math.round(activeRect.top)}..${Math.round(activeRect.bottom)} headBottom=${Math.round(headRect.bottom)} footTop=${Math.round(footRect.top)} boxTop=${Math.round(boxRect.top)}..${Math.round(boxRect.bottom)} boxLeft=${Math.round(boxRect.left)}..${Math.round(boxRect.right)} activeLeft=${Math.round(activeRect.left)}..${Math.round(activeRect.right)}`,
      };
    });
    expect(result.ok, `${step}: ${result.detail}`).toBe(true);
  };

  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press("Tab");
    await assertFocusedClear(`tab down ${i + 1}`);
  }
  expect(await box.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);

  await box.evaluate((node) => {
    node.scrollTop = 6000;
  });
  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[0]?.dataset.index ?? -1);
      }),
    )
    .toBeGreaterThan(80);

  await matrix(page)
    .locator("tbody tr[data-index]")
    .nth(18)
    .locator("[data-breakdown-keyword]")
    .focus();
  const beforeUp = await box.evaluate((node) => node.scrollTop);
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press("Shift+Tab");
    await assertFocusedClear(`shift+tab up ${i + 1}`);
  }
  expect(await box.evaluate((node) => node.scrollTop)).toBeLessThan(beforeUp);
});

test("keeps the keyword column width steady while scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMatrix(page);

  const box = scroller(page);
  const keywordHeader = matrix(page).getByRole("columnheader", {
    name: "Keyword",
    exact: true,
  });
  const topWidth = (await keywordHeader.boundingBox())?.width ?? 0;
  expect(topWidth).toBeGreaterThan(0);

  await box.evaluate((node) => {
    node.scrollTop = 12000;
  });
  await expect
    .poll(async () =>
      box.evaluate((node) => {
        const rows = node.querySelectorAll<HTMLElement>("tbody tr[data-index]");
        return Number(rows[0]?.dataset.index ?? -1);
      }),
    )
    .toBeGreaterThan(200);

  const deepWidth = (await keywordHeader.boundingBox())?.width ?? 0;
  expect(deepWidth).toBe(topWidth);

  const check = await matrix(page)
    .locator("tbody tr[data-index]")
    .evaluateAll((rows) => {
      const overflowing: string[] = [];
      let truncated = 0;
      let gapRows = 0;
      let gapKeywordRoom = Number.POSITIVE_INFINITY;
      for (const row of rows) {
        const button = row.querySelector<HTMLElement>(
          "[data-breakdown-keyword]",
        );
        const cell = button?.closest("td");
        if (!button || !cell) continue;
        const buttonRect = button.getBoundingClientRect();
        const cellRect = cell.getBoundingClientRect();
        if (buttonRect.right > cellRect.right + 1) {
          overflowing.push(
            `${button.textContent}: button ${buttonRect.right} > cell ${cellRect.right}`,
          );
        }
        if (button.scrollWidth > button.clientWidth) {
          truncated += 1;
        }
        if (button.nextElementSibling?.textContent?.trim() === "Gap") {
          gapRows += 1;
          gapKeywordRoom = Math.min(gapKeywordRoom, buttonRect.width);
        }
      }
      return { overflowing, truncated, gapRows, gapKeywordRoom };
    });
  expect(check.overflowing).toEqual([]);
  expect(check.truncated).toBeGreaterThan(0);
  expect(check.gapRows).toBeGreaterThan(0);
  expect(check.gapKeywordRoom).toBeGreaterThanOrEqual(220);
});
