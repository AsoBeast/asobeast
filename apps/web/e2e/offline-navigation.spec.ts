import type { Page, Route } from "@playwright/test";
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

test("a chart picked while offline leaves the offline line alone on screen", async ({
  page,
  context,
}) => {
  await page.goto("/charts?view=table");
  const country = page.getByRole("combobox", { name: "Country" });
  await hydrated(country);
  await context.setOffline(true);
  await expect(offlineNote(page)).toBeVisible();

  await country.click();
  await page.getByRole("option", { name: "DE · Germany" }).click();

  await expect(country).toHaveText("DE · Germany");
  await expect(page.getByText(/^Loading App Store/)).toHaveCount(0);
  await expect(offlineNote(page)).toBeVisible();
});

test("a late answer of an earlier check never ends a newer offline line", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const network = { onLine: true };
    Object.defineProperty(navigator, "onLine", { get: () => network.onLine });
    for (const name of ["online", "offline"]) {
      window.addEventListener(
        name,
        () => {
          network.onLine = name === "online";
        },
        true,
      );
    }
  });
  const checks: Route[] = [];
  await page.route("**/manifest.webmanifest", (route) => {
    if (route.request().method() !== "HEAD") return route.continue();
    checks.push(route);
    return checks.length > 1 ? route.abort() : undefined;
  });
  const network = (name: "online" | "offline") =>
    page.evaluate((event) => {
      window.dispatchEvent(new Event(event));
    }, name);

  await openDashboard(page);
  await network("offline");
  await expect.poll(() => checks.length).toBe(1);
  await network("online");
  await network("offline");
  await expect(offlineNote(page)).toBeVisible();

  const settled = page.waitForResponse("**/manifest.webmanifest");
  await checks[0].fulfill({ status: 200 });
  await settled;
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(resolve)),
  );
  await expect(offlineNote(page)).toBeVisible();
});
