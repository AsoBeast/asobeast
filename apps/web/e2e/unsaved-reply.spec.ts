import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./session.mts";
import { TYPING_APPS } from "./fixtures.mts";
import { holdRequest, pressFromKeyboard } from "./held-request.mts";
import { collectPageErrors } from "./page-errors.mts";
import { seedCookies } from "./routes.mts";
import { hydrated } from "./hydrated.mts";

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const MINE = "We are adding a dark theme.";
const THEIRS = "Dark mode ships next week.";

test.describe.configure({ mode: "serial" });

let app: string;
let list: string;
let unanswered: string;
let playReview: string;

test.beforeEach(async ({ request, browserName }) => {
  const { appStore, googlePlay } =
    TYPING_APPS[browserName === "webkit" ? "webkit" : "chromium"];
  app = `/apps/${appStore}`;
  list = `${app}/reviews`;
  unanswered = `${list}?reply=rep-3`;
  playReview = `/apps/${googlePlay}/reviews?reply=gp-rev-2`;
  for (const id of [appStore, googlePlay]) {
    await request.post(`${MOCK_API_URL}/__reset/review-replies/${id}`, {
      failOnStatusCode: true,
    });
  }
});

const composer = (page: Page) =>
  page.getByRole("region", { name: "Reply to review" });

const field = (page: Page) =>
  composer(page).getByRole("textbox", { name: "Reply text" });

const savedReply = (page: Page) =>
  page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.ok(),
  );

const changedDialog = (page: Page) =>
  page.getByRole("alertdialog", { name: "The saved reply was changed" });

const replyButton = (page: Page) =>
  page
    .getByRole("article")
    .filter({ hasText: "Please add dark mode." })
    .getByRole("button", { name: /^(Edit reply|Reply)/ });

const reopen = (page: Page) => pressFromKeyboard(replyButton(page));

async function openListFrom(page: Page, place: string): Promise<void> {
  await page.goto(`${app}/${place}`);
  const reviews = page
    .getByRole("navigation", { name: "App sections" })
    .getByRole("link", { name: "Reviews" });
  await (await hydrated(reviews)).click();
  await expect(page).toHaveURL(list);
}

async function saveAsTeammate(context: BrowserContext, text: string) {
  const other = await context.newPage();
  await other.goto(unanswered);
  await (await hydrated(field(other))).fill(text);
  const saved = savedReply(other);
  await field(other).blur();
  await saved;
  await other.close();
}

for (const place of ["changes", "changes#anywhere"]) {
  test(`a reply pressed with the mouse opens without a page error after ${place}`, async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await openListFrom(page, place);
    const reply = replyButton(page);
    await reply.scrollIntoViewIfNeeded();

    await reply.click({ delay: 80 });

    await expect(field(page)).toBeFocused();
    expect(errors).toEqual([]);
  });
}

test("saves the typed reply when the browser goes back", async ({ page }) => {
  await openListFrom(page, "changes");
  await reopen(page);
  await field(page).fill(MINE);
  const saved = savedReply(page);

  await page.goBack();

  await saved;
  await page.goto(unanswered);
  await expect(field(page)).toHaveValue(MINE);
});

test("saves the typed reply when the page is loaded again", async ({
  page,
}) => {
  await page.goto(unanswered);
  await (await hydrated(field(page))).fill(MINE);

  await page.reload();

  await expect(async () => {
    await page.goto(unanswered);
    await expect(field(page)).toHaveValue(MINE, { timeout: 1000 });
  }).toPass();
});

for (const [reply, saved] of [
  ["a review without a reply", null],
  ["a reply that was saved", "Thanks for asking."],
] as const) {
  test(`keeps what was typed into ${reply} before the scripts arrived`, async ({
    page,
    context,
  }) => {
    if (saved !== null) await saveAsTeammate(context, saved);
    const typed = `${saved ?? ""} ${MINE}`.trim();
    const scripts = await holdRequest(page, /\/_next\/static\/.*\.js/, "GET");
    await page.goto(unanswered, { waitUntil: "commit" });
    await expect(field(page)).toHaveValue(saved ?? "");
    await field(page).press("ControlOrMeta+End");
    await page.keyboard.type(saved === null ? MINE : ` ${MINE}`);
    await expect(field(page)).toHaveValue(typed);

    scripts.release();

    await hydrated(field(page));
    await expect(
      composer(page).getByText(`${typed.length} / 2000`),
    ).toBeVisible();
    await expect(field(page)).toHaveValue(typed);
    await expect(field(page)).toBeFocused();
    const [answer] = await Promise.all([savedReply(page), field(page).blur()]);
    expect(answer.request().postDataJSON()).toMatchObject({ text: typed });
  });
}

