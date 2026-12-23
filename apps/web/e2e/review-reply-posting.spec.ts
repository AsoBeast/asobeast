import type { BrowserContext, Locator, Page } from "@playwright/test";
import type { ApiErrorEnvelope, ReviewList } from "@asobeast/shared";
import { expect, test } from "./session.mts";
import { APP_GP_POSTING_ID, APP_POSTING_ID } from "./fixtures.mts";
import {
  LATER_LIVE_REPLY,
  LIVE_REPLY,
  REPLY_POST_COOKIE,
  STORE_REPLY_REFUSAL,
} from "./review-replies.mts";
import { holdRequest } from "./held-request.mts";
import { activateTwiceInOneTask, hydrated } from "./hydrated.mts";
import { seedCookies } from "./routes.mts";
import {
  AGREEMENT_MISSING,
  PLAY_CONNECTION_COOKIE,
  REPLY_ACCESS_COOKIE,
  STORE_CONNECTION_COOKIE,
} from "./store-connections.mts";

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const DRAFTED = `/apps/${APP_POSTING_ID}/reviews?reply=rep-2`;
const PLAY_REVIEW = `/apps/${APP_GP_POSTING_ID}/reviews?reply=gp-rev-2`;
const DRAFT_TEXT =
  "Sorry about the crash, Jordan. Version 3.4.1 fixes it; please update and tell us if it persists.";
const PLAY_NO_WITHDRAW =
  "Google Play offers no way to remove a reply through its API. Edit it here and post again, or remove it in Play Console.";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ request }) => {
  for (const id of [APP_POSTING_ID, APP_GP_POSTING_ID]) {
    await request.post(`${MOCK_API_URL}/__reset/review-replies/${id}`, {
      failOnStatusCode: true,
    });
  }
});

const composer = (page: Page) =>
  page.getByRole("region", { name: "Reply to review" });

const articleOf = (page: Page, text: string) =>
  page.getByRole("article").filter({ hasText: text });

const repliedCount = (page: Page) =>
  page
    .getByRole("tablist", { name: "Reply status" })
    .getByRole("tab", { name: /^Replied/ });

const connect = (context: BrowserContext, cookies: Record<string, string>) =>
  seedCookies(context, cookies);

const isPost =
  (method: string) => (request: { method(): string; url(): string }) =>
    request.method() === method && request.url().endsWith("/reply/post");

async function postFromComposer(page: Page, label = "Post to App Store") {
  await composer(page).getByRole("button", { name: label }).click();
  const dialog = page.getByRole("alertdialog", {
    name: "Post this reply publicly?",
  });
  await expect(dialog).toBeVisible();
  await Promise.all([
    page.waitForRequest(isPost("POST")),
    dialog.getByRole("button", { name: "Post", exact: true }).click(),
  ]);
  return dialog;
}

test("posts a kept reply to the app store after confirming its text and rules", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  const before = Number(
    (await repliedCount(page).textContent())?.match(/\d+/)?.[0] ?? "0",
  );

  await composer(page)
    .getByRole("button", { name: "Post to App Store" })
    .click();
  const dialog = page.getByRole("alertdialog", {
    name: "Post this reply publicly?",
  });
  await expect(dialog).toContainText(DRAFT_TEXT);
  await expect(dialog).toContainText(
    "A review has one reply, so posting again replaces it.",
  );
  await expect(dialog).toContainText("Apple shows it within 24 hours.");
  await Promise.all([
    page.waitForRequest(isPost("POST")),
    dialog.getByRole("button", { name: "Post", exact: true }).click(),
  ]);

  await expect(
    page.getByText(
      "Posted to App Store Connect. Apple publishes it within 24 hours.",
    ),
  ).toBeVisible();
  await expect(
    articleOf(page, "It crashes when I start a session.").getByText(
      "Pending publication",
    ),
  ).toBeVisible();
  await expect(repliedCount(page)).toContainText(String(before + 1));
  await expect(page).toHaveURL(/reply=rep-2/);
  await expect(composer(page).getByRole("textbox")).toBeFocused();
  await expect(
    composer(page).getByRole("button", { name: /^Post to|^Update on/ }),
  ).toHaveCount(0);
});

