import type { APIRequestContext, Page } from "@playwright/test";
import type { KeywordDiscoveryList } from "@asobeast/shared";
import {
  DISCOVERY_NONE_COOKIE,
  DISCOVERY_PENDING_COOKIE,
} from "./keyword-discoveries.mts";
import { BUSY_SENTENCE, answerBusy, countPosts } from "./busy-answer.mts";
import { expect, test } from "./session.mts";
import { seedSetup, storedSetup } from "./setup-session.mts";

test.describe.configure({ mode: "serial" });

const storedStatus = async (page: Page, appId = "app-1"): Promise<string> =>
  (await storedSetup(page.context(), appId)).status;

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;

const resetSeed = (request: APIRequestContext, country: string) =>
  request.post(`${MOCK_API_URL}/__reset/market-seed/app-1/${country}`);

const resetCompetitors = (request: APIRequestContext, appId: string) =>
  request.post(`${MOCK_API_URL}/__reset/competitors/${appId}`);

const resetKeywords = (request: APIRequestContext, appId: string) =>
  request.post(`${MOCK_API_URL}/__reset/keywords/${appId}`);

const suggestionRow = (page: Page, text: string) =>
  stepCard(page, "Track keywords")
    .getByRole("listitem")
    .filter({ has: page.getByText(text, { exact: true }) });

const storedMarkets = async (page: Page, appId = "app-1"): Promise<string[]> =>
  (await storedSetup(page.context(), appId)).selectedMarkets;

const selectedMarkets = (page: Page) =>
  page.getByRole("list", { name: "Selected countries" });

const stepCard = (page: Page, title: string) =>
  page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

const storedSkipped = async (page: Page, appId = "app-1"): Promise<string[]> =>
  (await storedSetup(page.context(), appId)).skipped;

const startSetup = async (page: Page, id: string): Promise<void> => {
  await page.goto(`/apps/${id}/setup`);
  await page.getByRole("button", { name: "Start this setup" }).click();
};

test("unknown and unavailable apps render route boundaries", async ({
  page,
}) => {
  await page.goto("/apps/deleted-app/setup");
  await expect(
    page.getByRole("main").getByText("Page not found"),
  ).toBeVisible();

  await page.goto("/apps/err-app/setup");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
});

test("a competitor has no setup and renders the not found page", async ({
  page,
}) => {
  await page.goto("/apps/app-rival/setup");

  await expect(page.getByRole("main").getByText("App not found")).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Start this setup" }),
  ).toHaveCount(0);
});

