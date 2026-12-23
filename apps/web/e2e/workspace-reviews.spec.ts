import type { BrowserContext, Page } from "@playwright/test";
import { errorEnvelope } from "./fixtures.mts";
import { holdRequest, pressFromKeyboard } from "./held-request.mts";
import { activateTwiceInOneTask, hydrated } from "./hydrated.mts";
import {
  replyRate,
  replyTime,
  seedStats,
  STATS_REQUEST,
  statsRequests,
} from "./reply-figures.mts";
import { REPLY_STATS_COOKIE } from "./review-replies.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import {
  REVIEW_ACCESS_COOKIE,
  STORE_CONNECT_OFF_COOKIE,
  STORE_CONNECTION_COOKIE,
} from "./store-connections.mts";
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
const QUEUE_REQUEST = /\/api\/backend\/reviews\?/;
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

const unseenNote = (page: Page) =>
  page.getByText(
    "Replies you write in App Store Connect do not show here. Press Mark as replied on those reviews.",
  );

const connectionsLink = (page: Page) =>
  page.getByRole("main").getByRole("link", { name: "Open store connections" });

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
  await pressFromKeyboard(button);
  await expect(replyField(page)).toBeFocused();
}

const replyField = (page: Page) =>
  composer(page).getByRole("textbox", { name: "Reply text" });

async function expectTexts(page: Page, texts: readonly string[]) {
  await expect(rows(page)).toHaveCount(texts.length);
  for (const [index, text] of texts.entries()) {
    await expect(rows(page).nth(index)).toContainText(text);
  }
}