test("saves typed text before posting it", async ({ page, context }) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  const methods: string[] = [];
  page.on("request", (request) => {
    if (/\/reviews\/rep-2\/reply(\/post)?$/.test(request.url())) {
      methods.push(`${request.method()} ${request.url().split("/").pop()}`);
    }
  });

  await composer(page)
    .getByRole("textbox", { name: "Reply text" })
    .fill("Fixed in 3.4.1, thanks for the report.");
  const dialog = await postFromComposer(page);

  await expect(dialog).toBeHidden();
  expect(methods).toEqual(["PATCH reply", "POST post"]);
  await expect(page.getByText("Pending publication")).toBeVisible();
});

test("posts a google play reply and says google offers no withdraw", async ({
  page,
  context,
}) => {
  await connect(context, { [PLAY_CONNECTION_COOKIE]: "active" });
  await page.goto(PLAY_REVIEW);

  await composer(page)
    .getByRole("textbox", { name: "Reply text" })
    .fill("Danke, wir zeigen weniger Werbung.");
  await postFromComposer(page, "Post to Google Play");

  await expect(page.getByText("Posted on Google Play.")).toBeVisible();
  await expect(
    articleOf(page, "Zu viel Werbung.").getByText("Posted", { exact: true }),
  ).toBeVisible();
  await expect(composer(page)).toContainText(PLAY_NO_WITHDRAW);
  await expect(
    composer(page).getByRole("button", { name: /Withdraw/ }),
  ).toHaveCount(0);
  await composer(page).getByRole("button", { name: "Discard" }).click();
  await expect(
    page.getByRole("alertdialog", { name: "Discard this reply?" }),
  ).toContainText("The reply posted on Google Play stays there.");
});

test("a double press on Post says once that the reply was posted", async ({
  page,
  context,
}) => {
  await connect(context, { [PLAY_CONNECTION_COOKIE]: "active" });
  await page.goto(PLAY_REVIEW);
  await composer(page)
    .getByRole("textbox", { name: "Reply text" })
    .fill("Posted with two presses.");
  const held = await holdRequest(page, /\/reply\/post$/, "POST");
  await composer(page)
    .getByRole("button", { name: "Post to Google Play" })
    .click();

  await activateTwiceInOneTask(
    page
      .getByRole("alertdialog", { name: "Post this reply publicly?" })
      .getByRole("button", { name: "Post", exact: true }),
  );
  held.release();

  const told = page.getByText("Posted on Google Play.");
  await expect(told).toBeVisible();
  await page.waitForTimeout(300);
  await expect(told).toHaveCount(1);
});

test("without a connection the composer copies and points to integrations", async ({
  page,
}) => {
  await page.goto(DRAFTED);

  await expect(
    composer(page).getByRole("button", { name: "Copy" }),
  ).toBeVisible();
  await expect(
    composer(page).getByRole("button", { name: "Mark as replied" }),
  ).toBeVisible();
  await expect(composer(page)).toContainText(
    "Connect App Store Connect in Integrations to post replies from here.",
  );
  await expect(
    composer(page).getByRole("link", { name: "Open store connections" }),
  ).toHaveAttribute("href", "/integrations#store-connections");
  await expect(
    composer(page).getByRole("button", { name: "Post to App Store" }),
  ).toHaveCount(0);
});

test("a key without the reply role or a rejected key shows why and no post button", async ({
  page,
  context,
}) => {
  await connect(context, {
    [STORE_CONNECTION_COOKIE]: "active",
    [REPLY_ACCESS_COOKIE]: "forbidden",
  });
  await page.goto(DRAFTED);
  await expect(composer(page)).toContainText(
    "This App Store Connect key cannot respond to reviews. Connect a key with the Admin or Customer Support role.",
  );
  await expect(
    composer(page).getByRole("button", { name: "Post to App Store" }),
  ).toHaveCount(0);

  await connect(context, {
    [STORE_CONNECTION_COOKIE]: "agreement",
    [REPLY_ACCESS_COOKIE]: "",
  });
  await page.reload();
  await expect(composer(page)).toContainText(
    `${AGREEMENT_MISSING} Until then, replies cannot be posted from here.`,
  );
  await expect(
    composer(page).getByRole("button", { name: "Post to App Store" }),
  ).toHaveCount(0);
});

