import type { Page, Route } from "@playwright/test";
import { PL_HISTORY_COOKIE } from "./fixtures.mts";
import { chooseKeywordMarket } from "./keyword-controls.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const KEYWORDS = "/apps/app-1/keywords";
const KEYWORDS_PATH = "/api/backend/apps/app-1/keywords";

const polishKeyword = (page: Page) =>
  page.getByRole("checkbox", { name: "Select minutnik skupienia" });

const isPolishRead = (url: URL) =>
  url.pathname === KEYWORDS_PATH && url.searchParams.get("country") === "pl";

const openPoland = (page: Page) => chooseKeywordMarket(page, /^Poland/);

test.beforeEach(async ({ context }) => {
  await seedCookies(context, { [PL_HISTORY_COOKIE]: "1" });
});

test("try again refetches a list that failed after the keywords page was open", async ({
  page,
}) => {
  let failing = false;
  await page.route(isPolishRead, (route) =>
    failing
      ? route.fulfill({ status: 500, json: { statusCode: 500 } })
      : route.fallback(),
  );
  await page.goto(KEYWORDS);
  await page.waitForLoadState("networkidle");

  failing = true;
  await openPoland(page);
  const boundary = page
    .getByRole("main")
    .getByRole("alert")
    .filter({ hasText: "Keywords could not be loaded" });
  await expect(boundary).toBeVisible({ timeout: 20_000 });

  failing = false;
  const refetched = page.waitForRequest((request) =>
    isPolishRead(new URL(request.url())),
  );
  await boundary.getByRole("button", { name: "Try again" }).click();
  await refetched;

  await expect(boundary).toBeHidden();
  await expect(page).toHaveURL(/country=pl/);
  await expect(polishKeyword(page)).toBeVisible();
});

test("a double press on try again refetches once and keeps the page", async ({
  page,
}) => {
  let failing = false;
  await page.route(isPolishRead, (route) =>
    failing
      ? route.fulfill({ status: 500, json: { statusCode: 500 } })
      : route.fallback(),
  );
  await page.goto(KEYWORDS);
  await page.waitForLoadState("networkidle");

  failing = true;
  await openPoland(page);
  const boundary = page
    .getByRole("main")
    .getByRole("alert")
    .filter({ hasText: "Keywords could not be loaded" });
  await expect(boundary).toBeVisible({ timeout: 20_000 });

  failing = false;
  await page.evaluate(() => {
    document.documentElement.dataset.kept = "true";
  });
  const reads: string[] = [];
  page.on("request", (request) => {
    if (isPolishRead(new URL(request.url()))) reads.push(request.url());
  });
  await boundary.getByRole("button", { name: "Try again" }).dblclick();

  await expect(boundary).toBeHidden();
  await expect(polishKeyword(page)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-kept", "true");
  expect(reads).toHaveLength(1);
});

const SHELL_PATHS = [
  "/api/backend/auth/status",
  "/api/backend/auth/me",
  "/api/backend/apps",
  "/api/backend/actions/summary",
  "/api/backend/health",
];

const isShellRead = (url: URL) => SHELL_PATHS.includes(url.pathname);

test("try again also recovers the shell reads that failed with the page", async ({
  page,
}) => {
  let failing = true;
  const answer = (route: Route) =>
    failing
      ? route.fulfill({ status: 500, json: { statusCode: 500 } })
      : route.fallback();
  await page.route(isShellRead, answer);
  await page.route(isPolishRead, answer);

  await page.goto(KEYWORDS);
  await openPoland(page);
  const boundary = page
    .getByRole("main")
    .getByRole("alert")
    .filter({ hasText: "Keywords could not be loaded" });
  await expect(boundary).toBeVisible({ timeout: 20_000 });

  const sidebar = page.getByRole("navigation", { name: "Main" });
  const admin = sidebar.getByRole("link", { name: "Admin", exact: true });
  const health = page.getByRole("banner").getByText("api", { exact: true });
  await expect(admin).toHaveCount(0);
  await expect(health).toHaveCount(0);

  failing = false;
  await boundary.getByRole("button", { name: "Try again" }).click();

  await expect(boundary).toBeHidden();
  await expect(
    sidebar.getByRole("button", { name: "Switch app, currently Focus Timer" }),
  ).toBeVisible();
  await expect(admin).toBeVisible();
  await expect(health).toBeVisible();
});

test("try again keeps focus off the page body", async ({ page }) => {
  let failing = false;
  await page.route(isPolishRead, (route) =>
    failing
      ? route.fulfill({ status: 500, json: { statusCode: 500 } })
      : route.fallback(),
  );
  await page.goto(KEYWORDS);
  await page.waitForLoadState("networkidle");

  failing = true;
  await openPoland(page);
  const boundary = page
    .getByRole("main")
    .getByRole("alert")
    .filter({ hasText: "Keywords could not be loaded" });
  await expect(boundary).toBeVisible({ timeout: 20_000 });

  failing = false;
  await boundary.getByRole("button", { name: "Try again" }).focus();
  await page.keyboard.press("Enter");

  await expect(boundary).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement;
        return (
          active !== null &&
          active !== document.body &&
          document.getElementById("main-content")?.contains(active) === true
        );
      }),
    )
    .toBe(true);
});
