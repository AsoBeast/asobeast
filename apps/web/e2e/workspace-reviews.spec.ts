import type { BrowserContext, Page } from "@playwright/test";
import { pressFromKeyboard } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import {
  MANY_REVIEWS,
  QUEUE_APP,
  QUEUE_FOLDER,
  QUEUE_PLAY_APP,
  REVIEW_QUEUE_COOKIE,
  SHORT_PAGE,
} from "./workspace-reviews.mts";

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const QUEUE_PATH = "/api/backend/reviews";
const WAITING = [
  "Notes vanish after the update.",
  "Too many ads between levels.",
  "Sync is slow.",
  "Better now, still drains the battery.",
  "My favourite notes app.",
];

test.describe.configure({ mode: "default" });

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_API_URL}/__reset/workspace-reviews`, {
    failOnStatusCode: true,
  });
});

const seedQueue = (context: BrowserContext, state: string) =>
  seedCookies(context, { [REVIEW_QUEUE_COOKIE]: state });

const rows = (page: Page) => page.getByRole("main").getByRole("article");

const row = (page: Page, text: string) => rows(page).filter({ hasText: text });

const queueTab = (page: Page, name: string) =>
  page
    .getByRole("tablist", { name: "Reply status" })
    .getByRole("tab", { name: new RegExp(`^${name}`) });

const composer = (page: Page) =>
  page.getByRole("region", { name: "Reply to review" });

const sidebarLink = (page: Page, name: string) =>
  page.locator('[data-slot="sidebar"]').getByRole("link", { name });

const feedEnd = (page: Page) => page.locator('[data-slot="feed-end"]');

const facet = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^Filter by ${name}`) });

async function pickFacet(page: Page, name: string, option: string) {
  await (await hydrated(facet(page, name))).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
}

async function openReply(page: Page, text: string) {
  const button = row(page, text).getByRole("button", {
    name: /^(Reply|Edit reply) to/,
  });
  await (await hydrated(button)).click();
  await expect(composer(page).getByRole("textbox").first()).toBeFocused();
}

const replyField = (page: Page) =>
  composer(page).getByRole("textbox", { name: "Reply text" });

async function expectTexts(page: Page, texts: readonly string[]) {
  await expect(rows(page)).toHaveCount(texts.length);
  for (const [index, text] of texts.entries()) {
    await expect(rows(page).nth(index)).toContainText(text);
  }
}

