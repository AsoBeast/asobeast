import type { Locator, Page } from "@playwright/test";
import type { CreateReviewReplyTemplateRequest } from "@asobeast/shared";
import { expectFitsViewport, settleAnimations } from "./dialog.mts";
import {
  expectFocusKeptWhileHeld,
  holdRequest,
  pressFromKeyboard,
} from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import {
  REPLY_TEMPLATES_COOKIE,
  TEMPLATES_APP,
  TEMPLATES_APP_NAME,
  TEMPLATES_PLAY_APP,
  TEMPLATES_PLAY_APP_NAME,
} from "./reply-templates.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import { seedViewer } from "./viewer.mts";

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const THANKS_FOR = (author: string, app: string) =>
  `Thank you, ${author}! We are glad you like ${app}.`;

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ request }) => {
  for (const id of [TEMPLATES_APP, TEMPLATES_PLAY_APP]) {
    await request.post(`${MOCK_API_URL}/__reset/review-replies/${id}`, {
      failOnStatusCode: true,
    });
  }
});

async function openReply(
  page: Page,
  app: string,
  review: string,
): Promise<void> {
  await page.goto(`/apps/${app}/reviews?reply=${review}`);
  await hydrated(field(page));
}

const composer = (page: Page) =>
  page.getByRole("region", { name: "Reply to review" });

const field = (page: Page) =>
  composer(page).getByRole("textbox", { name: "Reply text" });

const templates = (page: Page) =>
  composer(page).getByRole("button", { name: "Templates" });

const item = (page: Page, name: string) =>
  page.getByRole("menuitem", { name: new RegExp(`^${name}`) });

async function choose(page: Page, name: string): Promise<void> {
  await templates(page).click();
  await item(page, name).click();
}

const selectedText = (textarea: Locator) =>
  textarea.evaluate((element: HTMLTextAreaElement) =>
    element.value.slice(element.selectionStart, element.selectionEnd),
  );

function savesOf(page: Page): string[] {
  const saves: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") saves.push(request.url());
  });
  return saves;
}

async function fillsAnEmptyField(page: Page): Promise<void> {
  const filled = THANKS_FOR("Jordan", TEMPLATES_APP_NAME);

  await choose(page, "Thanks");

  await expect(field(page)).toHaveValue(filled);
  await expect(field(page)).toBeFocused();
  await expect(
    composer(page).getByText(`${filled.length} / 2000`),
  ).toBeVisible();
  const [save] = await Promise.all([
    page.waitForRequest((request) => request.method() === "PATCH"),
    field(page).blur(),
  ]);
  expect(save.postDataJSON()).toEqual({ text: filled });
}

test("fills an empty field from a template", async ({ page }) => {
  await openReply(page, TEMPLATES_APP, "tpl-1");

  await fillsAnEmptyField(page);
});

test("fits the menu on a phone and fills from it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openReply(page, TEMPLATES_APP, "tpl-1");

  await templates(page).click();
  const menu = page.getByRole("menu");
  await settleAnimations(menu);
  await expectFitsViewport(page, menu);
  await page.keyboard.press("Escape");
  await expect(templates(page)).toBeFocused();

  await fillsAnEmptyField(page);
});

test("leaves {author} for a reviewer without a name", async ({ page }) => {
  await openReply(page, TEMPLATES_PLAY_APP, "tpl-2");

  await choose(page, "Thanks");

  await expect(field(page)).toHaveValue(
    THANKS_FOR("{author}", TEMPLATES_PLAY_APP_NAME),
  );
  await expect(field(page)).toBeFocused();
  await expect.poll(() => selectedText(field(page))).toBe("{author}");
  const copy = composer(page).getByRole("button", { name: "Copy" });
  await expect(
    composer(page).getByText(/^Replace \{author\} with your own words\./),
  ).toBeVisible();
  await expect(copy).toBeDisabled();

  await page.keyboard.type("friend");

  await expect(field(page)).toHaveValue(
    THANKS_FOR("friend", TEMPLATES_PLAY_APP_NAME),
  );
  await expect(copy).toBeEnabled();
});

