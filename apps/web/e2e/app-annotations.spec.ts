import type { Page } from "@playwright/test";
import { ANNOTATION_LABEL_MAX_LENGTH } from "@asobeast/shared";
import { utcDaysAgo } from "./fixtures.mts";
import { COMPARE_FROM_DAYS_AGO } from "./rankings-fixtures.mts";
import { expect, test } from "./session.mts";

test.describe.configure({ mode: "serial" });

const MOCK_API = "http://localhost:4100";

const removeButton = (page: Page, label: string) =>
  page.getByRole("button", { name: `Remove ${label}` });

const confirmRemoval = (page: Page) =>
  page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();

const addButton = (page: Page) =>
  page.getByRole("button", { name: "Add annotation" });

const submitButton = (page: Page) =>
  page
    .getByRole("dialog", { name: "Add an annotation" })
    .getByRole("button", { name: "Add", exact: true });

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_API}/__reset/app-annotations`);
});

test("hands focus to the surviving row when a removal lands", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  await removeButton(page, "Release 5.20.0").click();
  await confirmRemoval(page);

  await expect(removeButton(page, "Release 5.20.0")).toHaveCount(0);
  await expect(removeButton(page, "Autumn campaign")).toBeFocused();
});

test("hands focus to the add button when the list empties", async ({
  page,
}) => {
  await page.goto("/apps/app-1/rankings");

  for (const label of [
    "Release 5.20.0",
    "Autumn campaign",
    "Keyword field rewrite",
  ]) {
    await removeButton(page, label).click();
    await confirmRemoval(page);
    await expect(removeButton(page, label)).toHaveCount(0);
  }

  await expect(page.getByText("No annotations yet")).toBeVisible();
  await expect(addButton(page)).toBeFocused();
});

test("removes an added annotation by its own id", async ({ page }) => {
  await page.goto("/apps/app-1/rankings");

  await removeButton(page, "Release 5.20.0").click();
  await confirmRemoval(page);
  await expect(removeButton(page, "Release 5.20.0")).toHaveCount(0);

  await addButton(page).click();
  const dateBox = page.getByLabel("Date", { exact: true });
  const labelBox = page.getByLabel("Label", { exact: true });
  const add = submitButton(page);

  await expect(async () => {
    await dateBox.fill("2030-02-01");
    await labelBox.fill("Fresh marker");
    await expect(dateBox).toHaveValue("2030-02-01");
    await expect(labelBox).toHaveValue("Fresh marker");
  }).toPass();
  await expect(add).toBeEnabled();
  await add.click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(addButton(page)).toBeFocused();
  const added = removeButton(page, "Fresh marker");
  await expect(added).toBeVisible();

  await added.click();
  await confirmRemoval(page);
  await expect(removeButton(page, "Fresh marker")).toHaveCount(0);
  await expect(removeButton(page, "Keyword field rewrite")).toBeVisible();
});

test("counts the label the way the api does", async ({ page }) => {
  await page.goto("/apps/app-1/rankings");

  await addButton(page).click();
  const dateBox = page.getByLabel("Date", { exact: true });
  const labelBox = page.getByLabel("Label", { exact: true });
  const add = submitButton(page);

  const heartsAtLimit = "❤️".repeat(ANNOTATION_LABEL_MAX_LENGTH);
  await expect(async () => {
    await dateBox.fill("2030-02-01");
    await labelBox.fill(heartsAtLimit);
    await expect(dateBox).toHaveValue("2030-02-01");
    await expect(labelBox).toHaveValue(heartsAtLimit);
  }).toPass();
  await expect(add).not.toHaveAttribute("aria-disabled", "true");

  await labelBox.fill(`${heartsAtLimit}❤️`);
  await expect(
    page.getByText(
      `${ANNOTATION_LABEL_MAX_LENGTH + 1} / ${ANNOTATION_LABEL_MAX_LENGTH}`,
      { exact: false },
    ),
  ).toBeVisible();
  await expect(add).toHaveAttribute("aria-disabled", "true");
});

test("shows an added annotation in the open comparison", async ({ page }) => {
  const from = utcDaysAgo(COMPARE_FROM_DAYS_AGO + 3);
  const to = utcDaysAgo(COMPARE_FROM_DAYS_AGO);
  await page.goto(
    `/apps/app-1/rankings?view=compare&compareFrom=${from}&compareTo=${to}`,
  );
  const between = page.getByRole("region", { name: "Between these days" });
  await expect(between).toBeVisible();
  await expect(between.getByText("Compared marker")).toHaveCount(0);

  await addButton(page).click();
  const dateBox = page.getByLabel("Date", { exact: true });
  const labelBox = page.getByLabel("Label", { exact: true });
  await expect(async () => {
    await dateBox.fill(utcDaysAgo(COMPARE_FROM_DAYS_AGO + 1));
    await labelBox.fill("Compared marker");
    await expect(labelBox).toHaveValue("Compared marker");
  }).toPass();
  await submitButton(page).click();

  await expect(between.getByText("Compared marker")).toBeVisible();

  await removeButton(page, "Compared marker").click();
  await confirmRemoval(page);
  await expect(between.getByText("Compared marker")).toHaveCount(0);
});
