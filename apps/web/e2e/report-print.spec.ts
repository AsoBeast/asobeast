import type { Locator, Page } from "@playwright/test";
import { APP_1_DETAIL } from "./fixtures.mts";
import { STOPPED_CHECKS_COOKIE } from "./report-fixtures.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const PAPERS = [
  ["A4", { width: 703, height: 1032 }],
  ["US Letter", { width: 725, height: 965 }],
] as const;

const ROUNDING_PX = 1;

const APPS = [APP_1_DETAIL.id, "app-long"];

const report = (page: Page) => page.locator('[data-slot="report"]');

async function openOnPaper(
  page: Page,
  id: string,
  size: { width: number; height: number },
) {
  await page.setViewportSize(size);
  await page.goto(`/apps/${id}/report`);
  await expect(
    page.getByRole("button", { name: "Print report" }),
  ).not.toHaveAttribute("aria-disabled", "true");
  await page.emulateMedia({ media: "print" });
}

const widest = (page: Page) =>
  report(page)
    .locator("*")
    .evaluateAll((nodes) =>
      Math.max(...nodes.map((node) => node.getBoundingClientRect().right)),
    );

const computed = (locator: Locator, property: string) =>
  locator.evaluateAll(
    (nodes, name) => [
      ...new Set(
        nodes.map((node) => getComputedStyle(node).getPropertyValue(name)),
      ),
    ],
    property,
  );

for (const [paper, size] of PAPERS) {
  for (const id of APPS) {
    test(`fits the summary of ${id} on the first ${paper} page`, async ({
      page,
    }) => {
      await openOnPaper(page, id, size);
      const summary = page.getByRole("region", { name: "Summary" });
      const box = await summary.boundingBox();
      if (!box) throw new Error("the summary did not print");

      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    });

    test(`runs nothing of ${id} off the ${paper} page`, async ({ page }) => {
      await openOnPaper(page, id, size);

      expect(await widest(page)).toBeLessThan(size.width + ROUNDING_PX);
    });
  }

  test(`runs no day of an older check off the ${paper} page`, async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [STOPPED_CHECKS_COOKIE]: "1" });
    await openOnPaper(page, APP_1_DETAIL.id, size);

    await expect(
      report(page)
        .getByText(/^last checked/)
        .first(),
    ).toBeVisible();
    expect(await widest(page)).toBeLessThan(size.width + ROUNDING_PX);
  });
}

test("keeps rows whole and headings with what they name", async ({ page }) => {
  await openOnPaper(page, APP_1_DETAIL.id, PAPERS[0][1]);

  expect(await computed(report(page).getByRole("row"), "break-inside")).toEqual(
    ["avoid"],
  );
  expect(
    await computed(report(page).getByRole("listitem"), "break-inside"),
  ).toEqual(["avoid"]);
  expect(
    await computed(
      report(page).locator('h2, [data-slot="report-heading"]'),
      "break-after",
    ),
  ).toEqual(["avoid"]);
  expect(
    await computed(
      report(page).locator('[data-slot="table-container"]'),
      "overflow-x",
    ),
  ).toEqual(["visible"]);
});

test("keeps the note on old checks whole and with the figures below it", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [STOPPED_CHECKS_COOKIE]: "1" });
  await openOnPaper(page, APP_1_DETAIL.id, PAPERS[1][1]);

  const note = report(page).getByText(/^The last keyword check here/);
  expect(await computed(note, "break-after")).toEqual(["avoid"]);
  expect(await computed(note, "break-inside")).toEqual(["avoid"]);
});

test("keeps a single visibility figure with its label", async ({ page }) => {
  await openOnPaper(page, "app-long", PAPERS[0][1]);

  expect(
    await computed(
      report(page).locator('[data-slot="chart-state"]'),
      "break-inside",
    ),
  ).toEqual(["avoid"]);
});