test("selects the variable that comes first in the text", async ({ page }) => {
  await openReply(page, TEMPLATES_PLAY_APP, "tpl-3");

  await choose(page, "Bug noted");

  await expect(
    composer(page).getByText(/^Replace \{author\} and \{version\}/),
  ).toBeVisible();
  await expect.poll(() => selectedText(field(page))).toBe("{author}");
});

test("asks before it replaces text", async ({ page }) => {
  await openReply(page, TEMPLATES_APP, "tpl-1");
  await field(page).fill("My own words");
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/reply")),
    field(page).blur(),
  ]);
  const saves = savesOf(page);
  const dialog = page.getByRole("alertdialog", { name: "Replace your text?" });

  for (const decline of [
    () => dialog.getByRole("button", { name: "Keep my text" }).click(),
    () => page.keyboard.press("Escape"),
  ]) {
    await choose(page, "Thanks");
    await expect(dialog).toContainText(
      "The template Thanks takes the place of the text in the field.",
    );
    await settleAnimations(dialog);
    await decline();
    await expect(dialog).toBeHidden();
    await expect(templates(page)).toBeFocused();
    await expect(field(page)).toHaveValue("My own words");
  }
  expect(saves).toHaveLength(0);

  await choose(page, "Thanks");
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(dialog).toBeHidden();
  await expect(field(page)).toHaveValue(
    THANKS_FOR("Jordan", TEMPLATES_APP_NAME),
  );
  await expect(field(page)).toBeFocused();
});

test("does not ask when the text is already the template", async ({ page }) => {
  await openReply(page, TEMPLATES_APP, "tpl-1");
  await choose(page, "Thanks");
  await expect(field(page)).toBeFocused();

  await choose(page, "Thanks");

  await expect(field(page)).toBeFocused();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(field(page)).toHaveValue(
    THANKS_FOR("Jordan", TEMPLATES_APP_NAME),
  );
});

test("lists only the templates for the store", async ({ page }) => {
  await openReply(page, TEMPLATES_APP, "tpl-1");
  await templates(page).click();
  await expect(item(page, "Thanks")).toBeVisible();
  await expect(item(page, "Bug noted")).toHaveCount(0);

  await openReply(page, TEMPLATES_PLAY_APP, "tpl-1");
  await templates(page).click();
  await expect(item(page, "Thanks")).toBeVisible();
  await expect(item(page, "Bug noted")).toBeVisible();
});

test("works with the keyboard alone", async ({ page, browserName }) => {
  await Promise.all([
    page.waitForResponse(/\/api\/backend\/review-reply-templates$/),
    openReply(page, TEMPLATES_PLAY_APP, "tpl-2"),
  ]);
  await expect(field(page)).toBeFocused();

  await page.keyboard.press(
    browserName === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab",
  );
  await expect(templates(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(item(page, "Bug noted")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item(page, "Thanks")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field(page)).toBeFocused();
  await expect.poll(() => selectedText(field(page))).toBe("{author}");
  await page.keyboard.type("friend");

  await expect(field(page)).toHaveValue(
    THANKS_FOR("friend", TEMPLATES_PLAY_APP_NAME),
  );
});

test("counts the filled text against the store's limit", async ({ page }) => {
  const long: CreateReviewReplyTemplateRequest = {
    name: "Long one",
    text: `${"a".repeat(325)} {app}`,
  };
  await page.request.post(`${MOCK_API_URL}/review-reply-templates`, {
    data: long,
    failOnStatusCode: true,
  });
  await openReply(page, TEMPLATES_PLAY_APP, "tpl-1");

  await choose(page, "Long one");

  const length = 326 + TEMPLATES_PLAY_APP_NAME.length;
  expect(length).toBeGreaterThan(350);
  await expect(composer(page).getByText(`${length} / 350`)).toBeVisible();
  await expect(
    composer(page).getByText("Google Play allows at most 350 characters"),
  ).toBeVisible();
  await expect(
    composer(page).getByRole("button", { name: "Copy" }),
  ).toBeDisabled();
});

test("says so when templates cannot be read, and Retry brings them", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [REPLY_TEMPLATES_COOKIE]: "failing" });
  await openReply(page, TEMPLATES_APP, "tpl-1");

  await expect(
    composer(page).getByText("Templates could not be loaded."),
  ).toBeVisible();
  await expect(templates(page)).toHaveCount(0);
  await expect(field(page)).toBeEditable();

  await seedCookies(context, { [REPLY_TEMPLATES_COOKIE]: "default" });
  await pressFromKeyboard(
    composer(page).getByRole("button", { name: "Retry" }),
  );
  await expect(templates(page)).toBeFocused();
  await templates(page).click();
  await expect(item(page, "Thanks")).toBeVisible();
});