test("typing goes on where it was when the scripts arrive", async ({
  page,
  context,
}) => {
  await saveAsTeammate(context, "Thanks for asking.");
  const scripts = await holdRequest(page, /\/_next\/static\/.*\.js/, "GET");
  await page.goto(unanswered, { waitUntil: "commit" });
  await field(page).press("ControlOrMeta+Home");
  await page.keyboard.type("Hello. ");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");

  scripts.release();
  await hydrated(field(page));
  await expect(composer(page).getByText("25 / 2000")).toBeVisible();
  await page.keyboard.type(" Jo");

  await expect(field(page)).toHaveValue("Hello Jo. Thanks for asking.");
});

for (const [place, keys, continued] of [
  ["the selected text", ["ControlOrMeta+a"], "Sure."],
  [
    "the text at the caret",
    ["ControlOrMeta+Home", "ArrowRight", "ArrowRight"],
    "ThSure.anks for asking.",
  ],
] as const) {
  test(`typing goes on from ${place} of a reply the page had not taken over yet`, async ({
    page,
    context,
  }) => {
    await saveAsTeammate(context, "Thanks for asking.");
    const scripts = await holdRequest(page, /\/_next\/static\/.*\.js/, "GET");
    await page.goto(unanswered, { waitUntil: "commit" });
    for (const key of keys) await field(page).press(key);

    scripts.release();
    await hydrated(field(page));
    await hydrated(composer(page).getByRole("button", { name: "Copy" }));
    await page.keyboard.type("Sure.");

    await expect(field(page)).toHaveValue(continued);
  });
}

test("a discarded reply stays gone when the list is sorted", async ({
  page,
}) => {
  await page.goto(unanswered);
  const saved = savedReply(page);
  await (await hydrated(field(page))).pressSequentially(MINE);
  await field(page).blur();
  await saved;
  await composer(page).getByRole("button", { name: "Discard" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Discard" })
    .click();
  await expect(field(page)).toHaveValue("");
  const sorted = await holdRequest(page, /\/reviews\?.*sort=lowest/, "GET");

  await page.getByRole("combobox", { name: "Sort reviews" }).click();
  await page.getByRole("option", { name: "Lowest first" }).click();
  await expect(composer(page)).toBeHidden();
  sorted.release();

  await expect(composer(page)).toBeVisible();
  await expect(field(page)).toHaveValue("");
});

test("a reload sends the newest text beside a save that is still running", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (input, init) => {
      if (init?.method === "PATCH") {
        const sent = sessionStorage.getItem("sent") ?? "";
        sessionStorage.setItem("sent", `${sent}${String(init.body)}\n`);
        return new Promise<Response>(() => undefined);
      }
      return send(input, init);
    };
  });
  await page.goto(unanswered);
  await (await hydrated(field(page))).fill("One");
  await field(page).blur();
  const sentBodies = () =>
    page.evaluate(() => sessionStorage.getItem("sent") ?? "");
  await expect.poll(sentBodies).toContain("One");
  await field(page).fill("One and more");

  await page.reload();

  const bodies = (await sentBodies()).trim().split("\n");
  expect(bodies.map((body): unknown => JSON.parse(body))).toEqual([
    { text: "One", shownText: "" },
    { text: "One and more", shownText: "One" },
  ]);
});