for (const [failure, message] of [
  ["forbidden", "cannot respond to reviews"],
  ["refused", "App Store Connect refused the reply"],
  ["missing", "This review was not found in App Store Connect"],
  ["unreachable", "App Store Connect did not answer"],
  ["ratelimited", "asked to slow down"],
] as const) {
  test(`a ${failure} post toasts the store's answer and keeps the draft`, async ({
    page,
    context,
  }) => {
    await connect(context, {
      [STORE_CONNECTION_COOKIE]: "active",
      [REPLY_POST_COOKIE]: failure,
    });
    await page.goto(DRAFTED);
    const post = composer(page).getByRole("button", {
      name: "Post to App Store",
    });
    const { promise: answered, resolve: answer } =
      Promise.withResolvers<void>();
    await page.route("**/reply/post", async (route) => {
      await answered;
      await route.continue();
    });

    await post.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Post", exact: true })
      .click();

    await expect(post).toHaveAttribute("aria-disabled", "true");
    answer();
    await expect(page.getByText(message)).toBeVisible();
    await expect(
      articleOf(page, "It crashes when I start a session.").getByText(
        "Draft saved",
      ),
    ).toBeVisible();
    await expect(post).not.toHaveAttribute("aria-disabled");
  });
}

test("marks a reply as replied without posting it", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);

  await composer(page)
    .getByRole("button", { name: "Mark as replied without posting" })
    .click();

  await expect(
    articleOf(page, "It crashes when I start a session.").getByText(
      "Marked replied",
    ),
  ).toBeVisible();
  await expect(
    composer(page).getByRole("button", { name: "Undo" }),
  ).toBeVisible();
});

test("an edited posted reply is updated on the app store", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  await postFromComposer(page);
  await expect(page.getByText("Pending publication")).toBeVisible();

  const text = composer(page).getByRole("textbox", { name: "Reply text" });
  await text.fill("Version 3.4.2 fixes it for good.");
  await text.blur();

  await expect(page.getByText("Edited since posting")).toBeVisible();
  await postFromComposer(page, "Update on App Store");
  await expect(page.getByText("Pending publication")).toBeVisible();
});

test("withdraws a posted app store response and keeps the text", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  await postFromComposer(page);
  await expect(page.getByText("Pending publication")).toBeVisible();

  await expect(
    composer(page).getByRole("button", { name: "Discard" }),
  ).toHaveCount(0);

  await composer(page)
    .getByRole("button", { name: "Withdraw from App Store" })
    .click();
  const dialog = page.getByRole("alertdialog", {
    name: "Withdraw this response?",
  });
  await expect(dialog).toContainText(
    "Apple removes it within a day. The text stays here.",
  );
  await Promise.all([
    page.waitForRequest(isPost("DELETE")),
    dialog.getByRole("button", { name: "Withdraw" }).click(),
  ]);

  await expect(
    articleOf(page, "It crashes when I start a session.").getByText(
      "Draft saved",
    ),
  ).toBeVisible();
  await expect(composer(page).getByRole("textbox")).toHaveValue(DRAFT_TEXT);
  await expect(composer(page).getByRole("textbox")).toBeFocused();
  await expect(
    composer(page).getByRole("button", { name: "Post to App Store" }),
  ).toBeVisible();
});

const CRASH_REVIEW = "It crashes when I start a session.";
const POSTED_TO_APPLE =
  "Posted to App Store Connect. Apple publishes it within 24 hours.";

const newerReplyDialog = (page: Page) =>
  page.getByRole("alertdialog", { name: "This review has a newer reply" });

const openPosting = async (
  page: Page,
  context: BrowserContext,
  outcome: string,
) => {
  await connect(context, {
    [STORE_CONNECTION_COOKIE]: "active",
    [REPLY_POST_COOKIE]: outcome,
  });
  await page.goto(DRAFTED);
};

const expectInViewport = async (controls: Locator[]) => {
  for (const control of controls) {
    await expect(control).toBeInViewport({ ratio: 1 });
  }
};

test("sends what the dialog and the page showed with every post", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  const sent = page.waitForRequest(isPost("POST"));

  await postFromComposer(page);

  expect((await sent).postDataJSON()).toEqual({
    onlyIfUnchanged: true,
    shownText: DRAFT_TEXT,
    shownStoreReply: null,
  });
});

