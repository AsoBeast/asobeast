import type { Page } from "@playwright/test";
import { APP_1_DETAIL, APP_RIVAL_ID, PRIVATE_FIELD_WORD } from "./fixtures.mts";
import { holdRequest, pressFromKeyboard } from "./held-request.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const REPORT = `/apps/${APP_1_DETAIL.id}/report`;

const today = () => new Date().toISOString().slice(0, 10);

const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

const printButton = (page: Page) =>
  page.getByRole("button", { name: "Print report" });

test("opens with the score, the main problems and the first fixes", async ({
  page,
}) => {
  await page.goto(REPORT);
  const summary = section(page, "Summary");

  await expect(
    summary.getByRole("img", { name: /^ASO score 74/ }),
  ).toBeVisible();
  await expect(summary.getByText("Good", { exact: true })).toBeVisible();
  await expect(summary.getByText("82% of the rubric measured")).toBeVisible();
  await expect(
    summary.getByText("Counts keywords from every market you track."),
  ).toBeVisible();

  const problems = summary.getByRole("list", { name: "Main problems" });
  await expect(problems.getByRole("listitem")).toHaveCount(2);
  await expect(problems.getByRole("listitem").first()).toContainText(
    "Subtitle",
  );

  const fixes = summary.getByRole("list", { name: "What to do first" });
  await expect(fixes.getByRole("listitem")).toHaveCount(4);
  await expect(fixes.getByRole("listitem").first()).toContainText(
    "Add a subtitle",
  );
  await expect(fixes.getByRole("listitem").first()).toContainText(
    "+4.2 points",
  );
});

test("names the file after the app and the day", async ({ page }) => {
  await page.goto(REPORT);

  await expect(page).toHaveTitle(
    `ASO report: ${APP_1_DETAIL.name}, ${today()}`,
  );
});

test("reads Report in the breadcrumb and adds no sidebar item", async ({
  page,
}) => {
  await page.goto(REPORT);

  await expect(
    page.getByRole("navigation", { name: "breadcrumb" }).getByText("Report", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Report", exact: true }),
  ).toHaveCount(0);
});

test("answers not found for a competitor", async ({ page }) => {
  await page.goto(`/apps/${APP_RIVAL_ID}/report`);

  await expect(printButton(page)).toHaveCount(0);
  await expect(section(page, "Summary")).toHaveCount(0);
  await expect(page.getByText(/not found/i).first()).toBeVisible();
});

test("names a section that failed on screen and on paper, then waits for the retry", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_audit_fail: "1" });
  await page.goto(REPORT);
  const failure = page
    .getByRole("alert")
    .filter({ hasText: "The summary could not be loaded" });
  await expect(failure).toBeVisible({ timeout: 20_000 });
  await expect(printButton(page)).not.toHaveAttribute("aria-disabled", "true");

  await page.emulateMedia({ media: "print" });
  await expect(failure).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  await context.clearCookies({ name: "e2e_audit_fail" });
  const held = await holdRequest(page, /\/apps\/app-1\/audit$/, "GET");
  await failure.getByRole("button", { name: "Try again" }).click();
  await expect(printButton(page)).toHaveAttribute("aria-disabled", "true");

  held.release();
  await expect(section(page, "Summary").getByRole("img")).toBeVisible();
  await expect(printButton(page)).not.toHaveAttribute("aria-disabled", "true");
});

test("keeps the print button focused and silent until the report is loaded", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printCalls = String(
        Number(document.documentElement.dataset.printCalls ?? 0) + 1,
      );
    };
  });
  await seedCookies(context, { e2e_audit_slow: "1" });
  await page.goto(REPORT, { waitUntil: "commit" });
  const button = printButton(page);
  const printed = page.locator("html");

  await pressFromKeyboard(button);
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(button).not.toHaveAttribute("disabled");
  await expect(printed).not.toHaveAttribute("data-print-calls");
  await expect(button).not.toHaveAttribute("aria-disabled", "true");
  await expect(button).toBeFocused();

  await button.press("Enter");
  await expect(printed).toHaveAttribute("data-print-calls", "1");
});

test("says on paper that a section was still loading", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_audit_slow: "1" });
  await page.goto(REPORT, { waitUntil: "commit" });
  const line = page.getByText(
    "This section had not finished loading when the report was printed.",
  );
  await expect(line).toBeAttached();
  await expect(line).toBeHidden();

  await page.emulateMedia({ media: "print" });
  await expect(line).toBeVisible();
  await expect(line).toHaveCount(0);
});

test("quotes no word of the private keyword field", async ({ page }) => {
  await page.goto("/apps/app-long/report");
  const fixes = section(page, "Summary").getByRole("list", {
    name: "What to do first",
  });

  await expect(fixes.getByRole("listitem")).toHaveCount(5);
  await expect(fixes).toContainText("Keyword field");
  await expect(page.locator("main")).not.toContainText(PRIVATE_FIELD_WORD);
});
