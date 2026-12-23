import type { Page } from "@playwright/test";
import type {
  ReviewReplyBulkMarkRequest,
  WorkspaceReviewList,
} from "@asobeast/shared";
import {
  APP_BULK_MARK_ID,
  APP_BULK_REPLIED_ID,
  BULK_MARK_WAITING,
  errorEnvelope,
} from "./fixtures.mts";
import { holdRequest } from "./held-request.mts";
import { activateTwiceInOneTask, hydrated } from "./hydrated.mts";
import { fulfillJson } from "./plan-helpers.mts";
import { expect, test } from "./session.mts";

test.describe.configure({ mode: "serial" });

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const REPLIED = /\/api\/backend\/apps\/[^/]+\/reviews\/replied$/;
const EVERY_APP = /\/api\/backend\/reviews\?/;
const FEW = `/apps/${APP_BULK_REPLIED_ID}/reviews`;
const MANY = `/apps/${APP_BULK_MARK_ID}/reviews`;

test.beforeEach(async ({ request }) => {
  for (const id of [APP_BULK_REPLIED_ID, APP_BULK_MARK_ID]) {
    await request.post(`${MOCK_API_URL}/__reset/review-replies/${id}`, {
      failOnStatusCode: true,
    });
  }
});

const bar = (page: Page) =>
  page.getByRole("group", { name: "Bulk review actions" });

const markButton = (page: Page) =>
  bar(page).getByRole("button", { name: "Mark as replied" });

const selectAll = (page: Page) =>
  page.getByRole("checkbox", { name: "Select all shown" });

const box = (page: Page, author: string) =>
  page.getByRole("checkbox", { name: new RegExp(`^Select the .*${author}`) });

const boxes = (page: Page) =>
  page.getByRole("checkbox", { name: /^Select the / });

const articleOf = (page: Page, text: string) =>
  page.getByRole("article").filter({ hasText: text });

const tab = (page: Page, name: RegExp) =>
  page
    .getByRole("tablist", { name: "Reply status" })
    .getByRole("tab", { name });

const undo = (page: Page) => page.getByRole("button", { name: "Undo" });

async function open(page: Page, path: string) {
  await page.goto(path);
  await hydrated(selectAll(page));
}

function recordMarks(page: Page) {
  const sent: ReviewReplyBulkMarkRequest[] = [];
  page.on("request", (request) => {
    if (REPLIED.test(request.url())) sent.push(request.postDataJSON());
  });
  return sent;
}

