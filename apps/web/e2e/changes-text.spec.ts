import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { contrastViolations, THEMES } from "./contrast-check.mts";
import {
  ADDED_DESCRIPTION_SENTENCE,
  APP_1_DESCRIPTION_CHANGE_ID,
  CHANGE_TEXT_AFTER_ID,
  CHANGE_TEXT_BOTH_ID,
  CHANGE_TEXT_EMPTY_BEFORE_ID,
  CHANGE_TEXT_FAIL_COOKIE,
  CHANGE_TEXT_PLAIN_ID,
  CHANGE_TEXT_STATE,
  CHANGES_STATE_COOKIE,
  DESCRIPTION_AFTER,
  DESCRIPTION_BEFORE,
  FIRST_SHORT_DESCRIPTION_AFTER,
  REMOVED_DESCRIPTION_SENTENCE,
  SHORT_DESCRIPTION_AFTER,
} from "./changes-fixtures.mts";
import { missingDescriptionIds } from "./described-by.mts";
import { utcTimestampDaysAgo } from "./fixtures.mts";
import { hydrated } from "./hydrated.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import { collectDomErrors, translateText } from "./translate.mts";
import { formatDayMonth } from "../src/lib/format";

const timeline = (page: Page) =>
  page.getByRole("region", { name: /^Listing changes/ });

const sheet = (page: Page, name: string | RegExp) =>
  page.getByRole("dialog", { name });

const openTextState = async (page: Page) => {
  await seedCookies(page.context(), {
    [CHANGES_STATE_COOKIE]: CHANGE_TEXT_STATE,
  });
  await page.goto("/apps/app-1/changes");
  await page.waitForLoadState("networkidle");
};

test("compares both stored texts, closes with Escape returning focus, and closes with Back", async ({
  page,
}) => {
  await openTextState(page);

  const row = timeline(page).locator(`[data-change-field="description"]`, {
    has: page.locator(`[data-change-text="${CHANGE_TEXT_BOTH_ID}"]`),
  });
  const button = row.getByRole("button", {
    name: /^Compare text of Description of Focus Timer/,
  });
  await expect(button).toBeVisible();
  await expect(button).toHaveText("Compare text");
  await expect(button).not.toHaveAttribute("aria-expanded");
  await expect(button).not.toHaveAttribute("aria-controls");
  await expect(row).toContainText(
    `${DESCRIPTION_BEFORE.length.toLocaleString("en-US")} chars`,
  );
  await expect(row).toContainText(
    `${DESCRIPTION_AFTER.length.toLocaleString("en-US")} chars`,
  );

  const opener = await hydrated(button);
  await opener.click();

  const dialog = sheet(page, "Text before and after: Description");
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`[?&]changeText=${CHANGE_TEXT_BOTH_ID}(&|$)`),
  );
  await expect(dialog).toContainText("Focus Timer");
  await expect(dialog).toContainText(
    formatDayMonth(utcTimestampDaysAgo(1).slice(0, 10)),
  );
  await expect(
    dialog.locator("del", { hasText: REMOVED_DESCRIPTION_SENTENCE }),
  ).toBeVisible();
  await expect(
    dialog.locator("ins", { hasText: ADDED_DESCRIPTION_SENTENCE }),
  ).toBeVisible();
  await expect(
    dialog.locator("del", { hasText: "Focus Timer helps you protect" }),
  ).toHaveCount(0);
  await expect(
    dialog.locator("ins", { hasText: "Focus Timer helps you protect" }),
  ).toHaveCount(0);
  await expect(dialog).toContainText("Focus Timer helps you protect");
  expect(await missingDescriptionIds(dialog)).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/changeText=/);
  await expect(opener).toBeFocused();

  await opener.click();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`[?&]changeText=${CHANGE_TEXT_BOTH_ID}(&|$)`),
  );

  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/changeText=/);
  await expect(opener).toBeFocused();
});

test("shows the stored-after notice and full new text when no earlier text was stored", async ({
  page,
}) => {
  await openTextState(page);

  const summaryRow = timeline(page).locator(`[data-change-field="summary"]`, {
    has: page.locator(`[data-change-text="${CHANGE_TEXT_AFTER_ID}"]`),
  });
  const button = summaryRow.getByRole("button", {
    name: /^Compare text of Short description in Germany of Focus Timer/,
  });
  await expect(button).toBeVisible();
  await (await hydrated(button)).click();

  const dialog = sheet(page, "Text before and after: Short description");
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`[?&]changeText=${CHANGE_TEXT_AFTER_ID}(&|$)`),
  );
  await expect(dialog).toContainText("Focus Timer");
  await expect(dialog).toContainText("Germany");
  await expect(dialog).toContainText(
    formatDayMonth(utcTimestampDaysAgo(2).slice(0, 10)),
  );
  await expect(
    dialog.getByText("The text before this change was not stored."),
  ).toBeVisible();
  await expect(dialog.locator('[data-slot="change-text-body"]')).toHaveText(
    SHORT_DESCRIPTION_AFTER,
  );
  await expect(dialog.locator("del")).toHaveCount(0);
  await expect(dialog.locator("ins")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  const firstRow = timeline(page).locator(`[data-change-field="summary"]`, {
    has: page.locator(`[data-change-text="${CHANGE_TEXT_EMPTY_BEFORE_ID}"]`),
  });
  const firstButton = firstRow.getByRole("button", {
    name: /^Compare text of Short description of Focus Timer/,
  });
  await (await hydrated(firstButton)).click();

  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(
    new RegExp(`[?&]changeText=${CHANGE_TEXT_EMPTY_BEFORE_ID}(&|$)`),
  );
  await expect(
    dialog.getByText(
      "The store showed no short description before this change.",
    ),
  ).toBeVisible();
  await expect(dialog.locator('[data-slot="change-text-body"]')).toHaveText(
    FIRST_SHORT_DESCRIPTION_AFTER,
  );
  await expect(dialog.locator("del")).toHaveCount(0);
  await expect(dialog.locator("ins")).toHaveCount(0);
});

