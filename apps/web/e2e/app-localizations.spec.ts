import type { Page } from "@playwright/test";
import type { AppLocalizationsResult } from "@asobeast/shared";
import { contrastViolations, THEMES } from "./contrast-check.mts";
import {
  APP_DE_ENGLISH_ID,
  APP_DE_US_ENGLISH_ID,
  APP_PL_NATIVE_ID,
  APP_RIVAL_ID,
  DELISTED_COOKIE,
  type LocalizationSeed,
} from "./fixtures.mts";
import {
  expectContains,
  expectFitsViewport,
  settleAnimations,
} from "./dialog.mts";
import { hydrated } from "./hydrated.mts";
import {
  fieldRequests,
  LOCALES_APP,
  localizationItem,
  MOCK_API_URL,
  QUOTA_COOKIE,
  seedLocalizations,
} from "./localizations.mts";
import { fulfillJson } from "./plan-helpers.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import { typeInto } from "./type.mts";

const SECTION = "App Store localizations";
const APPLE_URL =
  "https://developer.apple.com/help/app-store-connect/reference/app-store-localizations/";
const MX_SEED = {
  markets: ["mx"],
  shipped: [{ localization: "es-MX", origin: "manual" }],
} satisfies LocalizationSeed;
const LOCALES_METADATA = `/apps/${LOCALES_APP}/metadata`;

test("replaces the storefront card with the app store localizations section", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata");

  const section = page.getByRole("region", { name: SECTION });
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Metadata",
    "Coverage by field",
    "Keyword coverage",
    SECTION,
    "Screenshot captions",
  ]);
  await expect(
    page.getByRole("region", { name: "Storefront localizations" }),
  ).toHaveCount(0);
  await section
    .getByRole("button", { name: "About App Store localizations" })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "A keyword field belongs to a language" })
      .getByText(
        "Search in every storefront on its list reads it, and words combine only within one localization.",
      ),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    section.getByRole("link", { name: /Apple.s localization table/ }),
  ).toHaveAttribute("href", APPLE_URL);
  await expect(
    section.getByText(
      "Each localization has its own 30 character title, 30 character subtitle and 100 character keyword field.",
    ),
  ).toBeVisible();
});

test("lists one accordion item per shipped localization with the markets that read it", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata");

  const triggers = page
    .getByRole("region", { name: SECTION })
    .locator("[data-slot=accordion-trigger]");
  await expect(triggers).toHaveCount(4);
  await expect(triggers.nth(0)).toContainText("English (U.S.)");
  await expect(triggers.nth(1)).toContainText("English (U.K.)");
  await expect(triggers.nth(2)).toContainText("Polish");
  await expect(triggers.nth(3)).toContainText("Spanish (Mexico)");

  const us = localizationItem(page, "English (U.S.)").trigger;
  await expect(us).toContainText("Home");
  await expect(us).toContainText("US · Default");
  const gb = localizationItem(page, "English (U.K.)").trigger;
  await expect(gb).toContainText("GB · Default");
  await expect(gb).toContainText("PL · Default");
  const pl = localizationItem(page, "Polish").trigger;
  await expect(pl).toContainText("Detected");
  await expect(pl).toContainText("PL · Also");
  await expect(
    localizationItem(page, "Spanish (Mexico)").trigger,
  ).toContainText("US · Also");
});

test("shows which of your markets read each localization in a matrix", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata");

  const matrix = page.getByRole("table", {
    name: "Which of your markets read each localization",
  });
  await expect(matrix.getByRole("columnheader")).toHaveText([
    "Read in your markets",
    "US United States",
    "GB United Kingdom",
    "PL Poland",
  ]);
  const cellsOf = (name: string) =>
    matrix
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: new RegExp(name) }) })
      .getByRole("cell");
  await expect(cellsOf("English \\(U\\.K\\.\\)")).toContainText([
    "Not read",
    "Default",
    "Default",
  ]);
  await expect(cellsOf("Spanish \\(Mexico\\)")).toContainText([
    "Also",
    "Not read",
    "Not read",
  ]);
  await expect(cellsOf("Polish")).toContainText([
    "Not read",
    "Not read",
    "Also",
  ]);
});

test("opens the item that ?fieldLocale= names and leaves the others closed", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata?fieldLocale=es-MX");

  const spanish = localizationItem(page, "Spanish (Mexico)");
  await expect(spanish.trigger).toHaveAttribute("aria-expanded", "true");
  for (const name of ["English (U.S.)", "English (U.K.)", "Polish"]) {
    await expect(localizationItem(page, name).trigger).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  }
  await expect(
    page.getByRole("textbox", { name: "Spanish (Mexico) keyword field" }),
  ).toHaveValue("temporizador,enfoque");
  await expect(spanish.panel.getByText("20/100")).toBeVisible();
});

test("writes the open item into the url without adding history", async ({
  page,
}) => {
  await page.goto("/apps/app-1/metadata");
  const length = await page.evaluate(() => history.length);
  const polish = localizationItem(page, "Polish").trigger;

  await polish.click();
  await expect(page).toHaveURL(/fieldLocale=pl/);
  expect(await page.evaluate(() => history.length)).toBe(length);

  await polish.click();
  await expect(page).not.toHaveURL(/fieldLocale/);
  expect(await page.evaluate(() => history.length)).toBe(length);
});