test("a list that was still loading keeps the reply that was opened", async ({
  page,
  context,
}) => {
  const [first, second] = WAITING;
  await seedQueue(context, "lab");
  await page.goto("/reviews");
  await openReply(page, first);
  await replyField(page).fill("First draft.");
  await composer(page).getByRole("button", { name: "Close" }).click();
  await expect(row(page, first)).toHaveCount(0);
  await sidebarLink(page, "Alerts").click();
  await expect(page).toHaveURL(/\/alerts$/);
  const held = await holdRequest(page, QUEUE_REQUEST, "GET");
  const reload = page.waitForRequest(QUEUE_REQUEST);
  await sidebarLink(page, "Reviews").click();
  await reload;
  await openReply(page, second);
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH",
  );
  await replyField(page).fill("Sorry");
  await replyField(page).blur();
  await saved;
  await replyField(page).fill("Sorry about the ads.");

  held.release();

  await expect(queueTab(page, "Drafts")).toContainText("3");
  await page.waitForTimeout(500);
  await expect(replyField(page)).toHaveValue("Sorry about the ads.");
  const again = page.waitForResponse(QUEUE_REQUEST);
  await composer(page).getByRole("button", { name: "Close" }).click();
  await again;
  await expect(row(page, second)).toHaveCount(0);
});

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

  test("says which replies it cannot see while App Store reviews are listed", async ({
    page,
  }) => {
    const note = unseenNote(page);
    await page.goto("/reviews");
    await expect(note).toBeVisible();

    await pickFacet(page, "store", "Google Play");
    await expect(rows(page)).toHaveCount(2);
    await expect(note).toHaveCount(0);
  });

  test("leads from that note to the store connections", async ({ page }) => {
    await page.goto("/reviews");

    await connectionsLink(page).click();

    await expect(page).toHaveURL(/\/integrations#store-connections$/);
  });

  test("keeps the plain note on an instance without store connections", async ({
    context,
    page,
  }) => {
    await seedCookies(context, { [STORE_CONNECT_OFF_COOKIE]: "1" });
    await page.goto("/reviews");

    await expect(unseenNote(page)).toBeVisible();
    await expect(connectionsLink(page)).toHaveCount(0);
  });

  test("says nothing once the replies are read", async ({ context, page }) => {
    await seedCookies(context, {
      [STORE_CONNECTION_COOKIE]: "queue",
      [REVIEW_ACCESS_COOKIE]: "allowed",
    });
    const answered = page.waitForResponse(/\/api\/backend\/store-connections$/);
    await page.goto("/reviews");
    await (await answered).finished();

    await expectTexts(page, WAITING);
    await expect(unseenNote(page)).toHaveCount(0);

    await seedCookies(context, { [REVIEW_ACCESS_COOKIE]: "forbidden" });
    await page.reload();
    await expect(unseenNote(page)).toBeVisible();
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

test.describe("the reply rate of every app", () => {
  test.beforeEach(({ context }) => seedQueue(context, "lab"));

  const uncounted = (page: Page) =>
    page.getByText(
      "Replies written in App Store Connect are not counted for every app here.",
    );

  test("counts the reviews of the last 90 days in every app", async ({
    context,
    page,
  }) => {
    await seedStats(context, "time");
    await page.goto("/reviews");

    await expect(replyRate(page)).toContainText("38%");
    await expect(replyRate(page)).toContainText(
      "3 of 8 reviews · 5 without a reply",
    );
    await expect(replyTime(page)).toContainText("14 hours");
  });

  test("follows the app, store, folder and period filters of the page", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await expect(replyRate(page)).toContainText("3 of 8 reviews");
    const sent = statsRequests(page);

    await (
      await hydrated(page.getByRole("combobox", { name: "Filter by date" }))
    ).click();
    await page.getByRole("option", { name: "Any time" }).click();
    await expect(replyRate(page)).toContainText("3 of 9 reviews");

    await pickFacet(page, "store", "Google Play");
    await expect(replyRate(page)).toContainText("2 of 4 reviews");
    await pressFromKeyboard(
      page.getByRole("button", { name: /^Remove Store/ }),
    );
    await expect(replyRate(page)).toContainText("3 of 9 reviews");

    await pickFacet(page, "folder", QUEUE_FOLDER.name);
    await expect(replyRate(page)).toContainText("1 of 5 reviews");
    await pressFromKeyboard(
      page.getByRole("button", { name: /^Remove Folder/ }),
    );
    await pickFacet(page, "app", "Tile Quest · Google Play · DE");
    await expect(replyRate(page)).toContainText("2 of 4 reviews");

    expect(sent.map(({ search }) => search)).toEqual([
      "",
      "?store=GOOGLE_PLAY",
      `?folderId=${QUEUE_FOLDER.id}`,
      `?appId=${QUEUE_PLAY_APP}`,
    ]);
  });

  test("stays the same when the tab, the stars or the order change", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await expect(replyRate(page)).toContainText("3 of 8 reviews");
    const sent = statsRequests(page);

    await (await hydrated(queueTab(page, "All"))).click();
    await expect(rows(page)).toHaveCount(8);
    await page.getByRole("button", { name: "1", exact: true }).click();
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole("combobox", { name: "Sort reviews" }).click();
    await page.getByRole("option", { name: "Newest first" }).click();
    await expect(rows(page).first()).toContainText("Notes vanish");
    await expect(page).toHaveURL(/sort=newest/);

    await expect(replyRate(page)).toContainText("3 of 8 reviews");
    expect(sent).toEqual([]);
  });

  test("counts a posted reply at once and keeps the row of the open composer", async ({
    context,
    page,
  }) => {
    await seedCookies(context, {
      [STORE_CONNECTION_COOKIE]: "queue",
      [REVIEW_ACCESS_COOKIE]: "allowed",
    });
    await page.goto("/reviews");
    await expect(replyRate(page)).toContainText("3 of 8 reviews");
    await openReply(page, "Sync is slow.");
    await replyField(page).fill("Version 2 syncs faster.");

    await composer(page)
      .getByRole("button", { name: "Post to App Store" })
      .click();
    await page
      .getByRole("alertdialog", { name: "Post this reply publicly?" })
      .getByRole("button", { name: "Post", exact: true })
      .click();

    await expect(replyRate(page)).toContainText(
      "4 of 8 reviews · 4 without a reply",
    );
    await expect(
      row(page, "Sync is slow.").getByRole("region", {
        name: "Reply to review",
      }),
    ).toBeVisible();
    await expect(replyField(page)).toHaveValue("Version 2 syncs faster.");
  });

  test("says when App Store replies are not counted for every app", async ({
    context,
    page,
  }) => {
    await page.goto("/reviews");
    await expect(uncounted(page)).toBeVisible();

    await pickFacet(page, "store", "Google Play");
    await expect(replyRate(page)).toContainText("2 of 4 reviews");
    await expect(uncounted(page)).toHaveCount(0);

    await page.goto("/reviews?queue=drafts");
    await expectTexts(page, ["Fun puzzles."]);
    await expect(unseenNote(page)).toHaveCount(0);
    await expect(uncounted(page)).toBeVisible();

    await seedCookies(context, {
      [STORE_CONNECTION_COOKIE]: "queue",
      [REVIEW_ACCESS_COOKIE]: "allowed",
    });
    const answered = page.waitForResponse(/\/api\/backend\/store-connections$/);
    await page.reload();
    await (await answered).finished();
    await expect(replyRate(page)).toContainText("3 of 8 reviews");
    await expect(uncounted(page)).toHaveCount(0);
  });

  test("keeps the list when it cannot be read", async ({ context, page }) => {
    await seedStats(context, "failing");
    await page.goto("/reviews");

    await expect(
      page.getByText("Could not load the reply rate."),
    ).toBeVisible();
    await expectTexts(page, WAITING);

    await context.clearCookies({ name: REPLY_STATS_COOKIE });
    const again = page.waitForRequest(STATS_REQUEST);
    await pressFromKeyboard(page.getByRole("button", { name: "Retry" }));
    await again;
    await expect(replyRate(page)).toContainText("3 of 8 reviews");
  });

  test("is left out where no review is stored", async ({ context, page }) => {
    await seedQueue(context, "none");
    await page.goto("/reviews");

    await expect(page.getByText("No reviews stored yet")).toBeVisible();
    await expect(replyRate(page)).toHaveCount(0);
  });

  test("fits a phone", async ({ context, page }) => {
    await seedStats(context, "few");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/reviews");

    await expect(replyTime(page)).toContainText("Not enough replies yet");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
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

const nextButton = (page: Page) =>
  composer(page).getByRole("button", { name: /^(Save and next|Next review)$/ });

const replyPath = (id: string) => new RegExp(`/reviews/${id}/reply$`);

async function saveAndNext(page: Page, text: string) {
  await replyField(page).fill(text);
  await pressFromKeyboard(nextButton(page));
}

const openedRow = (page: Page) =>
  rows(page).filter({ has: page.getByRole("region") });

test.describe("going on to the next review", () => {
  test.beforeEach(({ context }) => seedQueue(context, "lab"));

  for (const [device, size] of [
    ["a desktop", { width: 1440, height: 900 }],
    ["a phone", { width: 375, height: 812 }],
  ] as const) {
    test(`saves what was typed and moves to the next review on ${device}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.goto("/reviews");
      await openReply(page, WAITING[0]);
      const saved = page.waitForRequest(
        (request) =>
          request.method() === "PATCH" &&
          replyPath("lab-1").test(request.url()),
      );
      await replyField(page).fill("The next version brings them back.");
      await expect(nextButton(page)).toHaveText("Save and next");
      await nextButton(page).click();

      expect((await saved).postDataJSON()).toEqual({
        text: "The next version brings them back.",
        shownText: "",
      });
      await expect(openedRow(page)).toContainText(WAITING[1]);
      await expect(replyField(page)).toBeFocused();
      await expect(replyField(page)).toBeInViewport();
      await expect(page).toHaveURL(/reply=lab-6/);
      await expect(queueTab(page, "To answer")).toContainText("4");
      await expect(queueTab(page, "Drafts")).toContainText("2");
    });
  }

  test("works with the keyboard alone", async ({ page }) => {
    await page.goto("/reviews");
    const reply = row(page, WAITING[0]).getByRole("button", {
      name: /^Reply to/,
    });
    await pressFromKeyboard(reply);
    await expect(replyField(page)).toBeFocused();
    await page.keyboard.type("Thank you.");
    await nextButton(page).focus();
    await page.keyboard.press("Enter");

    await expect(openedRow(page)).toContainText(WAITING[1]);
    await expect(replyField(page)).toBeFocused();
  });

  test("keeps the open review in place while answered ones wait", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await saveAndNext(page, "First answer");
    await expect(openedRow(page)).toContainText(WAITING[1]);
    const held = await holdRequest(page, replyPath("lab-6"), "PATCH");
    await replyField(page).fill("Second answer");
    const before = await openedRow(page).boundingBox();
    const answered = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        replyPath("lab-6").test(response.url()),
    );
    await replyField(page).blur();
    held.release();
    await answered;
    await expect(openedRow(page)).toContainText("Draft saved");
    const after = await openedRow(page).boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 1000))).toBeLessThan(1);

    await pressFromKeyboard(nextButton(page));
    await expect(openedRow(page)).toContainText(WAITING[2]);
    for (const text of WAITING.slice(0, 2)) {
      await expect(row(page, text)).toContainText("Draft saved");
    }

    await pressFromKeyboard(
      composer(page).getByRole("button", { name: "Close" }),
    );
    await expectTexts(page, WAITING.slice(2));
    await expect(
      row(page, WAITING[2]).getByRole("button", { name: /^Reply to/ }),
    ).toBeFocused();
  });

  test("answered reviews stay gone when another reply is opened", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await replyField(page).fill("An answer");
    await pressFromKeyboard(
      composer(page).getByRole("button", { name: "Close" }),
    );
    await expectTexts(page, WAITING.slice(1));
    const before = await row(page, WAITING[1]).boundingBox();

    await openReply(page, WAITING[1]);

    await expectTexts(page, WAITING.slice(1));
    const after = await row(page, WAITING[1]).boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 1000))).toBeLessThan(1);
  });

  test("goes on without saving when the field is empty", async ({ page }) => {
    const saves: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "PATCH") saves.push(request.url());
    });
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await expect(nextButton(page)).toHaveText("Next review");
    await pressFromKeyboard(nextButton(page));

    await expect(openedRow(page)).toContainText(WAITING[1]);
    await expect(row(page, WAITING[0])).toContainText("Needs reply");
    expect(saves).toEqual([]);
  });

  test("ends on the last review and says so", async ({ page }) => {
    await page.goto("/reviews");
    await openReply(page, WAITING[4]);
    await saveAndNext(page, "Thank you!");

    await expect(composer(page)).toHaveCount(0);
    await expect(feedEnd(page)).toContainText(
      "That was the last review in this list.",
    );
    await expect(feedEnd(page)).toBeFocused();
    await expectTexts(page, WAITING.slice(0, 4));

    await openReply(page, WAITING[0]);
    await expect(feedEnd(page)).not.toContainText("That was the last review");
  });

  test("says so when the last answer empties the list", async ({ page }) => {
    await page.goto("/reviews?score=5");
    await openReply(page, WAITING[4]);
    await saveAndNext(page, "Thank you!");

    await expect(rows(page)).toHaveCount(0);
    await expect(feedEnd(page)).toHaveText(
      "That was the last review in this list.",
    );
    await expect(feedEnd(page)).toBeFocused();
  });

  test("stays when the save fails", async ({ page }) => {
    await page.route(replyPath("lab-1"), (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({
            status: 500,
            json: errorEnvelope(500, "/reply", "The reply was not stored."),
          })
        : route.fallback(),
    );
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await saveAndNext(page, "Not saved");

    await expect(
      page.getByText("The reply was not stored.").first(),
    ).toBeVisible();
    await expect(openedRow(page)).toContainText(WAITING[0]);
    await expect(replyField(page)).toHaveValue("Not saved");
    await expect(nextButton(page)).toBeFocused();
    await expect(nextButton(page)).not.toHaveAttribute("aria-disabled", "true");
  });

  test("keeps focus while it saves and goes on once", async ({ page }) => {
    const held = await holdRequest(page, replyPath("lab-1"), "PATCH");
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await replyField(page).fill("An answer");
    await activateTwiceInOneTask(nextButton(page));
    await expect(nextButton(page)).toHaveAttribute("aria-disabled", "true");
    held.release();

    await expect(openedRow(page)).toContainText(WAITING[1]);
  });

  test("holds the field while it saves, so nothing typed is lost", async ({
    page,
  }) => {
    const held = await holdRequest(page, replyPath("lab-1"), "PATCH");
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await saveAndNext(page, "An answer");

    await expect(replyField(page)).toHaveAttribute("readonly");
    held.release();
    await expect(openedRow(page)).toContainText(WAITING[1]);
    await expect(replyField(page)).not.toHaveAttribute("readonly");
  });

  test("saves the text it shows when an older one is still being saved", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await saveAndNext(page, "The first answer");
    await expect(openedRow(page)).toContainText(WAITING[1]);
    await openReply(page, WAITING[0]);
    const held = await holdRequest(page, replyPath("lab-1"), "PATCH");
    await replyField(page).fill("A second thought");
    await replyField(page).blur();
    await replyField(page).fill("The first answer");
    await pressFromKeyboard(nextButton(page));
    held.release();

    await expect(openedRow(page)).toContainText(WAITING[1]);
    await page.waitForURL(/reply=lab-6/);
    await page.reload();
    await queueTab(page, "Drafts").click();
    await openReply(page, WAITING[0]);
    await expect(replyField(page)).toHaveValue("The first answer");
  });

  test("stays on a review that was closed and opened again while it saved", async ({
    page,
  }) => {
    const held = await holdRequest(page, replyPath("lab-1"), "PATCH");
    await page.goto("/reviews?queue=all");
    await openReply(page, WAITING[0]);
    await saveAndNext(page, "An answer");
    await pressFromKeyboard(
      composer(page).getByRole("button", { name: "Close" }),
    );
    await expect(composer(page)).toHaveCount(0);
    await openReply(page, WAITING[0]);
    held.release();

    await expect(openedRow(page)).toContainText("Draft saved");
    await page.waitForLoadState("networkidle");
    await expect(openedRow(page)).toContainText(WAITING[0]);
  });

  test("keeps the text typed last while older ones are still being saved", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await replyField(page).fill("First");
    await replyField(page).blur();
    await expect(openedRow(page)).toContainText("Draft saved");
    const held = await holdRequest(page, replyPath("lab-1"), "PATCH");
    for (const text of ["Second", "First"]) {
      await replyField(page).fill(text);
      await replyField(page).blur();
    }
    await replyField(page).fill("Second");
    let saves = 0;
    page.on("response", (response) => {
      if (replyPath("lab-1").test(response.url())) saves += 1;
    });
    held.release();

    await expect.poll(() => saves).toBe(2);
    await page.waitForLoadState("networkidle");
    await expect(replyField(page)).toHaveValue("Second");
  });

  test("does not open a review after the composer was closed", async ({
    page,
  }) => {
    const held = await holdRequest(page, replyPath("lab-1"), "PATCH");
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await saveAndNext(page, "An answer");
    await pressFromKeyboard(
      composer(page).getByRole("button", { name: "Close" }),
    );
    held.release();

    await expect(row(page, WAITING[0])).toHaveCount(0);
    await expect(composer(page)).toHaveCount(0);
  });

  test("refuses a reply over the limit of the store", async ({ page }) => {
    await page.goto("/reviews");
    await openReply(page, WAITING[1]);
    await replyField(page).fill("a".repeat(351));

    await expect(nextButton(page)).toBeDisabled();
    await expect(composer(page)).toContainText("allows at most 350 characters");
  });

  test("a reply written on either page shows on the other", async ({
    page,
  }) => {
    await page.goto("/reviews");
    await openReply(page, WAITING[0]);
    await replyField(page).fill("Written in the queue");
    await row(page, WAITING[0])
      .getByRole("link", { name: "Nimbus Notes" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/apps/${QUEUE_APP}/reviews`));
    await expect(row(page, WAITING[0])).toContainText("Draft saved");
    await openReply(page, WAITING[2]);
    await replyField(page).fill("Written on the app's page");
    await composer(page).getByRole("button", { name: "Close" }).click();
    await expect(row(page, WAITING[2])).toContainText("Draft saved");
    await expect(nextButton(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/reply=/);

    await page.locator('[data-slot="sidebar"] a[href="/reviews"]').click();
    await expect(page).toHaveURL(/\/reviews$/);
    await (await hydrated(queueTab(page, "Drafts"))).click();
    for (const text of [WAITING[0], WAITING[2]]) {
      await expect(row(page, text)).toContainText("Draft saved");
    }
  });
});

test("loads the next page when the loaded reviews are done", async ({
  page,
  context,
}) => {
  await seedQueue(context, "short");
  await page.goto("/reviews");
  await openReply(page, `Long list review ${SHORT_PAGE}`);
  await saveAndNext(page, "An answer");

  await expect(openedRow(page)).toContainText(
    `Long list review ${SHORT_PAGE + 1}`,
  );
  await expect(replyField(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(2 * SHORT_PAGE);
});

test("stops without loading the rest when no review still waits", async ({
  page,
  context,
}) => {
  await seedQueue(context, "paged");
  const pages: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === QUEUE_PATH && url.searchParams.has("cursor")) {
      pages.push(request.url());
    }
  });
  await page.goto(`/reviews?queue=all&app=${QUEUE_PLAY_APP}`);
  await openReply(page, WAITING[3]);
  await expect(page.getByRole("button", { name: "Load more" })).toBeVisible();
  await pressFromKeyboard(nextButton(page));

  await expect(feedEnd(page)).toContainText(
    "That was the last review in this list.",
  );
  await expect(feedEnd(page)).toBeFocused();
  expect(pages).toEqual([]);
});

test("keeps a reply that is saved while more reviews load", async ({
  page,
  context,
}) => {
  await seedQueue(context, "short");
  await page.goto("/reviews");
  const first = rows(page).first();
  await first.getByRole("button", { name: /^Reply to/ }).press("Enter");
  const held = await holdRequest(page, QUEUE_REQUEST, "GET");
  await pressFromKeyboard(page.getByRole("button", { name: "Load more" }));
  await replyField(page).fill("Kept while loading");
  const saved = page.waitForResponse((response) =>
    response.url().endsWith("/reply"),
  );
  await replyField(page).blur();
  await saved;
  held.release();

  await expect(rows(page)).toHaveCount(2 * SHORT_PAGE);
  await expect(first).toContainText("Draft saved");
  await expect(replyField(page)).toHaveValue("Kept while loading");
});

test("stays on the review when the next page cannot be loaded", async ({
  page,
  context,
}) => {
  await seedQueue(context, "short");
  await page.route(
    (url) => url.pathname === QUEUE_PATH && url.searchParams.has("cursor"),
    (route) => route.fulfill({ status: 400, json: { statusCode: 400 } }),
  );
  await page.goto("/reviews");
  await openReply(page, `Long list review ${SHORT_PAGE}`);
  await pressFromKeyboard(nextButton(page));

  await expect(feedEnd(page).getByRole("alert")).toBeVisible();
  await expect(openedRow(page)).toContainText(`Long list review ${SHORT_PAGE}`);
  await expect(nextButton(page)).toBeFocused();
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