test("keeps an unsaved text when the reply closes during an AI draft", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_metadata_ai: "1" });
  await page.goto(unanswered);
  await page.route(/\/reply$/, (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({ status: 500, json: {} })
      : route.fallback(),
  );
  const draft = await holdRequest(page, /\/reply\/draft$/, "POST", (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await (await hydrated(field(page))).fill(MINE);
  const refused = page.waitForResponse(
    (response) => response.request().method() === "PATCH",
  );
  await field(page).blur();
  await refused;
  const asked = page.waitForRequest(/\/reply\/draft$/);
  await composer(page).getByRole("button", { name: "Draft with AI" }).click();
  await asked;

  await composer(page).getByRole("button", { name: "Close" }).click();
  await expect(composer(page)).toHaveCount(0);
  draft.release();
  await reopen(page);

  await expect(field(page)).toHaveValue(MINE);
});

test("keeps a reply that is too long to save and says so", async ({ page }) => {
  const long = "a".repeat(351);
  await page.goto(playReview);
  await (await hydrated(field(page))).fill(long);

  await composer(page).getByRole("button", { name: "Close" }).click();

  await expect(
    page.getByText(
      "The reply is too long for Google Play, so it was not saved. Open it again to shorten it.",
    ),
  ).toBeVisible();
  await page
    .getByRole("article")
    .filter({ hasText: "Zu viel Werbung." })
    .getByRole("button", { name: /^(Edit reply|Reply)/ })
    .click();
  await expect(field(page)).toHaveValue(long);
});

test("keeps the text when the save fails while the reply closes", async ({
  page,
}) => {
  await page.goto(unanswered);
  await (await hydrated(field(page))).fill(MINE);
  await page.route("**/reply", (route) => route.abort());

  await composer(page).getByRole("button", { name: "Close" }).click();

  await expect(page.getByText("Could not save the reply")).toBeVisible();
  await page.unroute("**/reply");
  await page
    .getByRole("article")
    .filter({ hasText: "Please add dark mode." })
    .getByRole("button", { name: /^Reply/ })
    .click();
  await expect(field(page)).toHaveValue(MINE);
  const saved = savedReply(page);
  await field(page).blur();
  await saved;
});

test("asks before it saves over a teammate's draft", async ({
  page,
  context,
}) => {
  await page.goto(unanswered);
  await hydrated(field(page));
  await saveAsTeammate(context, THEIRS);
  await field(page).fill(MINE);

  await field(page).blur();

  const dialog = changedDialog(page);
  await expect(dialog).toContainText("Nothing was saved.");
  await expect(dialog.getByRole("figure", { name: "Saved" })).toContainText(
    THEIRS,
  );
  await expect(dialog.getByRole("figure", { name: "Yours" })).toContainText(
    MINE,
  );
  const saved = savedReply(page);
  await dialog.getByRole("button", { name: "Save mine" }).click();
  expect((await saved).request().postDataJSON()).toEqual({
    text: MINE,
    shownText: THEIRS,
  });
  await expect(field(page)).toHaveValue(MINE);
  await field(page).fill(`${MINE} Soon.`);
  const again = savedReply(page);
  await field(page).blur();
  expect((await again).request().postDataJSON()).toMatchObject({
    shownText: MINE,
  });
});

test("typing early after browser Back goes on from a teammate's newer draft", async ({
  page,
  context,
}) => {
  await page.goto(unanswered);
  await (await hydrated(field(page))).fill(MINE);
  const mine = savedReply(page);
  await field(page).blur();
  await mine;
  await page.goto(`${app}/changes`);
  await saveAsTeammate(context, THEIRS);
  const scripts = await holdRequest(page, /\/_next\/static\/.*\.js/, "GET");
  await page.goBack({ waitUntil: "commit" });
  await field(page).press("ControlOrMeta+End");
  await page.keyboard.type(" Soon.");
  await expect(field(page)).toHaveValue(`${THEIRS} Soon.`);

  scripts.release();
  await hydrated(field(page));
  const [answer] = await Promise.all([savedReply(page), field(page).blur()]);

  expect(answer.request().postDataJSON()).toEqual({
    text: `${THEIRS} Soon.`,
    shownText: THEIRS,
  });
});

test("takes the teammate's draft instead and saves nothing", async ({
  page,
  context,
}) => {
  await page.goto(unanswered);
  await hydrated(field(page));
  await saveAsTeammate(context, THEIRS);
  await field(page).fill(MINE);
  await field(page).blur();
  await expect(changedDialog(page)).toBeVisible();

  await changedDialog(page)
    .getByRole("button", { name: "Use the saved text" })
    .click();

  await expect(field(page)).toHaveValue(THEIRS);
  await page.reload();
  await expect(field(page)).toHaveValue(THEIRS);
});

test("asks before it marks a reply the page did not show", async ({
  page,
  context,
}) => {
  await page.goto(`${list}?reply=rep-2`);
  await hydrated(field(page));
  const mine = await field(page).inputValue();
  const other = await context.newPage();
  await other.goto(`${list}?reply=rep-2`);
  await (await hydrated(field(other))).fill(THEIRS);
  const theirs = savedReply(other);
  await field(other).blur();
  await theirs;

  await composer(page).getByRole("button", { name: "Mark as replied" }).click();

  await expect(changedDialog(page)).toBeVisible();
  const saved = savedReply(page);
  await changedDialog(page).getByRole("button", { name: "Save mine" }).click();
  expect((await saved).request().postDataJSON()).toEqual({
    text: mine,
    replied: true,
    shownText: THEIRS,
  });
  await expect(
    composer(page).getByRole("button", { name: "Undo" }),
  ).toBeVisible();
});

test("a queue of saves starts each from the one before", async ({ page }) => {
  await page.goto(unanswered);
  await (await hydrated(field(page))).fill("One");
  const bodies: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") bodies.push(request.postDataJSON());
  });
  await field(page).blur();
  await field(page).fill("One and two");
  await field(page).blur();

  await expect
    .poll(() => bodies)
    .toEqual([
      { text: "One", shownText: "" },
      { text: "One and two", shownText: "One" },
    ]);
  await expect(changedDialog(page)).toHaveCount(0);
});