test("a read that fails under the open menu leaves focus in the field", async ({
  page,
}) => {
  const held = await holdRequest(
    page,
    /\/api\/backend\/review-reply-templates$/,
    "GET",
    (route) => route.fulfill({ status: 500, body: "{}" }),
  );
  await openReply(page, TEMPLATES_APP, "tpl-1");
  await templates(page).click();
  await expect(
    page.getByRole("menu").getByText("Loading templates…"),
  ).toBeVisible();

  held.release();

  await expect(
    composer(page).getByText("Templates could not be loaded."),
  ).toBeVisible();
  await expect(field(page)).toBeFocused();
});

test("says where to add templates to the owner", async ({ page, context }) => {
  await seedCookies(context, { [REPLY_TEMPLATES_COOKIE]: "empty" });
  await openReply(page, TEMPLATES_APP, "tpl-1");

  await templates(page).click();

  const menu = page.getByRole("menu");
  await expect(menu).toContainText("No templates for this store yet");
  await expect(menu).toHaveAccessibleDescription(
    "No templates for this store yet",
  );
  await item(page, "Manage templates").click();
  await expect(page).toHaveURL(/\/settings#reply-templates$/);
});

test("says who adds templates to a member", async ({ page, context }) => {
  await seedViewer(context, "member");
  await seedCookies(context, { [REPLY_TEMPLATES_COOKIE]: "empty" });
  await openReply(page, TEMPLATES_APP, "tpl-1");

  await templates(page).click();

  const menu = page.getByRole("menu");
  await expect(menu).toContainText(
    "No templates yet. The workspace owner can add them in Settings.",
  );
  await expect(page.getByRole("menuitem")).toHaveCount(0);
});

test("is there without an AI key and with one", async ({ page, context }) => {
  await openReply(page, TEMPLATES_APP, "tpl-1");
  await expect(templates(page)).toBeVisible();
  await expect(
    composer(page).getByRole("button", { name: "Draft with AI" }),
  ).toHaveCount(0);

  await seedCookies(context, { e2e_metadata_ai: "1" });
  await page.reload();
  await expect(
    composer(page).getByRole("button", { name: "Draft with AI" }),
  ).toBeVisible();
  await expect(templates(page)).toBeVisible();
});

test("waits with its focus while the reply is marked", async ({ page }) => {
  await openReply(page, TEMPLATES_APP, "tpl-1");
  const held = await holdRequest(page, /\/reply$/, "PATCH");
  await composer(page).getByRole("button", { name: "Mark as replied" }).click();

  await expect(templates(page)).toHaveAttribute("aria-disabled", "true");

  await pressFromKeyboard(templates(page));

  await expect(page.getByRole("menu")).toHaveCount(0);
  await expectFocusKeptWhileHeld(templates(page), held);
  await page.keyboard.press("Enter");
  await expect(item(page, "Thanks")).toBeVisible();
});

test("replaces typed text while that text is still being saved", async ({
  page,
}) => {
  await openReply(page, TEMPLATES_APP, "tpl-1");
  const held = await holdRequest(page, /\/reply$/, "PATCH");
  await field(page).fill("My own words");

  await choose(page, "Thanks");
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Replace" })
    .click();
  await expect(field(page)).toBeFocused();
  held.release();
  await expect(
    composer(page).getByRole("button", { name: "Copy" }),
  ).toBeEnabled();
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.request().postData()?.includes("Thank you") === true,
    ),
    field(page).blur(),
  ]);
  await page.reload();

  await expect(field(page)).toHaveValue(
    THANKS_FOR("Jordan", TEMPLATES_APP_NAME),
  );
});
