import type { Page } from "@playwright/test";
import { formatDate } from "../src/lib/format";
import { SHELF_STATE_COOKIE } from "./competitors-fixtures.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const PAGE = "/apps/app-1/competitors";
const PLAY_PAGE = "/apps/app-benchmark-play/competitors";

const panel = (page: Page) =>
  page.getByRole("region", { name: "Pages that recommend your app" });
const pages = (page: Page) =>
  panel(page).getByRole("list", {
    name: "Pages that can recommend your app",
  });
const rows = (page: Page) => pages(page).getByRole("listitem");

async function open(page: Page, path = PAGE): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

test("the pages card counts the pages that recommend the app", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [SHELF_STATE_COOKIE]: "mixed" });
  await open(page);

  await expect(
    panel(page).getByText("On 2 of your competitors' pages"),
  ).toBeVisible();
  await expect(
    panel(page).getByText(
      `4 pages read, 2 of them recommend your app. Latest read: ${formatDate("2026-12-01")}.`,
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    panel(page).getByText("a place is a guide, not a ranking"),
  ).toBeVisible();
});

test("the two listed pages come first in store order with their place", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [SHELF_STATE_COOKIE]: "mixed" });
  await open(page);

  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).nth(0)).toContainText("Shelf Rival One");
  await expect(rows(page).nth(0)).toContainText("Place 1 of 10");
  await expect(rows(page).nth(0)).toContainText(
    `First seen ${formatDate("2026-11-18")}`,
  );
  await expect(rows(page).nth(1)).toContainText("Shelf Rival Two");
  await expect(rows(page).nth(1)).toContainText("Place 2 of 10");
  await expect(rows(page).nth(1)).toContainText(
    `First seen ${formatDate("2026-11-24")}`,
  );
});

test("a page read without the app says when it was last seen", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [SHELF_STATE_COOKIE]: "mixed" });
  await open(page);

  await expect(rows(page).nth(2)).toContainText("Quiet Rival");
  await expect(rows(page).nth(2)).toContainText("Not listed");
  await expect(rows(page).nth(2)).not.toContainText("Last seen");
  await expect(rows(page).nth(3)).toContainText("Fading Rival");
  await expect(rows(page).nth(3)).toContainText("Not listed");
  await expect(rows(page).nth(3)).toContainText(
    `Last seen ${formatDate("2026-11-30")}`,
  );
  await expect(rows(page).nth(4)).toContainText("Unread Rival");
  await expect(rows(page).nth(4)).toContainText(
    "Not read on its latest capture",
  );
});

test("a card without a listing page says none of them recommend the app", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [SHELF_STATE_COOKIE]: "none" });
  await open(page);

  await expect(
    panel(page).getByText("On none of your competitors' pages"),
  ).toBeVisible();
  await expect(
    panel(page).getByText(
      `3 pages read, none of them recommend your app. Latest read: ${formatDate("2026-12-01")}.`,
      { exact: true },
    ),
  ).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText("Not listed");
});

test("pages that were never read wait for their capture", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [SHELF_STATE_COOKIE]: "unread" });
  await open(page);

  await expect(
    panel(page).getByText("No page is read on its latest capture"),
  ).toBeVisible();
  await expect(
    panel(page).getByText(
      "Each competitor's You Might Also Like list is read with its next daily capture.",
    ),
  ).toBeVisible();
  await expect(pages(page)).toHaveCount(0);
});

test("an app without App Store competitors has nothing to read", async ({
  page,
}) => {
  await open(page, "/apps/app-2/competitors");

  await expect(panel(page).getByText("Nothing to read yet")).toBeVisible();
  await expect(
    panel(page).getByText(
      "Add an App Store competitor to see which of their pages the store recommends your app on.",
    ),
  ).toBeVisible();
  await expect(pages(page)).toHaveCount(0);
});

test("a failed pages read offers a retry", async ({ page, context }) => {
  await seedCookies(context, { [SHELF_STATE_COOKIE]: "fail" });
  await open(page);

  await expect(
    panel(page).getByText("The pages could not be loaded."),
  ).toBeVisible({ timeout: 20_000 });
  await context.clearCookies({ name: SHELF_STATE_COOKIE });
  await panel(page).getByRole("button", { name: "Retry" }).click();

  await expect(panel(page).getByText("Nothing to read yet")).toBeVisible();
  await expect(pages(page)).toHaveCount(0);
});

test("a Google Play app shows no pages card and reads nothing", async ({
  page,
}) => {
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("shelf-presence")) reads.push(request.url());
  });
  await open(page, PLAY_PAGE);

  await expect(panel(page)).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "How you compare" }),
  ).toBeVisible();
  expect(reads).toEqual([]);
});
