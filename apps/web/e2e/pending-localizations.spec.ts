import type { Page, Request } from "@playwright/test";
import { APP_PENDING_LOCALES_ID } from "./fixtures.mts";
import { hydrated } from "./hydrated.mts";
import { localizationItem, seedLocalizations } from "./localizations.mts";
import { expect, test } from "./session.mts";

const METADATA = `/apps/${APP_PENDING_LOCALES_ID}/metadata`;
const NOTE =
  "More languages are on their way. The App Store did not answer for every language in time, so the rest are read in the background and show here within about ten minutes.";

const localizationReads = (page: Page): Request[] => {
  const reads: Request[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "GET" &&
      request.url().endsWith(`/apps/${APP_PENDING_LOCALES_ID}/localizations`)
    ) {
      reads.push(request);
    }
  });
  return reads;
};

const noteIn = (page: Page) =>
  page
    .getByRole("region", { name: "App Store localizations" })
    .getByRole("status")
    .filter({ hasText: NOTE });

test.describe.configure({ mode: "serial" });

test.afterEach(({ request }) =>
  seedLocalizations(request, APP_PENDING_LOCALES_ID),
);

test("says more languages are on their way until the background read lands", async ({
  page,
  request,
}) => {
  await seedLocalizations(request, APP_PENDING_LOCALES_ID, { pending: true });
  await page.clock.install();
  const reads = localizationReads(page);
  await page.goto(METADATA);

  await expect(noteIn(page)).toBeVisible();
  await expect(localizationItem(page, "English (U.K.)").trigger).toBeVisible();
  await expect(localizationItem(page, "Polish").trigger).toHaveCount(0);
  await hydrated(page.getByRole("button", { name: "Find localizations" }));

  await seedLocalizations(request, APP_PENDING_LOCALES_ID, {
    shipped: [{ localization: "pl", origin: "detected" }],
  });
  await page.clock.runFor(16_000);

  await expect(noteIn(page)).toBeHidden({ timeout: 15_000 });
  await expect(localizationItem(page, "Polish").trigger).toBeVisible();
  const settled = reads.length;
  await page.clock.runFor(60_000);
  expect(reads.length).toBe(settled);
});

test("says nothing about more languages once every one was read", async ({
  page,
}) => {
  await page.goto(METADATA);

  await expect(localizationItem(page, "English (U.K.)").trigger).toBeVisible();
  await expect(noteIn(page)).toHaveCount(0);
});