test("a not started app offers to start and never enrols on a visit", async ({
  page,
}) => {
  await page.goto("/apps/app-2/setup");

  await expect(
    page.getByText("Start setup for this app", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveText([
    "Pick competitors",
    "Track keywords",
    "Add countries",
  ]);
  expect(await storedStatus(page, "app-2")).toBe("not_started");

  await page.goto("/");
  await expect(page.getByRole("link", { name: "Resume setup" })).toBeHidden();

  await startSetup(page, "app-2");
  await expect(
    page.getByRole("heading", { name: /^Set up Habit Tracker/ }),
  ).toBeVisible();
  await expect.poll(() => storedStatus(page, "app-2")).toBe("in_progress");
});

test("progress written in one tab is read in another", async ({ page }) => {
  await startSetup(page, "app-1");
  await page.getByRole("button", { name: "Countries reviewed" }).click();
  await expect(
    stepCard(page, "Add countries").getByText("Done", { exact: true }),
  ).toBeVisible();
  await expect.poll(() => storedStatus(page)).toBe("in_progress");

  const other = await page.context().newPage();
  await other.goto("/apps/app-1/setup");

  await expect(
    stepCard(other, "Add countries").getByText("Done", { exact: true }),
  ).toBeVisible();
  await expect(
    other.getByRole("button", { name: "Start this setup" }),
  ).toHaveCount(0);
});

test("a failed save rolls the step back", async ({ page }) => {
  await startSetup(page, "app-1");
  const keywords = stepCard(page, "Track keywords");
  await expect(
    keywords.getByRole("button", { name: "Skip this step" }),
  ).toBeVisible();
  await page
    .context()
    .addCookies([
      { name: "e2e_setup_fail", value: "1", domain: "localhost", path: "/" },
    ]);

  await keywords.getByRole("button", { name: "Skip this step" }).click();

  await expect(
    page.getByText("The server encountered an unexpected error."),
  ).toBeVisible();
  await expect(
    keywords.getByRole("button", { name: "Skip this step" }),
  ).toBeVisible();
  await expect(keywords.getByText("Skipped", { exact: true })).toHaveCount(0);
  await page.context().clearCookies({ name: "e2e_setup_fail" });
  expect(await storedSkipped(page)).toEqual([]);
});

test("direct setup is resumable and completes after live checks", async ({
  page,
}) => {
  await startSetup(page, "app-1");

  await expect(
    page.getByRole("heading", {
      name: "Set up Focus Timer · 1 of 3 · next: track keywords",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Setup progress" }),
  ).toHaveAttribute("aria-valuetext", "1 of 3 steps");
  await expect(
    page.getByRole("navigation", { name: "Setup steps" }).getByRole("link"),
  ).toHaveText(["Pick competitors", "Track keywords", "Add countries"]);
  await expect(page.getByRole("heading", { level: 3 })).toHaveText([
    "Pick competitors",
    "Track keywords",
    "Add countries",
  ]);
  await expect(page.getByText("United States (US)")).toBeVisible();
  await expect(page.getByText("1 tracked: Rival Focus")).toBeVisible();
  await expect(
    stepCard(page, "Pick competitors").getByText("Done", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("4 of 10 tracked in United States"),
  ).toBeVisible();
  const complete = page.getByRole("button", { name: "Complete setup" });
  await expect(complete).toBeDisabled();
  const hint = page.getByText(/^Finish or skip .+ first\.$/);
  await expect(hint).toHaveText(
    "Finish or skip track keywords and add countries first.",
  );

  const keywords = stepCard(page, "Track keywords");
  await keywords.getByRole("button", { name: "Skip this step" }).click();
  await expect(
    keywords.getByText("Only the phrases from your listing are tracked."),
  ).toBeVisible();
  await expect(keywords.getByText("Skipped", { exact: true })).toBeVisible();
  await expect(complete).toBeDisabled();
  await page.getByRole("button", { name: "Countries reviewed" }).click();
  await expect(
    stepCard(page, "Add countries").getByText("Done", { exact: true }),
  ).toBeVisible();
  await expect(complete).toBeEnabled();
  await expect(
    page.getByRole("heading", {
      name: "Set up Focus Timer · 3 of 3 · ready to complete",
    }),
  ).toBeVisible();
  await expect(hint).toHaveCount(0);

  await expect(
    page.getByText(
      "Your listing ships English, German, French, Japanese, and Polish.",
    ),
  ).toBeVisible();
  const german = page.getByRole("group", { name: "German" });
  for (const market of ["Germany (DE)", "Austria (AT)", "Switzerland (CH)"]) {
    await expect(german.getByText(market, { exact: true })).toBeVisible();
  }
  await expect(
    page.getByRole("group", { name: "Polish" }).getByText("Tracked"),
  ).toBeVisible();
  await expect(
    german
      .locator("div")
      .filter({ hasText: "Germany (DE)" })
      .getByText("2 listing reads a day, 1 per keyword"),
  ).toBeVisible();
  await page.getByLabel("Germany (DE)").check();
  await page.getByLabel("Seed with its listing for Germany").uncheck();
  await page
    .getByRole("button", { name: "Add 1 country", exact: true })
    .click();
  await expect(selectedMarkets(page).getByText("Germany (DE)")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Review DE keywords" }),
  ).toHaveAttribute("href", "/apps/app-1/keywords?country=de");
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: "Germany" })
      .filter({ hasText: "active" }),
  ).toBeVisible();
  await page.getByLabel("Germany (DE)").click();
  await expect(page.getByLabel("Germany (DE)")).not.toBeChecked();
  await expect(selectedMarkets(page).getByText("Germany (DE)")).toHaveCount(0);

  const add = page.getByRole("button", { name: "Add", exact: true });
  await expect(page.getByText("Add another country")).toBeVisible();
  await page.getByRole("combobox", { name: "Country to add" }).click();
  await page.getByRole("option", { name: "Other…" }).click();
  await page.getByLabel("Storefront country code").fill("xx");
  await expect(
    page.getByText("xx is not an App Store storefront"),
  ).toBeVisible();
  await expect(add).toBeDisabled();
  await page.getByLabel("Storefront country code").fill("se");
  await expect(add).toBeEnabled();
  await page.getByRole("combobox", { name: "Country to add" }).click();
  await page.getByRole("option", { name: "PL · Poland" }).click();
  await add.click();
  await expect(selectedMarkets(page).getByText("Poland (PL)")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Review PL keywords" }),
  ).toHaveAttribute("href", "/apps/app-1/keywords?country=pl");
  await expect(page.getByText("0 active")).toBeVisible();
  await expect(page.getByText("4 active")).toBeVisible();

  await expect(complete).toBeEnabled();
  await complete.click();
  await expect(page).toHaveURL("/apps/app-1");
  await expect.poll(() => storedStatus(page)).toBe("completed");

  await page.goto("/apps/app-1/setup");
  await expect(page.getByText("Setup complete", { exact: true })).toBeVisible();
  for (const fact of [
    "1 competitor",
    "4 keywords in United States",
    "2 countries",
  ]) {
    await expect(page.getByText(fact, { exact: true })).toBeVisible();
  }
  await expect(
    page.getByRole("link", { name: "Open the overview" }),
  ).toHaveAttribute("href", "/apps/app-1");
  expect(await storedSkipped(page)).toEqual(["keywords"]);
});

test("a completion that cannot be saved keeps the checklist open", async ({
  page,
}) => {
  await startSetup(page, "app-1");
  await stepCard(page, "Track keywords")
    .getByRole("button", { name: "Skip this step" })
    .click();
  await page.getByRole("button", { name: "Countries reviewed" }).click();
  const complete = page.getByRole("button", { name: "Complete setup" });
  await expect(complete).toBeEnabled();
  await expect.poll(() => storedSkipped(page)).toEqual(["keywords"]);
  await page
    .context()
    .addCookies([
      { name: "e2e_setup_fail", value: "1", domain: "localhost", path: "/" },
    ]);

  await complete.click();

  await expect(
    page.getByText("The server encountered an unexpected error."),
  ).toBeVisible();
  await expect(complete).toBeVisible();
  await expect(page).toHaveURL("/apps/app-1/setup");
  await page.context().clearCookies({ name: "e2e_setup_fail" });
  expect(await storedStatus(page)).toBe("in_progress");
});

test("a country whose keyword count fails never blocks completion", async ({
  page,
}) => {
  await page.route(
    (url) =>
      url.pathname.endsWith("/apps/app-1/keywords") &&
      url.searchParams.get("country") === "de",
    (route) => route.fulfill({ status: 500, json: { statusCode: 500 } }),
  );
  await startSetup(page, "app-1");

  await stepCard(page, "Track keywords")
    .getByRole("button", { name: "Skip this step" })
    .click();
  await page.getByRole("combobox", { name: "Country to add" }).click();
  await page.getByRole("option", { name: "DE · Germany" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await expect(selectedMarkets(page).getByText("Germany (DE)")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Complete setup" }),
  ).toBeEnabled();
});

test("a skipped step turns done once its target is reached", async ({
  page,
  request,
}) => {
  await resetCompetitors(request, "app-new");
  await startSetup(page, "app-new");

  const competitors = stepCard(page, "Pick competitors");
  await competitors.getByRole("button", { name: "Skip this step" }).click();
  await expect(competitors.getByText("Skipped", { exact: true })).toBeVisible();
  await competitors
    .getByLabel("Competitor name or App Store URL")
    .fill("https://apps.apple.com/us/app/rival/id555000998");
  await competitors.getByRole("button", { name: "Add competitor" }).click();

  await expect(competitors.getByText("Done", { exact: true })).toBeVisible();
  await expect(
    competitors.getByText(
      "Positions are compared against nobody until a competitor is added.",
    ),
  ).toHaveCount(0);
  await resetCompetitors(request, "app-new");
});

test("a skipped step names its reason and can be undone", async ({ page }) => {
  await startSetup(page, "app-2");

  const competitors = stepCard(page, "Pick competitors");
  await competitors.getByRole("button", { name: "Skip this step" }).click();
  await expect(
    competitors.getByText(
      "Positions are compared against nobody until a competitor is added.",
    ),
  ).toBeVisible();
  await competitors.getByRole("button", { name: "Undo skip" }).click();

  await expect(
    competitors.getByRole("button", { name: "Skip this step" }),
  ).toBeVisible();
  await expect.poll(() => storedSkipped(page, "app-2")).toEqual([]);
});

test("a failed live count blocks completion until a retry succeeds", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      name: "e2e-fail-competitors",
      value: "1",
      domain: "localhost",
      path: "/",
    },
  ]);
  await startSetup(page, "app-1");

  await expect(
    page.getByText("Competitor count is temporarily unavailable."),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByText("Some live counts could not be loaded."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Complete setup" }),
  ).toBeDisabled();

  await page.context().clearCookies({ name: "e2e-fail-competitors" });
  await page.getByRole("button", { name: "Retry" }).click();

  await expect(page.getByText("1 tracked: Rival Focus")).toBeVisible();
  await expect(
    page.getByText("Some live counts could not be loaded."),
  ).toBeHidden();
});

test.describe("picking competitors inside the step", () => {
  test.afterEach(async ({ request }) => {
    await resetCompetitors(request, "app-1");
    await resetCompetitors(request, "app-2");
  });

  test("a competitor added by url inside the step raises the count", async ({
    page,
    request,
  }) => {
    await resetCompetitors(request, "app-2");
    await startSetup(page, "app-2");

    const competitors = stepCard(page, "Pick competitors");
    await expect(competitors.getByText("No competitor yet")).toBeVisible();
    await competitors
      .getByLabel("Competitor name or App Store URL")
      .fill("https://apps.apple.com/us/app/rival/id555000999");
    await competitors.getByRole("button", { name: "Add competitor" }).click();

    await expect(page.getByText("Added 555000999")).toBeVisible();
    await expect(competitors.getByText("1 tracked: 555000999")).toBeVisible();
    await expect(competitors.getByText("Done", { exact: true })).toBeVisible();
    await expect(page).toHaveURL("/apps/app-2/setup");
  });

  test("suggested competitors are added together", async ({
    page,
    request,
  }) => {
    await resetCompetitors(request, "app-1");
    await startSetup(page, "app-1");

    const competitors = stepCard(page, "Pick competitors");
    const suggested = competitors.getByRole("list", {
      name: "Suggested competitors",
    });
    const deepWork = suggested
      .getByRole("listitem")
      .filter({ hasText: "Deep Work Sessions" });
    const deepFocus = suggested
      .getByRole("listitem")
      .filter({ hasText: "Deep Focus Pro" });
    await expect(deepWork).toContainText("14 appearances · best #2");
    await expect(deepFocus).toContainText("Similar on the App Store");
    await expect(deepFocus.locator("img")).toHaveCount(1);

    await deepWork.getByRole("checkbox").check();
    await deepFocus.getByRole("checkbox").check();
    await competitors.getByRole("button", { name: "Add 2 selected" }).click();

    await expect(
      competitors.getByText(
        "3 tracked: Rival Focus, Deep Work Sessions, and Deep Focus Pro",
      ),
    ).toBeVisible();
    await expect(competitors.getByText("Done", { exact: true })).toBeVisible();
    await expect(deepWork.getByRole("status")).toHaveText("Added");
    await expect(deepFocus.getByRole("status")).toHaveText("Added");
    await expect(deepWork.getByRole("checkbox")).toBeDisabled();
    await expect(
      competitors.getByRole("button", { name: "Add selected" }),
    ).toBeDisabled();
  });

  test("a suggested competitor a busy server refused is added on the second try", async ({
    page,
    request,
  }) => {
    await resetCompetitors(request, "app-1");
    await answerBusy(
      page,
      "**/api/backend/apps/app-1/competitors",
      "/apps/app-1/competitors",
      1,
    );
    const adds = countPosts(page, /\/api\/backend\/apps\/app-1\/competitors$/);
    await startSetup(page, "app-1");

    const competitors = stepCard(page, "Pick competitors");
    const deepWork = competitors
      .getByRole("list", { name: "Suggested competitors" })
      .getByRole("listitem")
      .filter({ hasText: "Deep Work Sessions" });
    await deepWork.getByRole("checkbox").check();
    await competitors.getByRole("button", { name: "Add 1 selected" }).click();

    await expect(deepWork.getByRole("status")).toHaveText("Added");
    await expect(competitors.getByText(BUSY_SENTENCE)).toHaveCount(0);
    expect(adds).toHaveLength(2);
  });

  test("a failed suggestion load offers a retry", async ({ page, request }) => {
    await resetCompetitors(request, "app-1");
    await page.context().addCookies([
      {
        name: "e2e_suggestions_fail",
        value: "1",
        url: "http://localhost:3000",
      },
    ]);
    await startSetup(page, "app-1");

    const competitors = stepCard(page, "Pick competitors");
    await expect(competitors.getByRole("alert")).toBeVisible();

    await page.context().clearCookies({ name: "e2e_suggestions_fail" });
    await competitors.getByRole("button", { name: "Retry" }).click();

    await expect(
      competitors.getByRole("list", { name: "Suggested competitors" }),
    ).toContainText("Deep Work Sessions");
  });

  test("an unavailable similar lookup still shows the keyword result apps", async ({
    page,
    request,
  }) => {
    await resetCompetitors(request, "app-1");
    await page.context().addCookies([
      {
        name: "e2e_similar_unavailable",
        value: "1",
        url: "http://localhost:3000",
      },
    ]);
    await startSetup(page, "app-1");

    const suggested = stepCard(page, "Pick competitors").getByRole("list", {
      name: "Suggested competitors",
    });
    await expect(suggested).toContainText("Deep Work Sessions");
    await expect(suggested.getByText(/^Similar on/)).toHaveCount(0);
  });

  test("an app with nothing to suggest says why", async ({ page }) => {
    await page.context().addCookies([
      {
        name: "e2e_similar_unavailable",
        value: "1",
        url: "http://localhost:3000",
      },
    ]);
    await startSetup(page, "app-long");

    await expect(
      stepCard(page, "Pick competitors").getByText(
        "The store did not list similar apps right now.",
      ),
    ).toBeVisible();
  });
});

test.describe("picking keywords inside the step", () => {
  test.afterEach(async ({ request }) => {
    await resetKeywords(request, "app-1");
    await resetKeywords(request, "app-new");
  });

  test("keywords are tracked from the listing suggestions inside the step", async ({
    page,
    request,
  }) => {
    await resetKeywords(request, "app-1");
    await startSetup(page, "app-1");

    const keywords = stepCard(page, "Track keywords");
    await expect(
      keywords.getByText("4 of 10 tracked in United States"),
    ).toBeVisible();
    await expect(
      keywords.getByRole("tab", { name: "From your listing" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      suggestionRow(page, "focus timer").getByText("Tracked"),
    ).toBeVisible();
    await expect(
      suggestionRow(page, "focus timer").getByRole("checkbox"),
    ).toBeDisabled();

    await keywords.getByLabel("deep focus").check();
    await keywords.getByLabel("pomodoro timer").check();
    await keywords.getByRole("button", { name: "Track 2 selected" }).click();

    await expect(
      page.getByText("Tracking 2 keywords. Positions arrive within minutes."),
    ).toBeVisible();
    await expect(
      keywords.getByText("6 of 10 tracked in United States"),
    ).toBeVisible();
    await expect(keywords.getByText("4 more to reach 10")).toBeVisible();
    for (const text of ["deep focus", "pomodoro timer"]) {
      await expect(
        suggestionRow(page, text).getByText("Tracked"),
      ).toBeVisible();
    }
    await expect(
      keywords.getByRole("button", { name: "Track selected" }),
    ).toBeDisabled();
  });

  test("the autocomplete tab loads only when opened", async ({ page }) => {
    const strategies: string[] = [];
    page.on("request", (sent) => {
      const url = new URL(sent.url());
      if (url.pathname.endsWith("/keywords/suggestions")) {
        strategies.push(url.searchParams.get("strategy") ?? "");
      }
    });
    await startSetup(page, "app-1");
    const keywords = stepCard(page, "Track keywords");
    await expect(keywords.getByLabel("deep focus")).toBeVisible();
    expect(strategies.filter((strategy) => strategy === "search")).toEqual([]);

    await keywords.getByRole("tab", { name: "Store autocomplete" }).click();
    await expect(keywords.getByLabel("focus timer app")).toBeVisible();
    await keywords.getByRole("tab", { name: "From your listing" }).click();
    await keywords.getByRole("tab", { name: "Store autocomplete" }).click();
    await expect(keywords.getByLabel("focus music")).toBeVisible();

    expect(strategies.filter((strategy) => strategy === "search")).toEqual([
      "search",
    ]);
  });

  test("a failed suggestion load offers a retry", async ({ page }) => {
    await page.context().addCookies([
      {
        name: "e2e_suggestions_fail",
        value: "1",
        domain: "localhost",
        path: "/",
      },
    ]);
    await startSetup(page, "app-1");

    const keywords = stepCard(page, "Track keywords");
    await expect(keywords.getByRole("button", { name: "Retry" })).toBeVisible({
      timeout: 20_000,
    });

    await page.context().clearCookies({ name: "e2e_suggestions_fail" });
    await keywords.getByRole("button", { name: "Retry" }).click();

    await expect(keywords.getByLabel("deep focus")).toBeVisible();
  });

  test("reaching ten keywords marks the step done", async ({
    page,
    request,
  }) => {
    await resetKeywords(request, "app-new");
    await startSetup(page, "app-new");

    const keywords = stepCard(page, "Track keywords");
    await expect(
      keywords.getByText("8 of 10 tracked in United States"),
    ).toBeVisible();
    await expect(keywords.getByText("2 more to reach 10")).toBeVisible();
    await keywords.getByLabel("imported timer").check();
    await keywords.getByLabel("work sessions").check();
    await keywords.getByRole("button", { name: "Track 2 selected" }).click();

    await expect(
      keywords.getByText("10 of 10 tracked in United States"),
    ).toBeVisible();
    await expect(keywords.getByText("Done", { exact: true })).toBeVisible();
    await expect(keywords.getByText(/more to reach/)).toHaveCount(0);
  });
});

test("the discovered list says positions are still collected on a new app", async ({
  page,
}) => {
  await page.route("**/api/backend/apps/app-new/first-run", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.continue();
  });
  await startSetup(page, "app-new");

  await expect(
    page.getByText(
      "Positions are still being collected. Apps that rank for your keywords appear here within minutes.",
    ),
  ).toBeVisible({ timeout: 1_500 });
  await expect(page.getByText("No suggestions yet.")).toHaveCount(0);
});

test.describe("the first discoveries inside the keywords step", () => {
  const firstResults = (page: Page) =>
    stepCard(page, "Track keywords").getByRole("region", {
      name: "Your first results are ready",
    });

  test.beforeEach(({ request }) =>
    request.post(`${MOCK_API_URL}/__reset/keyword-discoveries/app-1`),
  );

  test("shows the five best discoveries with their rank", async ({ page }) => {
    await startSetup(page, "app-1");

    const results = firstResults(page);
    await expect(
      results.getByText(
        "Found 9 keywords near your listing. Your app already ranks for 3 of them.",
      ),
    ).toBeVisible();
    await expect(results.getByRole("listitem")).toHaveText([
      "“focus timer app” · #3",
      "“pomodoro clock” · #45",
      "“deep work” · #120",
      "“study planner” · >200",
      "“time blocker” · >200",
    ]);
    await expect(
      results.getByRole("link", { name: "See all discoveries" }),
    ).toHaveAttribute("href", "/apps/app-1/keywords?tab=discovered&country=us");
  });

  test("keeps a right to left discovery in place in its row", async ({
    page,
  }) => {
    await page.route(
      (url) => url.pathname === "/api/backend/apps/app-1/keyword-discoveries",
      async (route) => {
        const response = await route.fetch();
        const list = (await response.json()) as KeywordDiscoveryList;
        const hebrew = {
          ...list.items[0],
          keywordId: "kw-discovered-he",
          text: "בנק",
          position: 1,
        };
        await route.fulfill({
          response,
          json: { ...list, items: [hebrew, ...list.items] },
        });
      },
    );
    await startSetup(page, "app-1");

    const row = firstResults(page)
      .getByRole("listitem")
      .filter({ hasText: "בנק" });
    await expect(row).toHaveText("“בנק” · #1");
    const word = row.locator("bdi");
    await expect(word).toHaveText("בנק");
    const tail = row.locator("span").last();
    await expect(tail).toHaveText("” · #1");
    const wordBox = await word.boundingBox();
    const tailBox = await tail.boundingBox();
    expect(wordBox!.x + wordBox!.width).toBeLessThanOrEqual(tailBox!.x + 1);
  });

  test("says the first discoveries are being collected", async ({
    page,
    context,
  }) => {
    await context.addCookies(
      [DISCOVERY_NONE_COOKIE, DISCOVERY_PENDING_COOKIE].map((name) => ({
        name,
        value: "1",
        domain: "localhost",
        path: "/",
      })),
    );
    await startSetup(page, "app-1");

    const keywords = stepCard(page, "Track keywords");
    await expect(
      keywords.getByRole("region", {
        name: "Looking for keywords near your listing",
      }),
    ).toBeVisible();
    await expect(
      keywords.getByRole("link", { name: "See all discoveries" }),
    ).toHaveCount(0);
  });

  test("promises no first discoveries when nothing is queued", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: DISCOVERY_NONE_COOKIE,
        value: "1",
        domain: "localhost",
        path: "/",
      },
    ]);
    const read = page.waitForResponse((response) =>
      response.url().includes("/apps/app-1/keyword-discoveries"),
    );
    await startSetup(page, "app-1");
    await read;

    const keywords = stepCard(page, "Track keywords");
    await expect(
      keywords.getByRole("button", { name: "Skip this step" }),
    ).toBeVisible();
    await expect(
      keywords.getByRole("region", {
        name: "Looking for keywords near your listing",
      }),
    ).toHaveCount(0);
    await expect(keywords.getByText("within minutes")).toHaveCount(0);
  });

  test("a failed read offers a retry and keeps the step working", async ({
    page,
  }) => {
    let failing = true;
    await page.route(
      "**/api/backend/apps/app-1/keyword-discoveries*",
      (route) =>
        failing ? route.fulfill({ status: 500, body: "{}" }) : route.fallback(),
    );
    await startSetup(page, "app-1");

    const keywords = stepCard(page, "Track keywords");
    await expect(
      keywords.getByText("Could not load the first results."),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      keywords.getByText("4 of 10 tracked in United States"),
    ).toBeVisible();

    failing = false;
    await keywords.getByRole("button", { name: "Retry" }).click();

    await expect(firstResults(page)).toBeVisible();
  });

  test("fits a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await startSetup(page, "app-1");

    await expect(firstResults(page)).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
});