test("offers drafting with ai on every localization but the home one", async ({
  context,
  page,
}) => {
  await seedCookies(context, { e2e_metadata_ai: "1" });

  await page.goto("/apps/app-1/metadata?fieldLocale=en-US");
  await expect(
    page.getByRole("textbox", { name: "English (U.S.) keyword field" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Draft with AI: English (U.S.)" }),
  ).toHaveCount(0);

  await page.goto("/apps/app-1/metadata?fieldLocale=es-MX");
  const draft = page.getByRole("button", {
    name: "Draft with AI: Spanish (Mexico)",
  });
  await expect(draft).toBeVisible();
  await draft.click();
  await expect(page).toHaveURL(/draftLocale=es-MX/);
});

test("says so and retries when the localizations cannot be loaded", async ({
  context,
  page,
}) => {
  await context.addCookies([
    {
      name: "e2e-localizations-error",
      value: "1",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.goto("/apps/app-1/metadata");

  await expect(
    page.getByText("Localizations could not be loaded."),
  ).toBeVisible();
  await expect(page.getByText("Metadata could not be loaded")).toHaveCount(0);

  await context.clearCookies({ name: "e2e-localizations-error" });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    localizationItem(page, "Spanish (Mexico)").trigger,
  ).toBeVisible();
});

for (const theme of THEMES) {
  test(`has no contrast violation with a localization open in the ${theme} theme`, async ({
    page,
  }) => {
    expect(
      await contrastViolations(
        page,
        theme,
        "/apps/app-1/metadata?fieldLocale=es-MX",
      ),
    ).toEqual([]);
  });
}

test.describe("on the locale lab", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    await seedLocalizations(page.request, LOCALES_APP);
  });

  const editor = (page: Page, name: string) =>
    page.getByRole("textbox", { name: `${name} keyword field` });

  const save = (page: Page) =>
    page.getByRole("button", { name: "Save keyword field" });

  const confirmSave = (page: Page) =>
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Save and track" })
      .click();

  test("arrives with the page and the browser never asks for it", async ({
    page,
  }) => {
    const html = await page.request
      .get(LOCALES_METADATA)
      .then((response) => response.text());
    expect(html).toContain("Each localization has its own");
    await seedLocalizations(page.request, LOCALES_APP);

    const requested: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith("/localizations")) {
        requested.push(request.url());
      }
    });
    await page.goto(LOCALES_METADATA);
    await page.waitForLoadState("networkidle");

    expect(requested).toEqual([]);
    expect(await fieldRequests(page.request, LOCALES_APP)).toEqual([
      `GET /apps/${LOCALES_APP}/localizations`,
    ]);
  });

  test("a google play app gets no section and asks for no localization or keyword field", async ({
    page,
  }) => {
    await page.goto(LOCALES_METADATA);
    await expect(page.getByRole("region", { name: SECTION })).toBeVisible();
    expect(await fieldRequests(page.request, LOCALES_APP)).toHaveLength(1);

    const requested: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (
        pathname.includes("/localizations") ||
        pathname.includes("/keyword-field")
      ) {
        requested.push(pathname);
      }
    });
    await page.goto("/apps/app-gp/metadata");

    await expect(
      page.getByRole("heading", { name: "Keyword coverage" }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: SECTION })).toHaveCount(0);
    expect(await fieldRequests(page.request, "app-gp")).toEqual([]);
    expect(requested).toEqual([]);
  });

  test("a competitor app gets no section and asks for no localization or keyword field", async ({
    page,
  }) => {
    const requested: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (
        pathname.includes("/localizations") ||
        pathname.includes("/keyword-fields")
      ) {
        requested.push(pathname);
      }
    });
    await page.goto(`/apps/${APP_RIVAL_ID}/metadata`);

    await expect(
      page.getByRole("heading", { name: "Keyword coverage" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh" })).toBeVisible();
    await expect(page.getByRole("region", { name: SECTION })).toHaveCount(0);
    await expect(
      page.getByText("Localizations could not be loaded"),
    ).toHaveCount(0);
    expect(await fieldRequests(page.request, APP_RIVAL_ID)).toEqual([]);
    expect(requested).toEqual([]);
  });

  test("hides the matrix when there is one market and one localization", async ({
    page,
  }) => {
    await page.goto(LOCALES_METADATA);
    await expect(editor(page, "English (U.S.)")).toBeVisible();
    await expect(
      page.getByRole("region", { name: SECTION }).getByRole("table"),
    ).toHaveCount(0);

    await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
    await page.reload();
    const matrix = page.getByRole("table", {
      name: "Which of your markets read each localization",
    });
    await expect(matrix.getByRole("columnheader")).toHaveText([
      "Read in your markets",
      "US United States",
      "MX Mexico",
    ]);
  });

  test("opens the only localization of an app and keeps it open", async ({
    page,
  }) => {
    await page.goto(LOCALES_METADATA);

    const { trigger } = localizationItem(page, "English (U.S.)");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(trigger).toHaveAttribute("aria-disabled", "true");
    await trigger.click({ force: true });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(editor(page, "English (U.S.)")).toBeVisible();
  });

  test("names the storefronts that read a localization none of your markets reads", async ({
    page,
  }) => {
    await seedLocalizations(page.request, LOCALES_APP, {
      shipped: [{ localization: "ja", origin: "manual" }],
    });
    await page.goto(`${LOCALES_METADATA}?fieldLocale=ja`);

    const japanese = localizationItem(page, "Japanese");
    await expect(japanese.trigger).toContainText("Not read in your markets");
    await expect(japanese.panel).toContainText(
      "None of your markets reads Japanese. Storefronts that read it: Japan.",
    );
    await expect(japanese.panel).toContainText(
      "Add one of them as a keyword market to track these phrases there.",
    );
  });

  test("counts letters such as ą once, as App Store Connect does", async ({
    page,
  }) => {
    await page.goto(LOCALES_METADATA);
    const box = editor(page, "English (U.S.)");

    await typeInto(
      box,
      "geoguessr,geoguess,zgadywanka,stolice,miasto,lokalizacja,państwo,podróże,zabytki,odkrywca,kontynenty",
    );

    await expect(page.getByText("100/100", { exact: true })).toBeVisible();
    await expect(save(page)).toBeEnabled();
    await expect(box).not.toHaveAttribute("aria-invalid", "true");
  });

  test("refuses to save past the character limit", async ({ page }) => {
    await page.goto(LOCALES_METADATA);
    const box = editor(page, "English (U.S.)");

    await typeInto(box, "a".repeat(100));
    await expect(page.getByText("100/100", { exact: true })).toBeVisible();
    await expect(save(page)).toBeEnabled();

    await typeInto(box, "a".repeat(105));
    await expect(page.getByText("5 over the limit")).toBeVisible();
    await expect(save(page)).toBeDisabled();
    await expect(box).toHaveAttribute("aria-invalid", "true");
  });

  test("ignores duplicates the api drops", async ({ page }) => {
    await page.goto(LOCALES_METADATA);

    await typeInto(editor(page, "English (U.S.)"), "a,".repeat(60));

    await expect(
      localizationItem(page, "English (U.S.)").panel.getByText("1/100", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(save(page)).toBeEnabled();
  });

  test("ignores spacing after commas", async ({ page }) => {
    await page.goto(LOCALES_METADATA);

    await typeInto(editor(page, "English (U.S.)"), "fitness, workout, running");

    const panel = localizationItem(page, "English (U.S.)").panel;
    await expect(panel.getByText("23/100", { exact: true })).toBeVisible();
    await expect(
      panel.getByText("Stored as fitness,workout,running"),
    ).toBeVisible();
  });

  test("collapses case and repetition into one phrase", async ({ page }) => {
    await page.goto(LOCALES_METADATA);

    await typeInto(editor(page, "English (U.S.)"), "Fitness,FITNESS, fitness");

    const panel = localizationItem(page, "English (U.S.)").panel;
    await expect(panel.getByText("7/100", { exact: true })).toBeVisible();
    await expect(panel.getByText("Stored as fitness")).toBeVisible();
  });

  test("keeps Save disabled only for an untouched empty field", async ({
    page,
  }) => {
    await seedLocalizations(page.request, LOCALES_APP, {
      shipped: [{ localization: "es-MX", origin: "manual" }],
      fields: {},
    });
    await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
    await expect(save(page)).toBeDisabled();
    await typeInto(editor(page, "Spanish (Mexico)"), "alpha");
    await expect(save(page)).toBeEnabled();

    await seedLocalizations(page.request, LOCALES_APP, {
      fields: { "en-US": ["alpha", "beta"] },
    });
    await page.goto(LOCALES_METADATA);
    await expect(editor(page, "English (U.S.)")).toHaveValue("alpha,beta");
    await expect(save(page)).toBeEnabled();
    const put = page.waitForRequest(
      (request) =>
        request.method() === "PUT" &&
        request.url().endsWith("/keyword-fields/en-US"),
    );
    await save(page).click();
    await expect(
      page.getByRole("dialog").getByText("2 new", { exact: true }),
    ).toBeVisible();
    await confirmSave(page);
    expect((await put).postDataJSON()).toEqual({
      text: "alpha,beta",
      trackIn: ["us"],
    });
  });

  test("keeps an unsaved draft when its item closes and reopens", async ({
    page,
  }) => {
    await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
    await page.goto(LOCALES_METADATA);
    const { trigger } = localizationItem(page, "English (U.S.)");
    const box = editor(page, "English (U.S.)");

    await trigger.click();
    await typeInto(box, "alpha,beta");
    await trigger.click();
    await expect(box).toBeHidden();
    await expect(save(page)).toHaveCount(0);

    await trigger.click();
    await expect(box).toHaveValue("alpha,beta");
    await expect(save(page)).toBeEnabled();
  });

  test("saves the field into every market that reads it and keeps it after a reload", async ({
    page,
  }) => {
    await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
    await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
    const box = editor(page, "Spanish (Mexico)");

    await typeInto(box, "temporizador");
    const put = page.waitForRequest(
      (request) =>
        request.method() === "PUT" &&
        request.url().endsWith("/keyword-fields/es-MX"),
    );
    await save(page).click();
    await confirmSave(page);

    expect((await put).postDataJSON()).toEqual({
      text: "temporizador",
      trackIn: ["us", "mx"],
    });
    await expect(
      page.getByText("Saved the Spanish (Mexico) keyword field"),
    ).toBeVisible();
    await expect(
      page.getByText("1 phrase tracked in United States and Mexico"),
    ).toBeVisible();
    await expect(
      localizationItem(page, "Spanish (Mexico)").trigger,
    ).toContainText("12/100");

    await page.reload();
    await expect(box).toHaveValue("temporizador");
  });

  test("can be emptied, which is how its phrases are untracked", async ({
    page,
  }) => {
    await seedLocalizations(page.request, LOCALES_APP, {
      ...MX_SEED,
      fields: { "es-MX": ["a", "b"] },
      tracked: { us: ["a", "b"], mx: ["a", "b"] },
    });
    await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
    const box = editor(page, "Spanish (Mexico)");

    await typeInto(box, "");
    await save(page).click();
    await confirmSave(page);

    await expect(page.getByText("The field is empty.")).toBeVisible();
    await page.reload();
    await expect(box).toHaveValue("");
    const listed = (await (
      await page.request.get(
        `${MOCK_API_URL}/apps/${LOCALES_APP}/localizations`,
      )
    ).json()) as AppLocalizationsResult;
    expect(
      listed.localizations.find((item) => item.localization === "es-MX"),
    ).toMatchObject({ phrases: [], origin: "manual" });
  });

  test("saves two localizations side by side", async ({ page }) => {
    await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
    await page.goto(LOCALES_METADATA);
    const english = localizationItem(page, "English (U.S.)").trigger;
    const spanish = localizationItem(page, "Spanish (Mexico)").trigger;

    await english.click();
    await typeInto(editor(page, "English (U.S.)"), "focus timer");
    await save(page).click();
    await confirmSave(page);
    await expect(
      page.getByText("Saved the English (U.S.) keyword field"),
    ).toBeVisible();

    await spanish.click();
    await typeInto(editor(page, "Spanish (Mexico)"), "temporizador");
    await save(page).click();
    await confirmSave(page);
    await expect(
      page.getByText("Saved the Spanish (Mexico) keyword field"),
    ).toBeVisible();

    await page.reload();
    await expect(editor(page, "Spanish (Mexico)")).toHaveValue("temporizador");
    await english.click();
    await expect(editor(page, "English (U.S.)")).toHaveValue("focus timer");
  });

  test.describe("confirming where a save tracks", () => {
    const TRACKED_ALPHA_BETA = {
      ...MX_SEED,
      fields: { "es-MX": ["alpha", "beta"] },
      tracked: { us: ["alpha", "beta"], mx: ["alpha", "beta"] },
    } satisfies LocalizationSeed;

    const dialog = (page: Page) => page.getByRole("dialog");

    async function putOf(
      page: Page,
      localization: string,
      act: () => Promise<void>,
    ): Promise<unknown> {
      const put = page.waitForRequest(
        (request) =>
          request.method() === "PUT" &&
          request.url().endsWith(`/keyword-fields/${localization}`),
      );
      await act();
      return (await put).postDataJSON();
    }

    async function openSpanishDialog(page: Page, text: string) {
      await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
      await typeInto(editor(page, "Spanish (Mexico)"), text);
      await save(page).click();
      await expect(dialog(page)).toBeVisible();
    }

    test("returns focus to the save button when the review is dismissed", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador, enfoque");

      await page.keyboard.press("Escape");

      await expect(dialog(page)).toBeHidden();
      await expect(save(page)).toBeFocused();
    });

    test("saves straight away when nothing new would be tracked", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, TRACKED_ALPHA_BETA);
      await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
      await typeInto(editor(page, "Spanish (Mexico)"), "beta,alpha");

      const checked = page.waitForRequest(
        (request) =>
          request.method() === "POST" &&
          request.url().endsWith("/keyword-fields/es-MX/preview"),
      );
      const body = await putOf(page, "es-MX", async () => {
        await save(page).click();
        await checked;
      });

      expect(body).toEqual({ text: "beta,alpha", trackIn: ["us", "mx"] });
      await expect(dialog(page)).toHaveCount(0);
      await expect(
        page.getByText("Saved the Spanish (Mexico) keyword field"),
      ).toBeVisible();
    });

    test("asks where to track new phrases", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador, enfoque");

      const modal = page.getByRole("dialog", {
        name: "Save the Spanish (Mexico) keyword field",
      });
      await expect(modal).toHaveAccessibleDescription(
        "Choose the markets that should track its phrases. Every market on its list reads the field either way.",
      );
      await expect(
        modal.getByText("2 new phrases: temporizador, enfoque"),
      ).toBeVisible();
      await expect(
        modal.getByRole("checkbox", { name: "United States" }),
      ).toBeChecked();
      await expect(
        modal.getByRole("checkbox", { name: "Mexico" }),
      ).toBeChecked();
      await expect(modal.getByText("2 new", { exact: true })).toHaveCount(2);
      await expect(modal.getByText("Also", { exact: true })).toBeVisible();
      await expect(modal.getByText("Default", { exact: true })).toBeVisible();
      await expect(
        modal.getByText(
          "Adds 4 keyword markets and about 4 store requests a day.",
        ),
      ).toBeVisible();
      await expect(modal.getByRole("button", { name: "Cancel" })).toBeVisible();
      await expect(
        modal.getByRole("button", { name: "Save and track" }),
      ).toBeVisible();
    });

    test("lists the phrases of a field typed with other commas one by one", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "写真，加工、動画，編集");

      await expect(
        dialog(page).getByText("4 new phrases: 写真, 加工, 動画, 編集"),
      ).toBeVisible();
    });

    test("sums the cost of the ticked markets and sends them as trackIn", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador, enfoque");

      await dialog(page)
        .getByRole("checkbox", { name: "United States" })
        .click();
      await expect(
        dialog(page).getByText(
          "Adds 2 keyword markets and about 2 store requests a day.",
        ),
      ).toBeVisible();
      const body = await putOf(page, "es-MX", () =>
        dialog(page).getByRole("button", { name: "Save and track" }).click(),
      );

      expect(body).toEqual({ text: "temporizador, enfoque", trackIn: ["mx"] });
      await expect(page.getByText("2 phrases tracked in Mexico")).toBeVisible();
      await expect(page.getByText("Queued · scoring")).toBeVisible();
    });

    test("saves without tracking when no market is ticked", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador, enfoque");

      await dialog(page)
        .getByRole("checkbox", { name: "United States" })
        .click();
      await dialog(page).getByRole("checkbox", { name: "Mexico" }).click();
      await expect(dialog(page).getByText("Tracks nothing new.")).toBeVisible();
      const body = await putOf(page, "es-MX", () =>
        dialog(page).getByRole("button", { name: "Save", exact: true }).click(),
      );

      expect(body).toMatchObject({ trackIn: [] });
      await expect(
        page.getByText("Its phrases are not tracked in any market"),
      ).toBeVisible();
      await expect(page.getByText("Queued · scoring")).toHaveCount(0);
    });

    test("names the phrases that leave the field", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, TRACKED_ALPHA_BETA);
      await openSpanishDialog(page, "alpha");

      await expect(
        dialog(page).getByText(
          "1 phrase leaves the field and stops being tracked as a keyword field phrase in United States and Mexico",
        ),
      ).toBeVisible();
      await expect(dialog(page).getByText(/new phrase/)).toHaveCount(0);
      await expect(dialog(page).getByText("Tracks nothing new.")).toBeVisible();
    });

    test("warns when the plan cannot hold the new keyword markets", async ({
      context,
      page,
    }) => {
      await seedCookies(context, { [QUOTA_COOKIE]: "3" });
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador, enfoque");

      await expect(
        dialog(page).getByText("4 of 3 keyword markets after saving."),
      ).toBeVisible();
      await expect(
        dialog(page).getByRole("link", { name: "See plans" }),
      ).toHaveAttribute("href", "/upgrade");
      await expect(
        dialog(page).getByRole("button", { name: "Save and track" }),
      ).toBeDisabled();

      await dialog(page)
        .getByRole("checkbox", { name: "United States" })
        .click();
      await expect(
        dialog(page).getByText("2 of 3 keyword markets after saving."),
      ).toBeVisible();
      await expect(
        dialog(page).getByRole("link", { name: "See plans" }),
      ).toHaveCount(0);
      await expect(
        dialog(page).getByRole("button", { name: "Save and track" }),
      ).toBeEnabled();
    });

    test("shows the plan quota without a warning while the save fits", async ({
      context,
      page,
    }) => {
      await seedCookies(context, { [QUOTA_COOKIE]: "10" });
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador, enfoque");

      await expect(
        dialog(page).getByText("4 of 10 keyword markets after saving."),
      ).toBeVisible();
      await expect(
        dialog(page).getByRole("link", { name: "See plans" }),
      ).toHaveCount(0);
      await expect(
        dialog(page).getByRole("button", { name: "Save and track" }),
      ).toBeEnabled();
    });

    test("cannot be closed while the save runs", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/keyword-fields/es-MX", async (route) => {
        await held;
        await route.continue();
      });
      await openSpanishDialog(page, "temporizador");

      await dialog(page)
        .getByRole("button", { name: "Save and track" })
        .click();
      const cancel = dialog(page).getByRole("button", { name: "Cancel" });
      await expect(cancel).toBeDisabled();
      await page.keyboard.press("Escape");
      await page.mouse.click(5, 5);
      await expect(dialog(page)).toBeVisible();
      await expect(cancel).toBeDisabled();

      release();
      await expect(dialog(page)).toHaveCount(0);
      await expect(
        page.getByText("Saved the Spanish (Mexico) keyword field"),
      ).toBeVisible();
    });

    test("keeps the field read only while the save is checked, so nothing typed meanwhile is lost", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/keyword-fields/es-MX/preview", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
      const field = editor(page, "Spanish (Mexico)");
      await typeInto(field, "temporizador");

      await save(page).click();
      await expect(field).toHaveAttribute("readonly", "");
      await field.press("End");
      await page.keyboard.type(",extra");

      await expect(field).toHaveValue("temporizador");
      release();
      await expect(dialog(page)).toBeVisible();
    });

    test("keeps the dialog open and shows the refusal when the plan limit was reached meanwhile", async ({
      context,
      page,
    }) => {
      await seedCookies(context, { e2e_field_race: "1" });
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador");

      await dialog(page)
        .getByRole("button", { name: "Save and track" })
        .click();

      await expect(
        dialog(page).getByText(
          "Keyword markets limit reached: 998 of 1000 used on the indie plan, 5 more requested",
        ),
      ).toBeVisible();
      await expect(
        page.getByText("Saved the Spanish (Mexico) keyword field"),
      ).toHaveCount(0);
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(editor(page, "Spanish (Mexico)")).toHaveValue(
        "temporizador",
      );
    });

    test.describe("retrying after a failure", () => {
      const UNAVAILABLE = "Redis is briefly unavailable";

      async function failOnce(page: Page, path: string): Promise<() => void> {
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        let calls = 0;
        await page.route(path, async (route) => {
          calls += 1;
          if (calls === 1) {
            await route.fulfill(
              fulfillJson(503, {
                statusCode: 503,
                error: "Service Unavailable",
                message: UNAVAILABLE,
                path: "/",
                timestamp: new Date(0).toISOString(),
              }),
            );
            return;
          }
          await held;
          await route.continue();
        });
        return release;
      }

      test("opens the review without the error of the failed check", async ({
        page,
      }) => {
        await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
        const release = await failOnce(page, "**/keyword-fields/es-MX/preview");
        await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
        await typeInto(editor(page, "Spanish (Mexico)"), "temporizador");

        await save(page).click();
        await expect(page.getByText(UNAVAILABLE)).toBeVisible();
        await save(page).click();
        await expect(page.getByText(UNAVAILABLE)).toHaveCount(0);
        release();

        await expect(dialog(page)).toBeVisible();
        await expect(page.getByText(UNAVAILABLE)).toHaveCount(0);
      });

      test("clears the error of a failed save while it is tried again", async ({
        page,
      }) => {
        await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
        const release = await failOnce(page, "**/keyword-fields/es-MX");
        await openSpanishDialog(page, "temporizador");
        const confirm = dialog(page).getByRole("button", {
          name: "Save and track",
        });

        await confirm.click();
        await expect(dialog(page).getByText(UNAVAILABLE)).toBeVisible();
        await confirm.click();
        await expect(dialog(page).getByText(UNAVAILABLE)).toHaveCount(0);
        release();

        await expect(
          page.getByText("Saved the Spanish (Mexico) keyword field"),
        ).toBeVisible();
      });
    });

    test("writes nothing until the dialog is confirmed", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador");

      const spanishOf = async () =>
        (
          (await (
            await page.request.get(
              `${MOCK_API_URL}/apps/${LOCALES_APP}/localizations`,
            )
          ).json()) as AppLocalizationsResult
        ).localizations.find((item) => item.localization === "es-MX");

      expect(await spanishOf()).toMatchObject({ phrases: [] });
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await expect(dialog(page)).toHaveCount(0);
      expect(await spanishOf()).toMatchObject({ phrases: [] });
    });

    test("sends one save for a double click", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await openSpanishDialog(page, "temporizador");
      let puts = 0;
      page.on("request", (request) => {
        if (
          request.method() === "PUT" &&
          request.url().endsWith("/keyword-fields/es-MX")
        ) {
          puts += 1;
        }
      });

      await dialog(page)
        .getByRole("button", { name: "Save and track" })
        .dblclick();

      await expect(
        page.getByText("Saved the Spanish (Mexico) keyword field"),
      ).toBeVisible();
      expect(puts).toBe(1);
    });

    test("tracks a field only in the markets that were ticked", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, {
        markets: ["de", "at"],
        shipped: [{ localization: "de", origin: "manual" }],
      });
      await page.goto(`${LOCALES_METADATA}?fieldLocale=de`);
      await typeInto(editor(page, "German"), "gewohnheit");
      await save(page).click();

      await expect(
        dialog(page).getByRole("checkbox", { name: "Austria" }),
      ).toBeVisible();
      await expect(
        dialog(page).getByRole("checkbox", { name: "Germany" }),
      ).toBeVisible();
      await expect(
        dialog(page).getByRole("checkbox", { name: "United States" }),
      ).toHaveCount(0);
      await expect(
        dialog(page).getByText("Default", { exact: true }),
      ).toHaveCount(2);
      await dialog(page).getByRole("checkbox", { name: "Austria" }).click();
      const body = await putOf(page, "de", () =>
        dialog(page).getByRole("button", { name: "Save and track" }).click(),
      );

      expect(body).toMatchObject({ trackIn: ["de"] });
      await expect(page.getByText("1 phrase tracked in Germany")).toBeVisible();
    });

    for (const viewport of [
      { width: 1280, height: 560 },
      { width: 375, height: 480 },
    ]) {
      test(`keeps the save dialog inside a short viewport at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
        await page.setViewportSize(viewport);
        await openSpanishDialog(page, "temporizador, enfoque");

        const modal = dialog(page);
        await settleAnimations(modal);
        await expectFitsViewport(page, modal);
        await expect(
          modal.getByRole("button", { name: "Save and track" }),
        ).toBeInViewport();
      });
    }
  });

  test.describe("localizations your markets read that are not listed", () => {
    const US_READS = [
      "ar",
      "zh-Hans",
      "zh-Hant",
      "fr",
      "ko",
      "pt-BR",
      "ru",
      "es-MX",
      "vi",
    ] as const;

    const unlisted = (page: Page) =>
      page.getByRole("region", { name: SECTION }).getByRole("list", {
        name: "Localizations your markets read that are not listed",
      });

    test("lists the localization a market reads that the app does not ship, with an add button", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, { markets: ["de"] });
      await page.goto(LOCALES_METADATA);

      const german = unlisted(page)
        .getByRole("listitem")
        .filter({ hasText: /^German/ });
      await expect(german).toContainText("DE · Default");
      await expect(
        german.getByRole("button", { name: "Add German" }),
      ).toBeVisible();
      await expect(unlisted(page).getByRole("listitem").first()).toContainText(
        "German",
      );
    });

    test("adds an unlisted localization and opens its keyword field", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, { markets: ["de"] });
      await page.goto(LOCALES_METADATA);

      await (
        await hydrated(
          unlisted(page).getByRole("button", { name: "Add German" }),
        )
      ).click();

      await expect(page.getByText("Added German")).toBeVisible();
      await expect(page).toHaveURL(/fieldLocale=de(&|$)/);
      await expect(localizationItem(page, "German").trigger).toBeVisible();
      await expect(editor(page, "German")).toBeVisible();
      await expect(
        unlisted(page).getByRole("button", { name: "Add German" }),
      ).toHaveCount(0);
    });

    test("shows nothing when every read localization is shipped", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, {
        shipped: US_READS.map((localization) => ({
          localization,
          origin: "manual" as const,
        })),
      });
      await page.goto(LOCALES_METADATA);

      await expect(
        page.getByRole("region", { name: SECTION }).getByRole("button", {
          name: "Add localization",
        }),
      ).toBeVisible();
      await expect(unlisted(page)).toHaveCount(0);
    });

    test("keeps the add available to keyboard users", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, { markets: ["de"] });
      await page.goto(LOCALES_METADATA);
      const add = unlisted(page).getByRole("button", { name: "Add German" });

      await (await hydrated(add)).focus();
      await expect(add).toBeFocused();
      await page.keyboard.press("Enter");

      await expect(page.getByText("Added German")).toBeVisible();
      await expect(page).toHaveURL(/fieldLocale=de(&|$)/);
    });
  });

  test.describe("adding and removing", () => {
    const dialog = (page: Page) => page.getByRole("dialog");

    const openAdd = async (page: Page) => {
      await (
        await hydrated(page.getByRole("button", { name: "Add localization" }))
      ).click();
      await expect(
        page.getByRole("dialog", { name: "Add a localization" }),
      ).toBeVisible();
    };

    const option = (page: Page, name: string) =>
      dialog(page).getByRole("option", {
        name: new RegExp(`^${name}( Read in .*)?$`),
      });

    test("offers the languages grouped by whether your markets read them", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, { markets: ["mx"] });
      await page.goto(LOCALES_METADATA);
      await openAdd(page);

      await expect(dialog(page)).toHaveAccessibleDescription(
        "Pick a language you ship in App Store Connect. Its keyword field is read in every storefront on its list.",
      );
      const read = dialog(page).getByRole("group", {
        name: "Read in your markets",
      });
      await expect(
        read.getByRole("option", { name: /^Spanish \(Mexico\)/ }),
      ).toContainText("Read in US, MX");
      await expect(
        read.getByRole("option", { name: /^English \(U\.K\.\)/ }),
      ).toContainText("Read in MX");
      await expect(read.getByRole("option", { name: /^Arabic/ })).toContainText(
        "Read in US",
      );
      await expect(
        dialog(page)
          .getByRole("group", { name: "Other languages" })
          .getByRole("option", { name: /^Japanese/ }),
      ).toBeVisible();
      await expect(option(page, "English \\(U\\.S\\.\\)")).toHaveCount(0);
    });

    test("searches by name and by tag", async ({ page }) => {
      await page.goto(LOCALES_METADATA);
      await openAdd(page);
      const search = dialog(page).getByPlaceholder("Search languages");

      await search.fill("mex");
      await expect(dialog(page).getByRole("option")).toHaveText([
        /^Spanish \(Mexico\)/,
      ]);
      await search.fill("pt-BR");
      await expect(dialog(page).getByRole("option")).toHaveText([
        /^Portuguese \(Brazil\)/,
      ]);
      await search.fill("zzz");
      await expect(dialog(page).getByText("No language found.")).toBeVisible();
    });

    test("adds the picked language, opens its item and says so", async ({
      page,
    }) => {
      await seedLocalizations(page.request, LOCALES_APP, { markets: ["mx"] });
      await page.goto(LOCALES_METADATA);
      await openAdd(page);

      const post = page.waitForRequest(
        (request) =>
          request.method() === "POST" &&
          request.url().endsWith(`/apps/${LOCALES_APP}/localizations`),
      );
      await option(page, "French").click();

      expect((await post).postDataJSON()).toEqual({ localization: "fr" });
      await expect(dialog(page)).toHaveCount(0);
      await expect(page).toHaveURL(/fieldLocale=fr/);
      await expect(localizationItem(page, "French").trigger).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      await expect(editor(page, "French")).toHaveValue("");
      await expect(page.getByText("Added French")).toBeVisible();
      const row = page
        .getByRole("table", {
          name: "Which of your markets read each localization",
        })
        .getByRole("row")
        .filter({ has: page.getByRole("rowheader", { name: /^French/ }) });
      await expect(row.getByRole("cell").first()).toContainText("Also");
    });

    test("shows the refusal inside the dialog when the language was added meanwhile", async ({
      page,
    }) => {
      await page.goto(LOCALES_METADATA);
      await openAdd(page);
      await page.request.post(
        `${MOCK_API_URL}/apps/${LOCALES_APP}/localizations`,
        { data: { localization: "fr" } },
      );

      await option(page, "French").click();

      await expect(dialog(page)).toBeVisible();
      await expect(
        dialog(page).getByText(
          "French is already one of this app's localizations",
        ),
      ).toBeVisible();
    });

    test("hides Remove for the home localization", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await page.goto(`${LOCALES_METADATA}?fieldLocale=en-US`);
      await expect(editor(page, "English (U.S.)")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Remove localization" }),
      ).toHaveCount(0);

      await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
      await expect(
        localizationItem(page, "Spanish (Mexico)").panel.getByRole("button", {
          name: "Remove localization",
        }),
      ).toBeVisible();
    });

    test("removes a localization after asking", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, {
        ...MX_SEED,
        fields: { "es-MX": ["a", "b"] },
        tracked: { us: ["a", "b"], mx: ["a", "b"] },
      });
      await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
      const remove = page.getByRole("button", { name: "Remove localization" });

      await remove.click();
      const confirm = page.getByRole("alertdialog", {
        name: "Remove Spanish (Mexico)?",
      });
      await expect(confirm).toHaveAccessibleDescription(
        "Its keyword field is deleted. Its phrases stop being tracked as keyword field phrases in United States and Mexico; phrases you track for another reason stay.",
      );
      await confirm.getByRole("button", { name: "Cancel" }).click();
      await expect(
        localizationItem(page, "Spanish (Mexico)").trigger,
      ).toBeVisible();

      let deletes = 0;
      page.on("request", (request) => {
        if (request.method() === "DELETE") deletes += 1;
      });
      await remove.click();
      await confirm
        .getByRole("button", { name: "Remove", exact: true })
        .click();

      await expect(page.getByText("Removed Spanish (Mexico)")).toBeVisible();
      await expect(
        localizationItem(page, "Spanish (Mexico)").trigger,
      ).toHaveCount(0);
      await expect(page).not.toHaveURL(/fieldLocale/);
      expect(deletes).toBe(1);
      const listed = (await (
        await page.request.get(
          `${MOCK_API_URL}/apps/${LOCALES_APP}/localizations`,
        )
      ).json()) as AppLocalizationsResult;
      expect(
        listed.localizations.map((item) => item.localization),
      ).not.toContain("es-MX");
    });

    test("sends one delete for a double click", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);
      let deletes = 0;
      page.on("request", (request) => {
        if (request.method() === "DELETE") deletes += 1;
      });

      await page.getByRole("button", { name: "Remove localization" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Remove", exact: true })
        .dblclick();

      await expect(page.getByText("Removed Spanish (Mexico)")).toBeVisible();
      expect(deletes).toBe(1);
    });

    test("cannot be closed while the removal runs", async ({ page }) => {
      await seedLocalizations(page.request, LOCALES_APP, MX_SEED);
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/localizations/es-MX", async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${LOCALES_METADATA}?fieldLocale=es-MX`);

      await (
        await hydrated(
          page.getByRole("button", { name: "Remove localization" }),
        )
      ).click();
      const confirm = page.getByRole("alertdialog", {
        name: "Remove Spanish (Mexico)?",
      });
      await confirm
        .getByRole("button", { name: "Remove", exact: true })
        .click();
      const cancel = confirm.getByRole("button", { name: "Cancel" });
      await expect(cancel).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(confirm).toHaveAttribute("data-state", "open");
      await expect(cancel).toBeDisabled();

      release();
      await expect(confirm).toHaveCount(0);
      await expect(page.getByText("Removed Spanish (Mexico)")).toBeVisible();
    });

    for (const viewport of [
      { width: 1280, height: 560 },
      { width: 375, height: 480 },
    ]) {
      test(`keeps the add dialog inside a short viewport at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto(LOCALES_METADATA);
        await openAdd(page);

        const modal = dialog(page);
        await settleAnimations(modal);
        await expectFitsViewport(page, modal);
        await expect(
          modal.getByPlaceholder("Search languages"),
        ).toBeInViewport();
        const last = modal.getByRole("option").last();
        await last.scrollIntoViewIfNeeded();
        await expectContains(modal, last);
      });
    }
  });

  test.describe("find localizations", () => {
    test.beforeEach(async ({ page }) => {
      await page.request.post(
        `${MOCK_API_URL}/__reset/localization-detection/${LOCALES_APP}`,
      );
      await seedLocalizations(page.request, LOCALES_APP);
    });

    const find = (page: Page) =>
      page
        .getByRole("region", { name: SECTION })
        .getByRole("button", { name: "Find localizations" });

    test("finds localizations the store proves", async ({ page }) => {
      await page.goto(LOCALES_METADATA);

      await (await hydrated(find(page))).click();

      await expect(page.getByText("Queued · localizations")).toBeVisible();
      await expect(
        page.getByText(
          "Checking 2 languages in the App Store. Detected ones appear here.",
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /French.*Detected/ }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Portuguese \(Brazil\).*Detected/ }),
      ).toBeVisible();
    });

    test("lists the detected localizations in the matrix with a Detected badge", async ({
      page,
    }) => {
      await page.goto(LOCALES_METADATA);

      await (await hydrated(find(page))).click();

      const matrix = page.getByRole("table", {
        name: "Which of your markets read each localization",
      });
      for (const name of ["French", "Portuguese \\(Brazil\\)"]) {
        const row = matrix.getByRole("row").filter({
          has: page.getByRole("rowheader", { name: new RegExp(name) }),
        });
        await expect(row).toContainText("Detected");
        await expect(row.getByRole("cell")).toContainText(["Also"]);
      }
    });

    test("says so when every language is already listed or was checked today", async ({
      page,
    }) => {
      await page.goto(LOCALES_METADATA);
      await (await hydrated(find(page))).click();
      await expect(page.getByText("Queued · localizations")).toBeVisible();
      await page.reload();

      await (await hydrated(find(page))).click();

      await expect(
        page.getByText(
          "Every language your markets read is already listed or was checked today.",
        ),
      ).toBeVisible();
      await expect(page.getByText("Queued · localizations")).toHaveCount(0);
    });

    test("says there is nothing new when the app cannot be read again", async ({
      page,
    }) => {
      await page.goto(LOCALES_METADATA);
      await (await hydrated(find(page))).click();
      await expect(page.getByText("Queued · localizations")).toBeVisible();
      await page.reload();
      await page.route(`**/api/backend/apps/${LOCALES_APP}`, (route) =>
        route.fulfill({ status: 500, json: {} }),
      );

      await (await hydrated(find(page))).click();

      await expect(
        page.getByText("There is nothing new to check right now."),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByText("Could not look for localizations"),
      ).toHaveCount(0);
    });

    test("says the store no longer lists the app when it is delisted", async ({
      page,
    }) => {
      await seedCookies(page.context(), { [DELISTED_COOKIE]: LOCALES_APP });
      await page.goto(LOCALES_METADATA);

      await (await hydrated(find(page))).click();

      await expect(
        page.getByText(
          "The App Store no longer lists this app, so there is nothing to check.",
        ),
      ).toBeVisible();
      await expect(page.getByText(/already listed or was checked/)).toHaveCount(
        0,
      );
    });

    test("says the app is delisted when that happened after the page loaded", async ({
      page,
    }) => {
      await page.goto(LOCALES_METADATA);
      const button = await hydrated(find(page));
      await seedCookies(page.context(), { [DELISTED_COOKIE]: LOCALES_APP });

      await button.click();

      await expect(
        page.getByText(
          "The App Store no longer lists this app, so there is nothing to check.",
        ),
      ).toBeVisible();
    });

    test("shows the allowance message when detection is refused", async ({
      page,
    }) => {
      await seedCookies(page.context(), { detect_refused: "1" });
      await page.goto(LOCALES_METADATA);

      await (await hydrated(find(page))).click();

      await expect(page.getByText(/Refresh limit reached/)).toBeVisible();
    });

    test("disables the button while the request runs", async ({ page }) => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        `**/api/backend/apps/${LOCALES_APP}/localizations/detect`,
        async (route) => {
          await held;
          await route.continue();
        },
      );
      await page.goto(LOCALES_METADATA);

      await (await hydrated(find(page))).click();

      await expect(find(page)).toBeDisabled();
      release();
      await expect(page.getByText("Queued · localizations")).toBeVisible();
      await expect(find(page)).toBeEnabled();
    });
  });
});

test("shows the polish home localization of a native only app", async ({
  page,
}) => {
  await page.goto(`/apps/${APP_PL_NATIVE_ID}/metadata?fieldLocale=pl`);

  const polish = localizationItem(page, "Polish");
  await expect(polish.trigger).toHaveAttribute("aria-expanded", "true");
  await expect(
    polish.panel.getByRole("button", { name: "Remove localization" }),
  ).toHaveCount(0);
  await expect(localizationItem(page, "English (U.K.)").trigger).toHaveCount(0);
});

test("shows the english home localization of an english app from germany", async ({
  page,
}) => {
  await page.goto(`/apps/${APP_DE_ENGLISH_ID}/metadata?fieldLocale=en-GB`);

  const english = localizationItem(page, "English (U.K.)");
  await expect(english.trigger).toHaveAttribute("aria-expanded", "true");
  await expect(
    english.panel.getByRole("button", { name: "Remove localization" }),
  ).toHaveCount(0);
  await expect(localizationItem(page, "German").trigger).toHaveCount(0);
});

const UNLISTED_HOME =
  /The DE storefront does not list English \(U\.S\.\)\. It shows this listing by default/;

test("explains a home localization the home storefront does not list", async ({
  page,
}) => {
  await page.goto(`/apps/${APP_DE_US_ENGLISH_ID}/metadata?fieldLocale=en-US`);

  const english = localizationItem(page, "English (U.S.)");
  await expect(english.trigger).toHaveAttribute("aria-expanded", "true");
  await expect(english.trigger).toContainText("DE · Default");
  await expect(
    english.panel.getByRole("button", { name: "Remove localization" }),
  ).toHaveCount(0);
  await expect(english.panel.getByText(UNLISTED_HOME)).toBeVisible();
  await expect(localizationItem(page, "German").trigger).toHaveCount(0);

  const british = localizationItem(page, "English (U.K.)");
  await expect(british.trigger).toContainText("Detected");
  await british.trigger.click();
  await expect(british.panel.getByText(UNLISTED_HOME)).toHaveCount(0);
});

test("says nothing more for a home localization its storefront lists", async ({
  page,
}) => {
  await page.goto(`/apps/${APP_DE_ENGLISH_ID}/metadata?fieldLocale=en-GB`);
  await expect(
    localizationItem(page, "English (U.K.)").trigger,
  ).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/storefront does not list/)).toHaveCount(0);

  await page.goto(`/apps/${APP_PL_NATIVE_ID}/metadata?fieldLocale=pl`);
  await expect(localizationItem(page, "Polish").trigger).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.getByText(/storefront does not list/)).toHaveCount(0);
});

test("loads the keywords page of an app whose home its storefront does not list", async ({
  page,
}) => {
  await page.goto(`/apps/${APP_DE_US_ENGLISH_ID}/keywords`);

  await expect(
    page.getByRole("heading", { level: 1, name: "Family Lab" }),
  ).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Try again");
});
