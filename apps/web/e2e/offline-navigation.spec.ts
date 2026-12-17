import type { Page } from "@playwright/test";
import { hydrated } from "./hydrated.mts";
import { expect, test } from "./session.mts";

const OFFLINE_NOTE = "You are offline. Pages open again once you reconnect.";

const offlineNote = (page: Page) =>
  page.getByRole("status").filter({ hasText: OFFLINE_NOTE });

const sidebarLink = (page: Page, name: string) =>
  page.locator('[data-slot="sidebar"]').getByRole("link", { name });

const headingOf = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

async function openDashboard(page: Page): Promise<void> {
  await page.goto("/");
  await hydrated(sidebarLink(page, "Alerts"));
}

test("a sidebar click keeps the page while offline and works after it", async ({
  page,
  context,
}) => {
  await openDashboard(page);
  await context.setOffline(true);
  await expect(offlineNote(page)).toBeVisible();

  await sidebarLink(page, "Alerts").click();
  await sidebarLink(page, "Alerts").press("Enter");
  await expect(offlineNote(page)).toBeVisible();
  await expect(page).toHaveURL("http://localhost:3000/");

  await context.setOffline(false);
  await expect(offlineNote(page)).toHaveCount(0);
  await sidebarLink(page, "Alerts").click();
  await expect(headingOf(page, "Alerts")).toBeVisible();
});

test("the command palette keeps the page while offline", async ({
  page,
  context,
}) => {
  await openDashboard(page);
  await context.setOffline(true);
  await expect(offlineNote(page)).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("option", { name: "Alerts" }).first().click();

  await expect(offlineNote(page)).toBeVisible();
  await expect(page).toHaveURL("http://localhost:3000/");
});

test("a server on the viewer's own machine stays usable without a network", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "onLine", { get: () => false });
  });
  await openDashboard(page);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));

  await sidebarLink(page, "Alerts").click();

  await expect(headingOf(page, "Alerts")).toBeVisible();
  await expect(offlineNote(page)).toHaveCount(0);
});

test("a link within the page still works while offline", async ({
  page,
  context,
}) => {
  await openDashboard(page);
  await context.setOffline(true);
  await expect(offlineNote(page)).toBeVisible();

  const skip = page.getByRole("link", { name: "Skip to content" });
  await skip.focus();
  await skip.press("Enter");

  await expect(page).toHaveURL(/#/);
});
