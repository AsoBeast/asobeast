import type { Page } from "@playwright/test";
import { PLAY_DESCRIPTION_DRAFT } from "./fixtures.mts";
import { hydrated } from "./hydrated.mts";
import { collectPageErrors } from "./page-errors.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const PAST_ORDINARY_PROXY_WAIT_MS = 3_000;

const draftRequest = (page: Page) =>
  page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().endsWith("/metadata/assistant"),
  );

const generateDrafts = async (page: Page) =>
  (
    await hydrated(page.getByRole("button", { name: "Generate drafts" }))
  ).click();

test.beforeEach(async ({ context }) => {
  await seedCookies(context, { e2e_metadata_ai: "1" });
});

test("drafts a chosen localization and sends it to the api", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata");

  const localization = page.getByRole("combobox", { name: "Localization" });
  await expect(localization).toHaveText("Primary listing");
  await localization.click();
  await expect(page.getByRole("option")).toHaveText([
    "Primary listing",
    "Arabic",
    "Chinese (Simplified)",
    "Chinese (Traditional)",
    "French",
    "Korean",
    "Portuguese (Brazil)",
    "Russian",
    "Spanish (Mexico)",
    "Vietnamese",
    "Polish",
  ]);
  await page.getByRole("option", { name: "Spanish (Mexico)" }).click();
  await expect(page).toHaveURL(/draftLocale=es-MX/);
  await expect(
    page.getByText("Drafts are written in Spanish (Mexico)."),
  ).toBeVisible();

  const request = draftRequest(page);
  await generateDrafts(page);
  expect((await request).postDataJSON()).toEqual({
    fields: ["title", "subtitle", "keywordField"],
    localization: "es-MX",
  });
  await expect(page.getByText("Drafted in Spanish (Mexico)")).toBeVisible();
});

test("a storefront language opens the drafts card on that language", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata?fieldLocale=es-MX");
  await page.evaluate(() => {
    document.addEventListener("focusin", (event) => {
      document.body.dataset.focusedText =
        (event.target as HTMLElement).textContent ?? "";
    });
  });

  await page
    .getByRole("button", { name: "Draft with AI: Spanish (Mexico)" })
    .click();

  await expect(page).toHaveURL(/draftLocale=es-MX/);
  const localization = page.getByRole("combobox", { name: "Localization" });
  await expect(localization).toBeFocused();
  await expect(localization).toHaveText("Spanish (Mexico)");
  await expect(page.locator("body")).toHaveAttribute(
    "data-focused-text",
    "Spanish (Mexico)",
  );
});

test("a google play app never sends a localization", async ({ page }) => {
  await page.goto("/apps/app-gp/metadata?draftLocale=es-MX");

  await expect(page.getByRole("heading", { name: "AI drafts" })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Localization" }),
  ).toHaveCount(0);
  const request = draftRequest(page);
  await generateDrafts(page);
  expect((await request).postDataJSON()).toEqual({
    fields: ["title", "shortDescription", "description"],
  });
});

test("says it is working until drafts slower than an ordinary request arrive", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    e2e_drafts_latency_ms: String(PAST_ORDINARY_PROXY_WAIT_MS),
  });
  await page.goto("/apps/app-1/metadata");
  const working = page.getByText(
    "Writing the drafts. Long texts can take more than a minute.",
  );
  await expect(working).toHaveCount(0);

  await generateDrafts(page);

  await expect(working).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Use in draft: Title" }),
  ).toBeVisible({ timeout: PAST_ORDINARY_PROXY_WAIT_MS * 3 });
  await expect(working).toHaveCount(0);
});

test("a draft field with an error cannot be used in one click", async ({
  page,
}) => {
  await page.goto("/apps/app-gp/metadata");
  await generateDrafts(page);

  const use = page.getByRole("button", { name: "Use in draft: Title" });
  await expect(use).toHaveAttribute("aria-disabled", "true");
  await expect(use).toHaveAccessibleDescription(
    'Google Play does not allow "free" here.',
  );
  await use.press("Enter");
  await expect(use).toBeFocused();
  await expect(page).not.toHaveURL(/mode=draft/);
  await expect(
    page.getByRole("button", { name: "Use in draft: Description" }),
  ).not.toHaveAttribute("aria-disabled", "true");
});