test.describe("the queue", () => {
  test.beforeEach(({ context }) => seedQueue(context, "lab"));

  test("opens on what needs an answer, lowest stars first, from the last 90 days", async ({
    page,
  }) => {
    await page.goto("/reviews");

    await expect(
      page.getByRole("heading", { level: 1, name: "Reviews" }),
    ).toBeVisible();
    await expectTexts(page, WAITING);
    await expect(rows(page).nth(0)).toContainText("Nimbus Notes");
    await expect(rows(page).nth(0)).toContainText("App Store · US");
    await expect(rows(page).nth(1)).toContainText("Tile Quest");
    await expect(rows(page).nth(1)).toContainText("Google Play · DE");
    await expect(queueTab(page, "To answer")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(queueTab(page, "To answer")).toContainText("5");
    await expect(queueTab(page, "Drafts")).toContainText("1");
    await expect(queueTab(page, "Replied")).toContainText("2");
    await expect(queueTab(page, "All")).toContainText("8");
    await expect(page.getByRole("main")).toContainText(
      "5 reviews need an answer.",
    );
    await expect(feedEnd(page)).toHaveText("Showing 5 of 5 · lowest first");
    await expect(page).toHaveURL(/\/reviews$/);
  });

  test("keeps every filter in the address and reads it back", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await (await hydrated(queueTab(page, "All"))).click();
    await expect(rows(page)).toHaveCount(8);
    await page.getByRole("button", { name: "1", exact: true }).click();
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole("combobox", { name: "Filter by date" }).click();
    await page.getByRole("option", { name: "Any time" }).click();
    await expect(rows(page)).toHaveCount(3);
    await page.getByRole("combobox", { name: "Sort reviews" }).click();
    await page.getByRole("option", { name: "Newest first" }).click();
    await pickFacet(page, "app", "Nimbus Notes · App Store · US");
    await pickFacet(page, "store", "App Store");
    await pickFacet(page, "folder", QUEUE_FOLDER.name);

    const filtered = [WAITING[0], "Old complaint about login."];
    await expectTexts(page, filtered);
    const query = () => Object.fromEntries(new URL(page.url()).searchParams);
    await expect.poll(query).toEqual({
      queue: "all",
      app: QUEUE_APP,
      store: "APP_STORE",
      folder: QUEUE_FOLDER.id,
      score: "1",
      since: "any",
      sort: "newest",
    });

    await page.reload();

    await expectTexts(page, filtered);
    await expect(queueTab(page, "All")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page.getByRole("button", { name: "1", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("combobox", { name: "Filter by date" }),
    ).toHaveText("Any time");
    await expect(
      page.getByRole("combobox", { name: "Sort reviews" }),
    ).toHaveText("Newest first");
    const chips = page.getByRole("list", { name: "Active filters" });
    await expect(chips.getByRole("listitem")).toHaveCount(4);

    const remove = chips.getByRole("button", { name: /^Remove Store/ });
    await pressFromKeyboard(remove);

    await expect(remove).toHaveCount(0);
    await expect(page).not.toHaveURL(/store=/);
    await expect(page).toHaveURL(/folder=/);
    await expect(
      chips.getByRole("button", { name: /^Remove Folder/ }),
    ).toBeFocused();
  });

  test("reads the app links to the reviews of one app", async ({ page }) => {
    await page.goto("/reviews");

    await expect(
      rows(page).first().getByRole("link", { name: "Nimbus Notes" }),
    ).toHaveAttribute("href", `/apps/${QUEUE_APP}/reviews`);
  });

  test("ignores a reply in the address that is not in the list", async ({
    page,
  }) => {
    await page.goto("/reviews?reply=nobody");

    await expectTexts(page, WAITING);
    await expect(composer(page)).toHaveCount(0);
  });

  test("opens the reply the address names", async ({ page }) => {
    await page.goto("/reviews?reply=lab-2");

    await expect(
      row(page, "Sync is slow.").getByRole("region", {
        name: "Reply to review",
      }),
    ).toBeVisible();
    await expect(composer(page)).toHaveCount(1);
  });

  test("closing a reply that was not written keeps the row and its focus", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await openReply(page, "Sync is slow.");

    await pressFromKeyboard(
      composer(page).getByRole("button", { name: "Close" }),
    );

    await expect(composer(page)).toHaveCount(0);
    await expectTexts(page, WAITING);
    await expect(
      row(page, "Sync is slow.").getByRole("button", { name: /^Reply to/ }),
    ).toBeFocused();
  });

  test("a written reply leaves the queue on close and focus goes to the next row", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await openReply(page, "Sync is slow.");
    await replyField(page).fill("We are looking into it.");

    await pressFromKeyboard(
      composer(page).getByRole("button", { name: "Close" }),
    );

    await expect(row(page, "Sync is slow.")).toHaveCount(0);
    await expect(
      row(page, "Better now").getByRole("button", { name: /^Reply to/ }),
    ).toBeFocused();
    await expect(queueTab(page, "To answer")).toContainText("4");
    await expect(queueTab(page, "Drafts")).toContainText("2");
    await expect(feedEnd(page)).toHaveText("Showing 4 of 4 · lowest first");

    await queueTab(page, "Drafts").click();
    await expect(row(page, "Sync is slow.")).toBeVisible();
    await queueTab(page, "To answer").click();
    await expect(row(page, "Sync is slow.")).toHaveCount(0);
  });

  test("says when the filters match nothing and clears them", async ({
    page,
  }) => {
    await page.goto(`/reviews?app=${QUEUE_PLAY_APP}&score=5`);

    await expect(
      page.getByText("No reviews match these filters"),
    ).toBeVisible();
    const clear = page.getByRole("button", { name: "Clear filters" });
    await pressFromKeyboard(clear);

    await expectTexts(page, WAITING);
    await expect(page).toHaveURL(/\/reviews$/);
    await expect(queueTab(page, "To answer")).toBeFocused();
  });

  test("a link to an app that is gone says no reviews match", async ({
    page,
  }) => {
    await page.goto("/reviews?app=app-gone");

    await expect(
      page.getByText("No reviews match these filters"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Remove App: app-gone" }),
    ).toBeVisible();
  });

  test("fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/reviews");

    await expectTexts(page, WAITING);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(queueTab(page, "All")).toBeInViewport();
    await pickFacet(page, "app", "Tile Quest · Google Play · DE");
    await expect(rows(page)).toHaveCount(2);
    await openReply(page, "Too many ads");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test("is reachable from the sidebar and the palette", async ({ page }) => {
    await page.goto("/alerts");
    const link = sidebarLink(page, "Reviews");
    await (await hydrated(link)).click();
    await expect(rows(page).first()).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "breadcrumb" }),
    ).toContainText("Reviews");
    await expect(link).toHaveAttribute("aria-current", "page");

    await page.goto("/alerts");
    await (
      await hydrated(page.getByRole("button", { name: "Open command palette" }))
    ).click();
    await page
      .getByRole("option", { name: "Reviews", exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/reviews$/);
  });
});

