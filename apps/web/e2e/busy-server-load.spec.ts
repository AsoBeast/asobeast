import { randomUUID } from "node:crypto";
import { answerBusy, busyEnvelope, countPosts } from "./busy-answer.mts";
import { BUSY_ONCE_COOKIE } from "./fixtures.mts";
import { chooseKeywordMarket } from "./keyword-controls.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const KEYWORD_PATH = /\/api\/backend\/apps\/app-1\/keywords\/[^/]+$/;

for (const { page: path, read, shows } of [
  { page: "/", read: "/portfolio", shows: "Dashboard" },
  {
    page: "/apps/app-1/rankings",
    read: "/apps/app-1/keywords",
    shows: "Keyword positions",
  },
  { page: "/apps/app-1/audit", read: "/apps/app-1/audit", shows: "Score" },
  {
    page: "/apps/app-1/metadata",
    read: "/apps/app-1/metadata/audit",
    shows: "Title",
  },
]) {
  test(`${path} loads although the server was busy at first`, async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [BUSY_ONCE_COOKIE]: `${randomUUID()}:${read}`,
    });

    await page.goto(path);

    await expect(
      page.getByRole("main").getByText(shows, { exact: false }).first(),
    ).toBeVisible();
    await expect(page.getByText("This could not be loaded")).toHaveCount(0);
    await expect(page.getByText("No metadata audit yet")).toHaveCount(0);
  });
}

test("an edited keyword is saved once the server is free again", async ({
  page,
}) => {
  const answers: number[] = [];
  await page.route(KEYWORD_PATH, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    if (answers.push(answers.length) > 1) return route.fallback();
    await route.fulfill({
      status: 503,
      json: busyEnvelope("/apps/app-1/keywords/kw-1"),
    });
  });
  await page.goto("/apps/app-1/keywords");
  await page
    .getByRole("button", { name: /^Keyword actions for / })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Edit tags and note" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Note").fill("Ask again");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(dialog).toBeHidden();
  expect(answers).toHaveLength(2);
  await expect(page.getByText(/^Could not update/)).toHaveCount(0);
});

test("added keywords are tracked once the server is free again", async ({
  page,
}) => {
  const adds = countPosts(page, /\/apps\/app-1\/keywords$/);
  await answerBusy(
    page,
    "**/api/backend/apps/app-1/keywords",
    "/apps/app-1/keywords",
    1,
  );
  await page.goto("/apps/app-1/keywords");
  await page.getByRole("button", { name: "Add keywords" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").first().fill("busy hours");
  await dialog.getByRole("button", { name: /^Add/ }).click();

  await expect(dialog).toBeHidden();
  expect(adds).toHaveLength(2);
});

for (const { market, open } of [
  { market: "another market", open: undefined },
  { market: "the market on screen", open: /^Poland/ },
]) {
  test(`keywords added to ${market} never wait long for its refused list`, async ({
    page,
  }) => {
    await page.route("**/api/backend/apps/app-1/keywords?*", async (route) => {
      const { searchParams } = new URL(route.request().url());
      if (searchParams.get("country") !== "pl") return route.fallback();
      await route.fulfill({
        status: 503,
        json: {
          ...busyEnvelope("/apps/app-1/keywords"),
          retryAfterSeconds: 5,
          notStarted: true,
        },
      });
    });
    await page.route("**/api/backend/apps/app-1/keywords", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 201, json: [] })
        : route.fallback(),
    );
    const adds = countPosts(page, /\/apps\/app-1\/keywords$/);
    await page.goto("/apps/app-1/keywords");
    if (open) await chooseKeywordMarket(page, open);
    await page.getByRole("button", { name: "Add keywords" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Keywords", { exact: true }).fill("busy hours");
    if (!open) {
      await dialog.getByRole("combobox", { name: "Keyword market" }).click();
      await page.getByRole("option", { name: /Poland/ }).click();
    }
    await dialog.getByRole("button", { name: "Add keywords" }).click();

    await expect(dialog).toBeHidden({ timeout: 15_000 });
    expect(adds).toHaveLength(1);
  });
}

test("a list read before keywords were added never hides them", async ({
  page,
}) => {
  const release = Promise.withResolvers<void>();
  let reads = 0;
  await page.route("**/api/backend/apps/app-1/keywords?*", async (route) => {
    const { searchParams } = new URL(route.request().url());
    if (searchParams.get("country") !== "pl") return route.fallback();
    reads += 1;
    if (reads > 1) return route.fallback();
    await release.promise;
    await route.fulfill({ json: [] });
  });
  await page.route("**/api/backend/apps/app-1/keywords", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 201, json: [] })
      : route.fallback(),
  );
  await page.goto("/apps/app-1/keywords");
  await page.getByRole("button", { name: "Add keywords" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Keywords", { exact: true }).fill("busy hours");
  await dialog.getByRole("combobox", { name: "Keyword market" }).click();
  await page.getByRole("option", { name: /Poland/ }).click();
  await dialog.getByRole("button", { name: "Add keywords" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  const outdated = page.waitForResponse(/\/app-1\/keywords\?.*country=pl/);
  release.resolve();
  await (await outdated).finished();
  await chooseKeywordMarket(page, /^Poland/);

  await expect.poll(() => reads).toBe(2);
});

test("a draft is judged once the server is free again", async ({ page }) => {
  const previews = countPosts(page, /\/metadata\/coverage-preview$/);
  await answerBusy(
    page,
    "**/metadata/coverage-preview",
    "/apps/app-1/metadata/coverage-preview",
    1,
  );
  await page.goto("/apps/app-1/metadata?mode=draft");
  await page
    .getByRole("region", { name: "Draft listing" })
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Focus Timer Plus");

  await expect(
    page
      .getByRole("region", { name: "Draft coverage" })
      .getByRole("status")
      .filter({ hasText: "tracked keywords" }),
  ).toBeVisible();
  expect(previews.length).toBeGreaterThanOrEqual(2);
});

test("an add that waits for the server keeps the market it was sent for", async ({
  page,
}) => {
  const markets: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/apps\/app-1\/keywords$/.test(request.url())
    ) {
      markets.push(request.postDataJSON().country);
    }
  });
  await answerBusy(
    page,
    "**/api/backend/apps/app-1/keywords",
    "/apps/app-1/keywords",
    1,
  );
  await page.goto("/apps/app-1/keywords");
  await page.getByRole("button", { name: "Add keywords" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Keywords", { exact: true }).fill("busy hours");
  await dialog.getByRole("button", { name: "Add keywords" }).click();
  await expect.poll(() => markets.length).toBe(1);

  await dialog.getByRole("combobox", { name: "Keyword market" }).click();
  await page.getByRole("option", { name: /Poland/ }).click();

  await expect(dialog).toBeHidden();
  expect(markets).toHaveLength(2);
  expect(markets[1]).toBe(markets[0]);
});