test("a reply reopened while it is being saved goes on from that save", async ({
  page,
}) => {
  await page.goto(unanswered);
  await (await hydrated(field(page))).fill("One");
  const held = await holdRequest(page, /\/reply$/, "PATCH");
  await composer(page).getByRole("button", { name: "Close" }).click();
  await reopen(page);
  await expect(field(page)).toHaveValue("One");
  await field(page).fill("One and more");
  await composer(page).getByRole("button", { name: "Close" }).click();
  const saved = page.waitForResponse(
    (response) =>
      response.request().postData()?.includes("One and more") === true,
  );
  held.release();

  expect((await saved).request().postDataJSON()).toEqual({
    text: "One and more",
    shownText: "One",
  });
  expect((await saved).status()).toBe(200);
  await reopen(page);
  await expect(field(page)).toHaveValue("One and more");
});

test("saves yours over another draft with a variable still in it", async ({
  page,
  context,
}) => {
  await page.goto(unanswered);
  await hydrated(field(page));
  await saveAsTeammate(context, THEIRS);
  await field(page).fill("Hi {author}, soon.");
  await field(page).blur();
  const saved = savedReply(page);

  await changedDialog(page).getByRole("button", { name: "Save mine" }).click();

  expect((await saved).request().postDataJSON()).toEqual({
    text: "Hi {author}, soon.",
    shownText: THEIRS,
  });
});

test("asks again when the saved reply changed while it was asking", async ({
  page,
  context,
}) => {
  await page.goto(unanswered);
  await hydrated(field(page));
  await saveAsTeammate(context, THEIRS);
  await field(page).fill(MINE);
  await field(page).blur();
  await expect(changedDialog(page)).toContainText(THEIRS);
  await saveAsTeammate(context, "A third text.");

  await changedDialog(page).getByRole("button", { name: "Save mine" }).click();

  await expect(changedDialog(page)).toContainText("A third text.");
  await expect(changedDialog(page)).toContainText(MINE);
});

test("Escape keeps the typed text and asks again when the field is left", async ({
  page,
  context,
}) => {
  await page.goto(unanswered);
  await hydrated(field(page));
  await saveAsTeammate(context, THEIRS);
  await field(page).fill(MINE);
  await field(page).blur();
  await expect(changedDialog(page)).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(changedDialog(page)).toBeHidden();
  await expect(field(page)).toHaveValue(MINE);
  await expect(field(page)).toBeFocused();
  await field(page).blur();
  await expect(changedDialog(page)).toBeVisible();
});