test("setup can be dismissed on a narrow dark layout", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.setViewportSize({ width: 390, height: 844 });
  await startSetup(page, "app-2");

  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByText("United States (US)")).toBeVisible();
  await page.getByRole("button", { name: "Dismiss setup" }).click();
  await expect(
    page.getByText("Setup dismissed", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Setup dismissed", { exact: true }),
  ).toBeVisible();
});

test("an app with no suggested markets keeps the country select", async ({
  page,
}) => {
  await startSetup(page, "app-2");

  await expect(page.getByText("Add a country", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Country to add" }),
  ).toBeVisible();
  await expect(page.getByLabel("Storefront country code")).toHaveCount(0);
  await expect(page.getByText("Your listing ships")).toHaveCount(0);
  await expect(page.locator("legend")).toHaveCount(0);
});

const marketCostTip = async (page: Page) => {
  await stepCard(page, "Add countries")
    .getByRole("button", { name: "About market costs" })
    .first()
    .click();
  return page.getByRole("dialog", { name: "What a market costs" });
};

test("words the keywords step and the cost tip for a google play app", async ({
  page,
}) => {
  await startSetup(page, "app-gp");

  const keywords = stepCard(page, "Track keywords");
  await expect(keywords).toContainText("title and short description");
  await expect(keywords).not.toContainText("subtitle");
  const tip = await marketCostTip(page);
  await expect(tip).toContainText("listing read a day");
  await expect(tip).not.toContainText("Seeding");
  await expect(tip).not.toContainText("subtitle");
});

test("keeps the app store wording of the keywords step and the cost tip", async ({
  page,
}) => {
  await startSetup(page, "app-1");

  await expect(stepCard(page, "Track keywords")).toContainText(
    "title and subtitle",
  );
  await expect(await marketCostTip(page)).toContainText(
    "Seeding tracks up to 15 keywords",
  );
});

test("suggested markets fit a narrow dark layout", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.setViewportSize({ width: 390, height: 844 });
  await startSetup(page, "app-1");

  await expect(page.getByRole("group", { name: "German" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test.describe("seeding suggested markets", () => {
  test("suggested markets are added and seeded from their listings", async ({
    page,
    request,
  }) => {
    await resetSeed(request, "at");
    await startSetup(page, "app-1");

    await page.getByLabel("Austria (AT)").check();
    await page.getByLabel("Japan (JP)").check();
    await expect(
      page.getByLabel("Seed with its listing for Austria"),
    ).toBeChecked();
    await expect(
      page.getByLabel("Seed with its listing for Japan"),
    ).toBeChecked();
    await page
      .getByRole("button", { name: "Add 2 countries and seed 2", exact: true })
      .click();

    await expect(
      page.getByText("Seeded 2 keywords from its listing"),
    ).toBeVisible();
    await expect(
      page.getByText("Not published on this storefront, so it was not added"),
    ).toBeVisible();
    await expect(selectedMarkets(page).getByText("Austria (AT)")).toBeVisible();
    await expect(selectedMarkets(page).getByText("Japan (JP)")).toHaveCount(0);
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: "Austria" })
        .filter({ hasText: "2 active" }),
    ).toBeVisible();
    expect(await storedStatus(page)).toBe("in_progress");
    await expect.poll(() => storedMarkets(page)).toEqual(["at", "us"]);
  });

  test("a market can be added without seeding", async ({ page }) => {
    const seeds: string[] = [];
    page.on("request", (sent) => {
      if (sent.url().includes("/market-seed")) seeds.push(sent.url());
    });
    await startSetup(page, "app-1");
    await expect(
      page.getByLabel("Seed with its listing for Canada"),
    ).toHaveCount(0);

    await page.getByLabel("Canada (CA)").check();
    await expect(
      page.getByLabel("Seed with its listing for Canada"),
    ).not.toBeChecked();
    await page
      .getByRole("button", { name: "Add 1 country", exact: true })
      .click();

    await expect(selectedMarkets(page).getByText("Canada (CA)")).toBeVisible();
    await expect(page.getByText(/^Seeded/)).toHaveCount(0);
    expect(seeds).toEqual([]);
  });

  test("a market added after an unavailable seed shows no stale outcome", async ({
    page,
  }) => {
    await startSetup(page, "app-1");

    await page.getByLabel("Japan (JP)").check();
    await page
      .getByRole("button", { name: "Add 1 country and seed 1", exact: true })
      .click();
    const unavailable = page.getByText(
      "Not published on this storefront, so it was not added",
    );
    await expect(unavailable).toBeVisible();

    await page.getByLabel("Japan (JP)").check();
    await page.getByLabel("Seed with its listing for Japan").uncheck();
    await page
      .getByRole("button", { name: "Add 1 country", exact: true })
      .click();

    await expect(selectedMarkets(page).getByText("Japan (JP)")).toBeVisible();
    await expect(unavailable).toHaveCount(0);
  });

  test("a refused seed still selects the market", async ({ page }) => {
    await page.context().addCookies([
      {
        name: "e2e_seed_refused",
        value: "1",
        domain: "localhost",
        path: "/",
      },
    ]);
    await startSetup(page, "app-1");

    await page.getByLabel("France (FR)").check();
    await page
      .getByRole("button", { name: "Add 1 country and seed 1", exact: true })
      .click();

    await expect(
      page.getByText(/^Refresh limit reached: the indie plan allows/),
    ).toBeVisible();
    await expect(selectedMarkets(page).getByText("France (FR)")).toBeVisible();
  });

  test("seeding respects the keyword room", async ({ page, request }) => {
    await resetSeed(request, "ch");
    await page
      .context()
      .addCookies([
        { name: "e2e_seed_room", value: "1", domain: "localhost", path: "/" },
      ]);
    await startSetup(page, "app-1");

    await page.getByLabel("Switzerland (CH)").check();
    await page
      .getByRole("button", { name: "Add 1 country and seed 1", exact: true })
      .click();

    await expect(
      page.getByText(
        "Seeded 1 keyword from its listing, 1 left out by the keyword limit",
      ),
    ).toBeVisible();
  });
});

test("the steps and the actions stay beside a wide page and stack on a narrow one", async ({
  page,
}) => {
  await startSetup(page, "app-1");
  const steps = page.getByRole("navigation", { name: "Setup steps" });
  const competitors = stepCard(page, "Pick competitors");
  const complete = page.getByRole("button", { name: "Complete setup" });
  const edges = async () => ({
    steps: await steps.boundingBox(),
    panel: await competitors.boundingBox(),
    complete: await complete.boundingBox(),
  });

  const wide = await edges();
  expect(wide.steps?.x).toBeGreaterThan(
    (wide.panel?.x ?? 0) + (wide.panel?.width ?? 0),
  );
  expect(wide.complete?.x).toBeGreaterThan(
    (wide.panel?.x ?? 0) + (wide.panel?.width ?? 0),
  );
  await expect(steps.getByText("Next", { exact: true })).toBeVisible();
  await page.mouse.wheel(0, 1200);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  await expect(complete).toBeInViewport();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const narrow = await edges();
  expect(narrow.steps?.y).toBeLessThan(narrow.panel?.y ?? 0);
  expect(narrow.complete?.y).toBeGreaterThan(
    (narrow.panel?.y ?? 0) + (narrow.panel?.height ?? 0),
  );
  await expect(steps).toHaveCount(1);
  await expect(complete).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("a step link moves keyboard focus to its panel", async ({ page }) => {
  await startSetup(page, "app-1");

  const link = page
    .getByRole("navigation", { name: "Setup steps" })
    .getByRole("link", { name: "Add countries" });
  await link.focus();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/#setup-countries$/);
  await expect(stepCard(page, "Add countries")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    stepCard(page, "Add countries").getByRole("button", {
      name: "Skip this step",
    }),
  ).toBeFocused();
});

test("the home country leads the selected countries", async ({ page }) => {
  await startSetup(page, "app-1");
  await page.getByRole("combobox", { name: "Country to add" }).click();
  await page.getByRole("option", { name: "DE · Germany" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await expect(selectedMarkets(page).getByRole("listitem")).toContainText([
    "United States (US)",
    "Germany (DE)",
  ]);
});

test("removing a selected country hands focus to a surviving row", async ({
  page,
}) => {
  await startSetup(page, "app-1");
  for (const option of ["DE · Germany", "PL · Poland"]) {
    await page.getByRole("combobox", { name: "Country to add" }).click();
    await page.getByRole("option", { name: option }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  const list = selectedMarkets(page);
  await expect(list.getByRole("listitem")).toHaveCount(3);

  await list.getByRole("button", { name: "Remove Germany" }).focus();
  await page.keyboard.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(
    list.getByRole("button", { name: "Remove Poland" }),
  ).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(
    list.getByRole("link", { name: "Review US keywords" }),
  ).toBeFocused();
});

test("starting, dismissing and restarting from the keyboard keeps focus on the page", async ({
  page,
}) => {
  await page.goto("/apps/app-1/setup");
  const heading = page.getByRole("heading", { name: /^Set up Focus Timer/ });

  await page.getByRole("button", { name: "Start this setup" }).focus();
  await page.keyboard.press("Enter");
  await expect(heading).toBeFocused();

  await page.getByRole("button", { name: "Dismiss setup" }).focus();
  await page.keyboard.press("Enter");
  const restart = page.getByRole("button", { name: "Restart setup" });
  await expect(restart).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(heading).toBeFocused();
});

test("a completed setup whose counts fail says so and retries", async ({
  page,
}) => {
  await seedSetup(page.context(), "app-1", {
    status: "completed",
    skipped: [],
    countriesReviewed: true,
    selectedMarkets: ["us"],
  });
  await page.context().addCookies([
    {
      name: "e2e-fail-competitors",
      value: "1",
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.goto("/apps/app-1/setup");

  await expect(page.getByText("Setup complete", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Some setup counts could not be loaded."),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("1 country", { exact: true })).toBeVisible();

  await page.context().clearCookies({ name: "e2e-fail-competitors" });
  await page.getByRole("button", { name: "Retry" }).click();

  await expect(page.getByText("1 competitor", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Some setup counts could not be loaded."),
  ).toBeHidden();
});
