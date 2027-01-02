import type { Page } from "@playwright/test";
import { hydrated } from "./hydrated.mts";
import { DIFFICULTY_FAILING_COOKIE } from "./keyword-difficulties.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const KEYWORDS = "/apps/app-1/keywords";

const details = (page: Page) =>
  page.getByRole("dialog", { name: "Difficulty scoring details" });

const openDetails = async (page: Page, keyword = /focus timer/) => {
  const score = page
    .getByRole("row", { name: keyword })
    .getByRole("button", { name: /^Difficulty/ });
  await (await hydrated(score)).click();
};

const expectTiers = async (tiers: ReturnType<Page["getByRole"]>) => {
  await expect(tiers).toContainText(
    /Top 5\s*58\s*weakest: Deep Focus, 12,400 ratings/,
  );
  await expect(tiers).toContainText(
    /Top 10\s*40\s*weakest: Tiny Timer, 240 ratings/,
  );
  await expect(tiers).toContainText(/Top 20\s*33/);
  await expect(tiers.getByRole("listitem")).toHaveText([
    "Fewer than 3 of the top 10 titles use this phrase.",
    "At least 3 of the top 10 have fewer than 1,000 ratings.",
  ]);
};

test("the difficulty evidence breaks the score down by tier once opened", async ({
  page,
}) => {
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/difficulty")) reads.push(request.url());
  });
  await page.goto(KEYWORDS);
  const row = page.getByRole("row", { name: /focus timer/ });
  await (
    await hydrated(row.getByRole("button", { name: /^Popularity/ }))
  ).click();
  await expect(
    page.getByRole("dialog", { name: "Popularity scoring details" }),
  ).toBeVisible();
  expect(reads).toEqual([]);
  await page.keyboard.press("Escape");

  await openDetails(page);

  await expectTiers(
    details(page).getByRole("region", { name: "Difficulty by tier" }),
  );
  expect(reads).toHaveLength(1);
});

test("a brand page says how hard it is without its leader", async ({
  page,
}) => {
  await page.goto(KEYWORDS);
  await openDetails(page, /pomodoro/);

  await expect(
    details(page)
      .getByRole("region", { name: "Difficulty by tier" })
      .getByRole("listitem"),
  ).toHaveText(["Without the leading brand, difficulty is 44."]);
});

test("a short page counts its apps and an older score names the formula", async ({
  page,
}) => {
  await page.goto(KEYWORDS);
  await openDetails(page, /study timer/);

  const tiers = details(page).getByRole("region", {
    name: "Difficulty by tier",
  });
  await expect(tiers).toContainText(/Top 5 \(4 apps\)\s*21/);
  await expect(tiers).toContainText(/Top 10 \(4 apps\)\s*21/);
  await expect(tiers.getByRole("listitem")).toHaveText([
    "Tiers use the current formula.",
  ]);
});

test("the evidence scrolls inside a short window", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto(KEYWORDS);
  await openDetails(page);
  await expect(
    details(page).getByRole("region", { name: "Difficulty by tier" }),
  ).toBeVisible();
  const last = details(page).getByText("Confidence measures input");

  await last.scrollIntoViewIfNeeded();

  await expect(last).toBeInViewport({ ratio: 1 });
});

test("the keyword sheet shows the same tiers", async ({ page }) => {
  await page.goto(`${KEYWORDS}?keyword=kw-1`);

  await expectTiers(
    page
      .getByRole("dialog", { name: /^focus timer/ })
      .getByRole("region", { name: "Difficulty by tier" }),
  );
});

test("a failed read of the tiers offers a retry", async ({ page, context }) => {
  await seedCookies(context, { [DIFFICULTY_FAILING_COOKIE]: "1" });
  await page.goto(KEYWORDS);
  await openDetails(page);

  await expect(details(page).getByRole("alert")).toHaveText(
    "The difficulty by tier could not be loaded.",
    { timeout: 15_000 },
  );
  await context.clearCookies({ name: DIFFICULTY_FAILING_COOKIE });
  await details(page).getByRole("button", { name: "Retry" }).click();

  await expect(
    details(page).getByRole("region", { name: "Difficulty by tier" }),
  ).toBeVisible();
});