test("shows a newer reply next to yours and replaces it", async ({
  page,
  context,
}) => {
  await openPosting(page, context, "changed");

  await postFromComposer(page);

  const dialog = newerReplyDialog(page);
  await expect(dialog).toContainText(
    "Nothing was posted. Somebody answered on the App Store, and this page did not show it yet.",
  );
  await expect(
    dialog.getByRole("figure", { name: /^In the store · / }),
  ).toContainText(LIVE_REPLY);
  await expect(dialog.getByRole("figure", { name: "Yours" })).toContainText(
    DRAFT_TEXT,
  );
  await expect(page.getByText(STORE_REPLY_REFUSAL)).toHaveCount(0);
  await expect(
    articleOf(page, CRASH_REVIEW).getByText("Replied on App Store"),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Replace it" }).click();

  await expect(page.getByText(POSTED_TO_APPLE)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(
    articleOf(page, CRASH_REVIEW).getByText("Pending publication"),
  ).toBeVisible();
});

const REVIEW_LIST = /\/api\/backend\/apps\/[^/]+\/reviews(\?|$)/;

test("replaces only the store reply the dialog showed", async ({
  page,
  context,
}) => {
  await openPosting(page, context, "changed");
  await postFromComposer(page);
  const dialog = newerReplyDialog(page);
  await expect(dialog).toContainText(LIVE_REPLY);
  await page.route(REVIEW_LIST, async (route) => {
    const response = await route.fetch();
    const list = (await response.json()) as ReviewList;
    const reviews = list.reviews.map((review) =>
      review.replyText === LIVE_REPLY
        ? { ...review, replyText: "Written while the dialog was open." }
        : review,
    );
    await route.fulfill({ response, json: { ...list, reviews } });
  });
  const listed = page.waitForResponse(REVIEW_LIST);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await (await listed).finished();
  const sent = page.waitForRequest(isPost("POST"));

  await dialog.getByRole("button", { name: "Replace it" }).click();

  expect((await sent).postDataJSON()).toMatchObject({
    shownStoreReply: LIVE_REPLY,
  });
});

test("keeps the newer reply and the draft", async ({ page, context }) => {
  await openPosting(page, context, "changed");
  await postFromComposer(page);

  await newerReplyDialog(page).getByRole("button", { name: "Keep it" }).click();

  const field = composer(page).getByRole("textbox", { name: "Reply text" });
  await expect(newerReplyDialog(page)).toBeHidden();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(DRAFT_TEXT);
  await expect(
    composer(page).getByRole("button", { name: "Post to App Store" }),
  ).toBeVisible();
  await expect(page.getByText(POSTED_TO_APPLE)).toHaveCount(0);
});

test("shows a third reply when it changed again", async ({ page, context }) => {
  await openPosting(page, context, "changed-twice");
  await postFromComposer(page);
  const dialog = newerReplyDialog(page);
  await expect(dialog).toContainText(LIVE_REPLY);

  await dialog.getByRole("button", { name: "Replace it" }).click();

  await expect(dialog).toContainText(LATER_LIVE_REPLY);
  await expect(dialog).not.toContainText(LIVE_REPLY);
  await dialog.getByRole("button", { name: "Replace it" }).click();
  await expect(page.getByText(POSTED_TO_APPLE)).toBeVisible();
});

test("says the reply was removed and posts it on request", async ({
  page,
  context,
}) => {
  await connect(context, {
    [PLAY_CONNECTION_COOKIE]: "active",
    [REPLY_POST_COOKIE]: "removed",
  });
  await page.goto(`/apps/${APP_GP_POSTING_ID}/reviews?reply=gp-rev-1`);
  await composer(page)
    .getByRole("textbox", { name: "Reply text" })
    .fill("Version 2.8.1 ist da.");
  await postFromComposer(page, "Post to Google Play");

  const dialog = page.getByRole("alertdialog", {
    name: "The reply was removed",
  });
  await expect(dialog).toContainText(
    "Nothing was posted. The reply this page showed is no longer on Google Play.",
  );
  await expect(dialog.getByRole("figure")).toHaveCount(1);
  await expect(dialog.getByRole("figure", { name: "Yours" })).toContainText(
    "Version 2.8.1 ist da.",
  );
  await expect(
    dialog.getByRole("button", { name: "Do not post" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Post it" }).click();

  await expect(page.getByText("Posted on Google Play.")).toBeVisible();
});

test("says so in a toast when the composer was closed", async ({
  page,
  context,
}) => {
  await openPosting(page, context, "changed");
  const held = await holdRequest(page, /\/reply\/post$/, "POST");
  await postFromComposer(page);

  await composer(page).getByRole("button", { name: "Close" }).click();
  await expect(composer(page)).toHaveCount(0);
  held.release();

  await expect(page.getByText(STORE_REPLY_REFUSAL)).toBeVisible();
  await expect(newerReplyDialog(page)).toHaveCount(0);
  await expect(
    articleOf(page, CRASH_REVIEW).getByText("Replied on App Store"),
  ).toBeVisible();
});

test("never replaces a newer reply with a text typed past the limit meanwhile", async ({
  page,
  context,
}) => {
  await openPosting(page, context, "changed");
  const held = await holdRequest(page, /\/reply\/post$/, "POST");
  await postFromComposer(page);
  const field = composer(page).getByRole("textbox", { name: "Reply text" });
  await field.fill("a".repeat(2001));
  held.release();
  const posts: string[] = [];
  const dialog = newerReplyDialog(page);
  await expect(dialog).toBeVisible();
  page.on("request", (request) => {
    if (isPost("POST")(request)) posts.push(request.url());
  });

  await dialog.getByRole("button", { name: "Replace it" }).click();

  await expect(dialog).toBeHidden();
  await expect(field).toBeFocused();
  await expect(composer(page)).toContainText(
    "App Store allows at most 2000 characters",
  );
  expect(posts).toEqual([]);
});

test("keeps both buttons in reach with two long replies on a phone", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const longText = "A long answer that keeps going. ".repeat(62).trim();
  await openPosting(page, context, "changed");
  await page.route("**/reply/post", async (route) => {
    const response = await route.fetch();
    const envelope: ApiErrorEnvelope = await response.json();
    await route.fulfill({
      response,
      json: {
        ...envelope,
        storeReply: { ...envelope.storeReply, text: longText },
      },
    });
  });
  const field = composer(page).getByRole("textbox", { name: "Reply text" });
  await (await hydrated(field)).fill(longText);
  await postFromComposer(page);

  const dialog = newerReplyDialog(page);
  await expect(dialog.getByRole("figure")).toHaveCount(2);
  const texts = dialog.getByRole("group", {
    name: "This review has a newer reply",
  });
  const buttons = [
    dialog.getByRole("button", { name: "Keep it" }),
    dialog.getByRole("button", { name: "Replace it" }),
  ];
  await expectInViewport(buttons);
  await dialog.getByRole("figure", { name: "Yours" }).scrollIntoViewIfNeeded();
  await expectInViewport(buttons);
  const scrollTop = () => texts.evaluate((element) => element.scrollTop);
  await texts.evaluate((element) => element.scrollTo({ top: 0 }));
  await buttons[0].focus();
  await page.keyboard.press("Shift+Tab");
  await expect(texts).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(scrollTop).toBeGreaterThan(0);
  expect(
    await dialog.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
});

const THEIR_DRAFT = "A half written note, do not send.";

const replyField = (page: Page) =>
  composer(page).getByRole("textbox", { name: "Reply text" });

const keptReplyDialog = (page: Page) =>
  page.getByRole("alertdialog", { name: "The saved reply was changed" });

const saveInAnotherTab = async (context: BrowserContext, text: string) => {
  const other = await context.newPage();
  await other.goto(DRAFTED);
  const saved = other.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.ok(),
  );
  await (await hydrated(replyField(other))).fill(text);
  await replyField(other).blur();
  await saved;
  await other.close();
};

test.describe("when the saved reply changed in another tab", () => {
  test.beforeEach(async ({ page, context }) => {
    await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
    await page.goto(DRAFTED);
    await hydrated(replyField(page));
    await saveInAnotherTab(context, THEIR_DRAFT);
    await postFromComposer(page);
  });

  test("shows both texts, posts nothing and posts yours on request", async ({
    page,
  }) => {
    const dialog = keptReplyDialog(page);
    await expect(dialog.getByRole("figure", { name: "Saved" })).toContainText(
      THEIR_DRAFT,
    );
    await expect(dialog.getByRole("figure", { name: "Yours" })).toContainText(
      DRAFT_TEXT,
    );
    await expect(page.getByText(POSTED_TO_APPLE)).toHaveCount(0);
    const sent = page.waitForRequest(isPost("POST"));

    await dialog.getByRole("button", { name: "Post mine" }).click();

    expect((await sent).postDataJSON()).toMatchObject({
      shownText: DRAFT_TEXT,
    });
    await expect(page.getByText(POSTED_TO_APPLE)).toBeVisible();
    await expect(replyField(page)).toHaveValue(DRAFT_TEXT);
  });

  for (const [way, choose] of [
    [
      "the button",
      (page: Page) =>
        keptReplyDialog(page)
          .getByRole("button", { name: "Use the saved text" })
          .click(),
    ],
    ["Escape", (page: Page) => page.keyboard.press("Escape")],
  ] as const) {
    test(`takes the saved text with ${way} and never saves over it`, async ({
      page,
    }) => {
      await expect(keptReplyDialog(page)).toBeVisible();
      const saves: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "PATCH") saves.push(request.url());
      });

      await choose(page);

      await expect(keptReplyDialog(page)).toBeHidden();
      await expect(replyField(page)).toBeFocused();
      await expect(replyField(page)).toHaveValue(THEIR_DRAFT);
      await replyField(page).blur();
      await postFromComposer(page);
      await expect(page.getByText(POSTED_TO_APPLE)).toBeVisible();
      expect(saves).toEqual([]);
    });
  }
});

test("keeps your text when the saved reply was discarded in another tab", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  await hydrated(replyField(page));
  const other = await context.newPage();
  await other.goto(DRAFTED);
  await composer(other).getByRole("button", { name: "Discard" }).click();
  await Promise.all([
    other.waitForResponse(
      (response) => response.request().method() === "DELETE" && response.ok(),
    ),
    other
      .getByRole("alertdialog")
      .getByRole("button", { name: "Discard" })
      .click(),
  ]);

  await postFromComposer(page);

  const dialog = page.getByRole("alertdialog", {
    name: "The saved reply was discarded",
  });
  await expect(dialog.getByRole("figure")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Do not post" }).click();
  await expect(replyField(page)).toHaveValue(DRAFT_TEXT);
  await expect(page.getByText(POSTED_TO_APPLE)).toHaveCount(0);
});

test("shows a reply posted from another tab before yours is saved", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  await hydrated(replyField(page));
  const other = await context.newPage();
  await other.goto(DRAFTED);
  await (await hydrated(replyField(other))).fill(THEIR_DRAFT);
  await postFromComposer(other);
  await expect(other.getByText(POSTED_TO_APPLE)).toBeVisible();
  await other.close();

  await replyField(page).fill("My own answer.");
  await replyField(page).blur();

  const dialog = keptReplyDialog(page);
  await expect(dialog).toContainText("Nothing was saved.");
  await expect(
    dialog.getByRole("figure", { name: /^In the store/ }),
  ).toContainText(THEIR_DRAFT);
  await expect(dialog.getByRole("figure", { name: "Yours" })).toContainText(
    "My own answer.",
  );
});