test.describe("a long queue", () => {
  test("loads more without losing the place", async ({ page, context }) => {
    await seedQueue(context, "many");
    await page.goto("/reviews");
    const more = page.getByRole("button", { name: "Load more" });
    await expect(rows(page)).toHaveCount(50);
    await expect(feedEnd(page)).toHaveText(
      `Showing 50 of ${MANY_REVIEWS} · lowest first`,
    );

    await pressFromKeyboard(more);
    await expect(rows(page)).toHaveCount(100);
    await expect(more).toBeFocused();

    await pressFromKeyboard(more);
    await expect(rows(page)).toHaveCount(MANY_REVIEWS);
    await expect(more).toHaveCount(0);
    await expect(feedEnd(page)).toBeFocused();
  });

  test("says when the next page could not be loaded and tries again", async ({
    page,
    context,
  }) => {
    await seedQueue(context, "many");
    let failing = true;
    await page.route(
      (url) => url.pathname === QUEUE_PATH && url.searchParams.has("cursor"),
      (route) =>
        failing
          ? route.fulfill({ status: 400, json: { statusCode: 400 } })
          : route.fallback(),
    );
    await page.goto("/reviews");
    const more = page.getByRole("button", { name: "Load more" });
    await pressFromKeyboard(more);

    await expect(feedEnd(page).getByRole("alert")).toHaveText(
      "More reviews could not be loaded. Try again.",
    );
    await expect(rows(page)).toHaveCount(50);
    failing = false;
    await more.click();
    await expect(rows(page)).toHaveCount(100);
    await expect(feedEnd(page).getByRole("alert")).toHaveCount(0);
  });

  test("loads on when every loaded review is answered", async ({
    page,
    context,
  }) => {
    await seedQueue(context, "short");
    await page.goto("/reviews");
    await expect(rows(page)).toHaveCount(SHORT_PAGE);

    for (let index = 1; index <= SHORT_PAGE; index += 1) {
      await openReply(page, `Long list review ${index}`);
      await replyField(page).fill(`Answer ${index}`);
    }
    await expect(rows(page)).toHaveCount(SHORT_PAGE);
    await pressFromKeyboard(
      composer(page).getByRole("button", { name: "Close" }),
    );

    await expect(rows(page).first()).toContainText(
      `Long list review ${SHORT_PAGE + 1}`,
    );
    await expect(rows(page)).toHaveCount(SHORT_PAGE);
    await expect(
      rows(page)
        .first()
        .getByRole("button", { name: /^Reply to/ }),
    ).toBeFocused();
  });
});

test.describe("an empty queue", () => {
  test("says nothing is newer than 90 days and offers any time", async ({
    page,
    context,
  }) => {
    await seedQueue(context, "old");
    await page.goto("/reviews");

    await expect(page.getByText("Nothing in the last 90 days")).toBeVisible();
    await expect(
      page.getByText("Older reviews may still wait for an answer."),
    ).toBeVisible();
    const anyTime = page.getByRole("button", { name: "Look at any time" });
    await pressFromKeyboard(anyTime);

    await expectTexts(page, ["Asked last spring."]);
    await expect(page).toHaveURL(/since=any/);
    await expect(queueTab(page, "To answer")).toBeFocused();
  });

  test("says no reviews are stored when there are none at all", async ({
    page,
    context,
  }) => {
    await seedQueue(context, "none");
    await page.goto("/reviews");

    await expect(page.getByText("No reviews stored yet")).toBeVisible();
    await expect(
      page.getByText("Reviews appear after the next daily sync."),
    ).toBeVisible();
    await expect(page.getByText("Nothing in the last 90 days")).toHaveCount(0);
  });

  test("keeps its sentence when older reviews cannot be looked up", async ({
    page,
    context,
  }) => {
    await seedQueue(context, "none");
    await page.route(
      (url) =>
        url.pathname === QUEUE_PATH && url.searchParams.get("limit") === "1",
      (route) => route.fulfill({ status: 400, json: { statusCode: 400 } }),
    );
    await page.goto("/reviews");

    await expect(page.getByText("Nothing in the last 90 days")).toBeVisible();
  });

  test("says everything is answered and shows all reviews", async ({
    page,
    context,
  }) => {
    await seedQueue(context, "answered");
    await page.goto("/reviews");

    await expect(page.getByText("Nothing left to answer")).toBeVisible();
    await expect(page.getByRole("main")).toContainText(
      "No review needs an answer.",
    );
    const all = page.getByRole("button", { name: "Show all reviews" });
    await pressFromKeyboard(all);

    await expectTexts(page, ["Nice."]);
    await expect(queueTab(page, "All")).toBeFocused();
  });

  test("asks for an app when none is tracked", async ({ page, context }) => {
    await seedQueue(context, "no-apps");
    await page.goto("/reviews");

    await expect(page.getByText("No apps yet")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Add an app" }),
    ).toHaveAttribute("href", "/");
  });
});

test("keeps a failed list to its error", async ({ page, context }) => {
  await seedQueue(context, "failing");
  await page.goto("/reviews");

  const main = page.getByRole("main");
  await expect(main.getByText("Reviews could not be loaded")).toBeVisible({
    timeout: 20_000,
  });
  await expect(sidebarLink(page, "Alerts")).toBeVisible();

  await seedQueue(context, "lab");
  await main.getByRole("button", { name: "Try again" }).click();

  await expectTexts(page, WAITING);
});
