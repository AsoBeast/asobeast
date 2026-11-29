import type { Page } from "@playwright/test";
import { expect, test } from "./session.mts";

test.describe.configure({ mode: "serial" });

const MOCK_API = "http://localhost:4100";

const appsRegion = (page: Page) =>
  page.getByRole("region", { name: "Apps", exact: true });

const folderSelect = (page: Page) =>
  page.getByRole("combobox", { name: "Folder" });

test.beforeEach(async ({ request }) => {
  await request.get(`${MOCK_API}/__reset/app-folders`);
});

test("can create, rename, and delete custom app folders", async ({ page }) => {
  await page.goto("/");

  await expect(folderSelect(page)).toBeVisible();
  await folderSelect(page).click();
  await page.getByRole("option", { name: "Manage folders…" }).click();

  const dialog = page.getByRole("dialog", { name: "Manage folders" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("textbox", { name: "New folder name" }).fill("Games");
  await dialog.getByRole("button", { name: "Add" }).click();

  await expect(dialog.getByText("Games")).toBeVisible();

  await dialog.getByRole("button", { name: "Rename folder Games" }).click();
  const editInput = dialog.getByRole("textbox", {
    name: "Folder name",
    exact: true,
  });
  await editInput.fill("Casual Games");
  await dialog.getByRole("button", { name: "Save name" }).click();

  await expect(dialog.getByText("Casual Games")).toBeVisible();
  await expect(dialog.getByText("Games", { exact: true })).toHaveCount(0);

  await dialog
    .getByRole("button", { name: "Delete folder Casual Games" })
    .click();
  await expect(dialog.getByText("Casual Games")).toHaveCount(0);
  await expect(dialog.getByText(/No folders yet/)).toBeVisible();
});

test("can assign an app to a folder and filter by folder", async ({ page }) => {
  await page.goto("/");

  await folderSelect(page).click();
  await page.getByRole("option", { name: "Manage folders…" }).click();

  const dialog = page.getByRole("dialog", { name: "Manage folders" });
  await dialog
    .getByRole("textbox", { name: "New folder name" })
    .fill("Utilities");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog.getByText("Utilities")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  const row = appsRegion(page)
    .getByRole("row")
    .filter({ hasText: "Tomato Clock" });
  await row.getByRole("button", { name: "App actions, Tomato Clock" }).click();
  await page.getByRole("menuitem", { name: "Folder" }).hover();
  await page.getByRole("menuitemradio", { name: "Utilities" }).click();

  await folderSelect(page).click();
  await page.getByRole("option", { name: "Utilities" }).click();

  await expect(
    appsRegion(page).getByRole("row").filter({ hasText: "Tomato Clock" }),
  ).toBeVisible();
  await expect(
    appsRegion(page).getByRole("row").filter({ hasText: "Focus Timer" }),
  ).toHaveCount(0);

  await folderSelect(page).click();
  await page.getByRole("option", { name: "Uncategorized" }).click();

  await expect(
    appsRegion(page).getByRole("row").filter({ hasText: "Focus Timer" }),
  ).toHaveCount(2);
  await expect(
    appsRegion(page).getByRole("row").filter({ hasText: "Tomato Clock" }),
  ).toHaveCount(0);

  await folderSelect(page).click();
  await page.getByRole("option", { name: "All folders" }).click();

  await expect(
    appsRegion(page).getByRole("row").filter({ hasText: "Tomato Clock" }),
  ).toBeVisible();
  await expect(
    appsRegion(page).getByRole("row").filter({ hasText: "Focus Timer" }),
  ).toHaveCount(2);

  await page.getByRole("button", { name: "Choose an app" }).click();
  const switcher = page.getByRole("dialog", { name: "Switch app" });
  await expect(switcher).toBeVisible();
  await expect(switcher.getByText("Utilities", { exact: true })).toBeVisible();
  await expect(
    switcher.getByText("Uncategorized", { exact: true }),
  ).toBeVisible();
  await expect(
    switcher.getByRole("option", { name: "Manage folders" }),
  ).toBeVisible();
});