test("asks about the store too when a teammate changed and posted the reply", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  await hydrated(replyField(page));
  const other = await context.newPage();
  await other.goto(DRAFTED);
  await (await hydrated(replyField(other))).fill(THEIR_DRAFT);
  await postFromComposer(other);
  await expect(other.getByText(POSTED_TO_APPLE)).toBeVisible();

  await postFromComposer(page);
  await keptReplyDialog(page)
    .getByRole("button", { name: "Post mine" })
    .click();

  const dialog = newerReplyDialog(page);
  await expect(
    dialog.getByRole("figure", { name: /^In the store/ }),
  ).toContainText(THEIR_DRAFT);
  await expect(dialog.getByRole("figure", { name: "Yours" })).toContainText(
    DRAFT_TEXT,
  );
  await expect(page.getByText(POSTED_TO_APPLE)).toHaveCount(0);

  await dialog.getByRole("button", { name: "Replace it" }).click();

  await expect(page.getByText(POSTED_TO_APPLE)).toBeVisible();
});

test("does not say a reply failed when no answer arrived in time", async ({
  page,
  context,
}) => {
  await connect(context, { [STORE_CONNECTION_COOKIE]: "active" });
  await page.goto(DRAFTED);
  await page.route("**/reply/post", (route) =>
    route.fulfill({
      status: 504,
      json: {
        statusCode: 504,
        error: "Gateway Timeout",
        message: "The API did not respond in time.",
        path: "/",
        timestamp: new Date().toISOString(),
      } satisfies ApiErrorEnvelope,
    }),
  );

  await postFromComposer(page);

  await expect(
    page.getByText(
      "No answer arrived in time, so the reply may be posted already. Reload the page before you post again.",
    ),
  ).toBeVisible();
});