test("a deep link to another app store language keeps it and hydrates cleanly", async ({
  page,
}) => {
  const errors = collectPageErrors(page);

  await page.goto("/apps/app-1/metadata?draftLocale=ja");

  await expect(page.getByRole("combobox", { name: "Localization" })).toHaveText(
    "Japanese",
  );
  const request = draftRequest(page);
  await generateDrafts(page);
  expect((await request).postDataJSON()).toMatchObject({ localization: "ja" });
  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
});

for (const width of [375, 768, 820, 1440]) {
  test(`a draft with an issue keeps its copy button and lint rows inside its row at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/apps/app-long/metadata");
    await generateDrafts(page);

    const copies = page.getByRole("button", { name: /^Copy .+ draft$/ });
    await expect(copies).toHaveCount(3);

    const escapes = await copies.evaluateAll((buttons) =>
      buttons.flatMap((button) => {
        const card = button.closest("li");
        if (!card) return ["no row"];
        const inner = button.getBoundingClientRect();
        const outer = card.getBoundingClientRect();
        return inner.left >= outer.left &&
          inner.right <= outer.right &&
          card.scrollWidth <= card.clientWidth
          ? []
          : [button.getAttribute("aria-label")];
      }),
    );
    expect(escapes).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
}

const draftField = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "Draft listing" })
    .getByRole("textbox", { name, exact: true });

test("fills the draft from an assistant suggestion", async ({ page }) => {
  await page.goto("/apps/app-1/metadata");
  await generateDrafts(page);
  const preview = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().endsWith("/metadata/coverage-preview"),
  );

  await page.getByRole("button", { name: "Use in draft: Subtitle" }).click();

  await expect(page).toHaveURL(/mode=draft/);
  await expect(draftField(page, "Subtitle")).toHaveValue("Deep work sessions");
  await expect(draftField(page, "Subtitle")).toBeFocused();
  expect((await preview).postDataJSON()).toMatchObject({
    subtitle: "Deep work sessions",
  });
});

test("opens the folded description for a drafted description", async ({
  page,
}) => {
  await page.goto("/apps/app-gp/metadata");
  await generateDrafts(page);

  await page.getByRole("button", { name: "Use in draft: Description" }).click();

  await expect(page).toHaveURL(/mode=draft/);
  await expect(draftField(page, "Description")).toHaveValue(
    PLAY_DESCRIPTION_DRAFT,
  );
  await expect(draftField(page, "Description")).toBeFocused();
});

test("opens the folded description of an open draft", async ({ page }) => {
  await page.goto("/apps/app-gp/metadata?mode=draft");
  await expect(draftField(page, "Description")).toHaveCount(0);
  await generateDrafts(page);

  await page.getByRole("button", { name: "Use in draft: Description" }).click();

  await expect(draftField(page, "Description")).toHaveValue(
    PLAY_DESCRIPTION_DRAFT,
  );
  await expect(draftField(page, "Description")).toBeFocused();
});

test("fills the draft of the localization the assistant wrote for", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata?draftLocale=pl");
  await generateDrafts(page);
  await expect(page.getByText("Drafted in Polish")).toBeVisible();

  await page.getByRole("button", { name: "Use in draft: Title" }).click();

  await expect(page).toHaveURL(/market=pl/);
  await expect(page).toHaveURL(/localization=pl/);
  await expect(draftField(page, "Title")).toHaveValue("Focus Timer: Pomodoro");
});

test("leaves the live listing as it was", async ({ page }) => {
  await page.goto("/apps/app-1/metadata");
  await generateDrafts(page);
  await page.getByRole("button", { name: "Use in draft: Title" }).click();
  await expect(draftField(page, "Title")).toHaveValue("Focus Timer: Pomodoro");

  await page
    .getByRole("tablist", { name: "Listing mode" })
    .getByRole("tab", { name: "Live listing" })
    .click();

  await expect(
    page
      .getByRole("region", { name: "Listing fields" })
      .getByRole("textbox", { name: "Title", exact: true }),
  ).toHaveValue("Focus Timer");
});