test("omits Compare text on rows without stored text while keeping the character delta", async ({
  page,
}) => {
  await openTextState(page);

  const plainRow = timeline(page).locator(`[data-change-field="description"]`, {
    hasText: "1,840 chars",
  });
  await expect(plainRow).toHaveCount(1);
  await expect(plainRow).toContainText("2,210 chars");
  await expect(
    plainRow.locator(`[data-change-text="${CHANGE_TEXT_PLAIN_ID}"]`),
  ).toHaveCount(0);
  await expect(
    plainRow.getByRole("button", { name: /Compare text/ }),
  ).toHaveCount(0);

  const titleRow = timeline(page).locator('[data-change-field="title"]');
  await expect(titleRow).toHaveCount(1);
  await expect(
    titleRow.getByRole("button", { name: /Compare text/ }),
  ).toHaveCount(0);
});

test("shows an inline error on a failed read and recovers on retry without losing focus", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [CHANGES_STATE_COOKIE]: CHANGE_TEXT_STATE,
    [CHANGE_TEXT_FAIL_COOKIE]: "once",
  });
  await page.goto("/apps/app-1/changes");
  await page.waitForLoadState("networkidle");

  const opener = await hydrated(
    page.locator(`[data-change-text="${CHANGE_TEXT_BOTH_ID}"]`),
  );
  await opener.click();

  const dialog = sheet(page, "Text before and after: Description");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toHaveText(
    "The text for this change could not be loaded.",
  );
  await expect(dialog).not.toHaveAccessibleDescription(/Loading/);

  const retry = dialog.getByRole("button", { name: "Retry" });
  await retry.focus();
  await page.keyboard.press("Enter");

  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(
    dialog.locator("del", { hasText: REMOVED_DESCRIPTION_SENTENCE }),
  ).toBeVisible();
  await expect(
    dialog.locator("ins", { hasText: ADDED_DESCRIPTION_SENTENCE }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(false);
});

test("shows a plain unavailable message when the stored text answers 404", async ({
  page,
}) => {
  await page.goto("/apps/app-1/changes?changeText=chg-missing");
  await page.waitForLoadState("networkidle");

  const dialog = sheet(page, "Text before and after");
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("The stored text for this change is no longer available."),
  ).toBeVisible();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog).not.toHaveAccessibleDescription(/Loading/);

  await dialog.getByRole("button", { name: "Close" }).first().click();
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/changeText=/);
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(false);
});

test("fits a 375 px viewport with no horizontal overflow when open", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openTextState(page);

  const opener = await hydrated(
    page.locator(`[data-change-text="${CHANGE_TEXT_BOTH_ID}"]`),
  );
  await opener.click();

  const dialog = sheet(page, "Text before and after: Description");
  await expect(
    dialog.locator("del", { hasText: REMOVED_DESCRIPTION_SENTENCE }),
  ).toBeVisible();

  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
    "the document must not scroll sideways",
  ).toBe(true);
  expect(
    await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
    "the sheet must not scroll sideways",
  ).toBe(true);
});

test("opens directly from a link and survives browser translation", async ({
  page,
}) => {
  const errors = collectDomErrors(page);
  await page.goto(
    `/apps/app-1/changes?changeText=${APP_1_DESCRIPTION_CHANGE_ID}`,
  );
  const dialog = sheet(page, "Text before and after: Description");
  await expect(
    dialog.locator("del", { hasText: REMOVED_DESCRIPTION_SENTENCE }),
  ).toBeVisible();

  await translateText(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  const opener = await hydrated(
    page.locator(`[data-change-text="${APP_1_DESCRIPTION_CHANGE_ID}"]`),
  );
  await opener.click();
  await expect(
    dialog.locator("ins", { hasText: ADDED_DESCRIPTION_SENTENCE }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const theme of THEMES) {
  test(`the open sheet has no contrast or accessibility violation in the ${theme} theme`, async ({
    page,
  }) => {
    expect(
      await contrastViolations(
        page,
        theme,
        `/apps/app-1/changes?changeText=${APP_1_DESCRIPTION_CHANGE_ID}`,
        (sheetPage) =>
          sheetPage
            .getByRole("dialog", { name: "Text before and after: Description" })
            .locator("ins", { hasText: ADDED_DESCRIPTION_SENTENCE })
            .waitFor(),
      ),
    ).toEqual([]);

    const dialog = sheet(page, "Text before and after: Description");
    await expect(
      dialog.locator("del", { hasText: REMOVED_DESCRIPTION_SENTENCE }),
    ).toBeVisible();

    const { violations } = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withRules([
        "aria-valid-attr-value",
        "aria-prohibited-attr",
        "color-contrast",
        "list",
        "listitem",
      ])
      .analyze();
    expect(violations.map(({ id }) => id)).toEqual([]);
  });
}