test("marks the selected reviews in one request and Undo takes the mark off", async ({
  page,
}) => {
  const sent = recordMarks(page);
  await open(page, FEW);
  await expect(bar(page)).toHaveCount(0);

  await box(page, "Casey").check();
  await box(page, "Jordan").check();
  await expect(bar(page).getByText("2 selected")).toBeVisible();
  await expect(selectAll(page)).toHaveAttribute("aria-checked", "mixed");
  await markButton(page).click();

  await expect(page.getByText("Marked 2 reviews as replied")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  const jordan = articleOf(page, "Crashes often");
  await expect(jordan.getByText("Marked replied")).toBeVisible();
  await expect(tab(page, /Replied/)).toContainText("4");
  await expect(tab(page, /Draft/)).toContainText("0");

  await undo(page).click();

  await expect(jordan.getByText("Draft saved")).toBeVisible();
  await expect(
    articleOf(page, "Love the focus timer").getByText("Needs reply"),
  ).toBeVisible();
  await expect(tab(page, /Draft/)).toContainText("1");
  await jordan.getByRole("button", { name: /^Edit reply to/ }).click();
  await expect(page.getByRole("textbox", { name: "Reply text" })).toHaveValue(
    /^Sorry about the crash, Jordan/,
  );
  expect(sent).toEqual([
    { reviewIds: ["rep-1", "rep-2"], replied: true },
    { reviewIds: ["rep-1", "rep-2"], replied: false },
  ]);
});

test("reviews that already have a reply are counted and Undo leaves them", async ({
  page,
}) => {
  const sent = recordMarks(page);
  await open(page, FEW);

  await selectAll(page).check();
  await expect(bar(page).getByText("6 selected")).toBeVisible();
  await markButton(page).click();

  await expect(page.getByText("Marked 4 reviews as replied")).toBeVisible();
  await expect(page.getByText("2 already had a reply")).toBeVisible();
  await undo(page).click();

  await expect(tab(page, /Needs reply/)).toContainText("3");
  await expect(tab(page, /Replied/)).toContainText("2");
  expect(sent[1]).toEqual({
    reviewIds: ["rep-1", "rep-2", "rep-3", "rep-5"],
    replied: false,
  });
});

test("a selection of answered reviews says so and offers no Undo", async ({
  page,
}) => {
  await open(page, `${FEW}?replyState=replied`);

  await box(page, "Sam").check();
  await markButton(page).click();

  await expect(
    page.getByText("The selected review already has a reply"),
  ).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
});

test("a filter, the order or a search clears the selection for good", async ({
  page,
}) => {
  await open(page, FEW);

  await box(page, "Casey").check();
  await page
    .getByRole("textbox", { name: "Search reviews" })
    .fill("Crashes often");
  await expect(boxes(page)).toHaveCount(1);
  await expect(bar(page)).toHaveCount(0);
  await selectAll(page).check();
  await expect(bar(page).getByText("1 selected")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(boxes(page)).toHaveCount(6);
  await expect(bar(page)).toHaveCount(0);

  await box(page, "Casey").check();
  await tab(page, /Needs reply/).click();
  await expect(boxes(page)).toHaveCount(3);
  await expect(bar(page)).toHaveCount(0);
  await tab(page, /All/).click();
  await expect(boxes(page)).toHaveCount(6);
  await expect(box(page, "Casey")).not.toBeChecked();
});

test("select all covers the two hundred reviews the page can load", async ({
  page,
}) => {
  const sent = recordMarks(page);
  await open(page, `${MANY}?replyState=needs_reply`);
  await expect(boxes(page)).toHaveCount(50);

  await selectAll(page).check();
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(boxes(page)).toHaveCount(200);
  await expect(selectAll(page)).toHaveAttribute("aria-checked", "mixed");
  await expect(bar(page).getByText("50 selected")).toBeVisible();
  await selectAll(page).click();
  await expect(bar(page).getByText("200 selected")).toBeVisible();
  await markButton(page).click();

  await expect(page.getByText("Marked 200 reviews as replied")).toBeVisible();
  await expect(boxes(page)).toHaveCount(BULK_MARK_WAITING - 200);
  expect(sent[0].reviewIds).toHaveLength(200);
});

test("marking every waiting review loads the next ones and then the empty queue", async ({
  page,
}) => {
  await open(page, `${MANY}?replyState=needs_reply`);
  await expect(box(page, "Reader 1 ")).toBeVisible();

  await selectAll(page).focus();
  await page.keyboard.press("Space");
  await markButton(page).focus();
  await page.keyboard.press("Enter");

  await expect(box(page, "Reader 1 ")).toHaveCount(0);
  await expect(box(page, "Reader 51 ")).toBeVisible();
  await expect(boxes(page)).toHaveCount(50);
  await expect(selectAll(page)).toBeFocused();
  await expect(selectAll(page)).not.toBeChecked();

  await page.goto(`${FEW}?replyState=needs_reply`);
  await hydrated(selectAll(page));
  await selectAll(page).focus();
  await page.keyboard.press("Space");
  await markButton(page).focus();
  await page.keyboard.press("Enter");

  await expect(
    page.getByText("Nothing needs a reply", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName))
    .not.toBe("BODY");
});

test("says how many reviews are selected and falls silent after Clear", async ({
  page,
}) => {
  await open(page, FEW);
  const said = page.getByRole("status").filter({ hasText: /selected$/ });
  await expect(said).toHaveCount(0);

  await box(page, "Casey").check();
  await expect(said).toHaveText("1 selected");
  await box(page, "Jordan").check();
  await expect(said).toHaveText("2 selected");

  await bar(page).getByRole("button", { name: "Clear" }).click();
  await expect(said).toHaveCount(0);
});

test("Clear by keyboard returns to the first selected review", async ({
  page,
}) => {
  await open(page, FEW);
  await box(page, "Jordan").focus();
  await page.keyboard.press("Space");

  await bar(page).getByRole("button", { name: "Clear selection" }).focus();
  await page.keyboard.press("Enter");

  await expect(bar(page)).toHaveCount(0);
  await expect(box(page, "Jordan")).toBeFocused();
  await expect(box(page, "Jordan")).not.toBeChecked();
});

test("a failed mark keeps the selection and a second press works", async ({
  page,
}) => {
  await page.route(
    REPLIED,
    (route) =>
      route.fulfill(
        fulfillJson(500, errorEnvelope(500, "/replied", "The mark failed")),
      ),
    { times: 1 },
  );
  await open(page, FEW);
  await box(page, "Casey").check();

  await markButton(page).click();
  await expect(page.getByText("The mark failed")).toBeVisible();
  await expect(box(page, "Casey")).toBeChecked();
  await markButton(page).click();

  await expect(page.getByText("Marked 1 review as replied")).toBeVisible();
});

test("a failed Undo can be tried again", async ({ page }) => {
  await open(page, FEW);
  await box(page, "Casey").check();
  await markButton(page).click();
  await expect(undo(page)).toBeVisible();
  await page.route(
    REPLIED,
    (route) =>
      route.fulfill(
        fulfillJson(500, errorEnvelope(500, "/replied", "The undo failed")),
      ),
    { times: 1 },
  );

  await undo(page).click();
  await expect(page.getByText("The undo failed")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();

  await expect(
    articleOf(page, "Love the focus timer").getByText("Needs reply"),
  ).toBeVisible();
});

test("two presses in one task send one mark", async ({ page }) => {
  const sent = recordMarks(page);
  await open(page, FEW);
  await box(page, "Casey").check();

  await activateTwiceInOneTask(markButton(page));

  await expect(page.getByText("Marked 1 review as replied")).toBeVisible();
  expect(sent).toHaveLength(1);
});

test("a tick made while the mark runs stays, and Undo works beside a second mark", async ({
  page,
}) => {
  await open(page, FEW);
  await box(page, "Casey").check();
  const first = await holdRequest(page, REPLIED, "POST");
  await markButton(page).click();
  await box(page, "Robin").check();
  first.release();

  await expect(page.getByText("Marked 1 review as replied")).toBeVisible();
  await expect(bar(page).getByText("1 selected")).toBeVisible();
  await expect(box(page, "Robin")).toBeChecked();
  await page.unroute(REPLIED);

  let releaseMark = () => {};
  const held = new Promise<void>((resolve) => {
    releaseMark = resolve;
  });
  await page.route(REPLIED, async (route) => {
    if (route.request().postDataJSON().replied) await held;
    await route.continue();
  });
  await markButton(page).click();
  await undo(page).click();
  await expect(
    articleOf(page, "Love the focus timer").getByText("Needs reply"),
  ).toBeVisible();
  releaseMark();

  await expect(
    articleOf(page, "Fine").getByText("Marked replied"),
  ).toBeVisible();
  await expect(
    articleOf(page, "Love the focus timer").getByText("Needs reply"),
  ).toBeVisible();
});

test("an open reply keeps its text and its place through a bulk mark", async ({
  page,
}) => {
  const order: string[] = [];
  page.on("request", (request) => {
    if (REPLIED.test(request.url())) order.push("mark sent");
  });
  await page.route(/\/reviews\/rep-3\/reply$/, async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    order.push("text saved");
    await route.fulfill({ response });
  });
  await open(page, `${FEW}?replyState=needs_reply&reply=rep-3`);
  const text = page.getByRole("textbox", { name: "Reply text" });
  await text.fill("Dark mode ships next month.");

  await box(page, "Anonymous").check();
  await box(page, "Casey").check();
  await markButton(page).click();

  await expect(page.getByText("Marked 2 reviews as replied")).toBeVisible();
  expect(order).toEqual(["text saved", "mark sent"]);
  await expect(text).toHaveValue("Dark mode ships next month.");
  await expect(
    articleOf(page, "Please add dark mode.").getByText("Marked replied"),
  ).toBeVisible();
  await expect(tab(page, /Draft/)).toContainText("1");
  await page.reload();
  await expect(tab(page, /Replied/)).toContainText("4");
});

test("a mark waits for a running Undo of the same review", async ({ page }) => {
  const order: string[] = [];
  await open(page, `${FEW}?reply=rep-3`);
  await box(page, "Casey").check();
  await markButton(page).click();
  await page.route(REPLIED, async (route) => {
    const { replied } = route.request().postDataJSON();
    if (replied) {
      order.push("mark sent");
      return route.continue();
    }
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    order.push("undo answered");
    await route.fulfill({ response });
  });
  await undo(page).click();

  await box(page, "Casey").check();
  await markButton(page).click();

  await expect.poll(() => order.length).toBe(2);
  expect(order).toEqual(["undo answered", "mark sent"]);
  await expect(undo(page)).toBeVisible();
  await expect(
    articleOf(page, "Love the focus timer").getByText("Marked replied"),
  ).toBeVisible();
});

test("a reply typed while a mark runs is saved after it", async ({ page }) => {
  const order: string[] = [];
  await page.route(REPLIED, async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    order.push("mark answered");
    await route.fulfill({ response });
  });
  page.on("request", (request) => {
    if (/\/reviews\/rep-3\/reply$/.test(request.url())) order.push("text sent");
  });
  await open(page, `${FEW}?reply=rep-3`);
  await box(page, "Anonymous").check();
  await markButton(page).click();
  const text = page.getByRole("textbox", { name: "Reply text" });
  await text.fill("Dark mode ships next month.");
  await text.blur();

  await expect.poll(() => order.length, { timeout: 8_000 }).toBe(2);
  expect(order).toEqual(["mark answered", "text sent"]);
  await expect(
    articleOf(page, "Please add dark mode.").getByText("Marked replied"),
  ).toBeVisible();
  await expect(text).toHaveValue("Dark mode ships next month.");
});

test("Undo after the filter changed puts the counts right", async ({
  page,
}) => {
  await open(page, `${FEW}?replyState=needs_reply`);
  await box(page, "Casey").check();
  await markButton(page).click();
  await expect(box(page, "Casey")).toHaveCount(0);
  await tab(page, /Draft/).click();
  await expect(boxes(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^Edit reply to/ }).click();

  await undo(page).click();

  await expect(tab(page, /Needs reply/)).toContainText("3");
  await expect(tab(page, /Replied/)).toContainText("2");
});

async function openEveryApp(page: Page) {
  await page
    .locator('[data-slot="sidebar"]')
    .getByRole("link", { name: "Reviews", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/reviews$/);
  const rows = page.getByRole("main").getByRole("article");
  await expect(rows).not.toHaveCount(0);
  await page.route(EVERY_APP, async (route) => {
    const response = await route.fetch();
    const list = (await response.json()) as WorkspaceReviewList;
    const undone = { ...list.reviews[0], id: "undone", text: "Waiting again." };
    await route.fulfill({
      response,
      json: { ...list, reviews: [undone, ...list.reviews.slice(0, 3)] },
    });
  });
  return rows;
}

test("Undo pressed on the Reviews page brings the reviews back there", async ({
  page,
}) => {
  await open(page, FEW);
  await box(page, "Casey").check();
  await markButton(page).click();
  await expect(undo(page)).toBeVisible();
  await openEveryApp(page);

  await undo(page).click();

  await expect(page.getByText("Waiting again.")).toBeVisible();
});

test("Undo beside an open reply brings the reviews back once it closes", async ({
  page,
}) => {
  await open(page, FEW);
  await box(page, "Casey").check();
  await markButton(page).click();
  await expect(undo(page)).toBeVisible();
  const rows = await openEveryApp(page);
  await rows
    .first()
    .getByRole("button", { name: /^Reply/ })
    .click();
  const composer = page.getByRole("region", { name: "Reply to review" });
  await composer.getByRole("textbox", { name: "Reply text" }).fill("Typing");

  await undo(page).click();

  await expect(composer.getByRole("textbox")).toHaveValue("Typing");
  await expect(page.getByText("Waiting again.")).toHaveCount(0);
  await composer.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Waiting again.")).toBeVisible();
});

test("the bar stays inside a phone screen while the list scrolls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await open(page, MANY);

  await box(page, "Reader 4 ").check();

  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  await box(page, "Reader 20 ").scrollIntoViewIfNeeded();
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  const [mark, clear] = await Promise.all([
    markButton(page).boundingBox(),
    bar(page).getByRole("button", { name: "Clear selection" }).boundingBox(),
  ]);
  expect(clear?.y).toBe(mark?.y);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBe(0);
});

test("the queue of every app has no checkboxes", async ({ page }) => {
  await page.goto("/reviews");

  await expect(page.getByRole("article").first()).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

for (const width of [320, 375, 768]) {
  test(`at ${width} px the Undo message leaves the bar in reach`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await open(page, MANY);
    await box(page, "Reader 4 ").check();
    await markButton(page).click();
    await expect(undo(page)).toBeVisible();

    await box(page, "Reader 5 ").check();

    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => {
        const [message, actions] = await Promise.all([
          page.locator("[data-sonner-toast]").boundingBox(),
          bar(page).boundingBox(),
        ]);
        return message && actions
          ? message.y + message.height <= actions.y
          : null;
      })
      .toBe(true);
  });
}
