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
import { SETUP_SESSION_COOKIE } from "./setup-session.mts";
import { seedViewer } from "./viewer.mts";

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const THANKS_FOR = (author: string, app: string) =>
  `Thank you, ${author}! We are glad you like ${app}.`;

test.describe.configure({ mode: "default" });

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
  expect(save.postDataJSON()).toEqual({ text: filled, shownText: "" });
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
  await openReply(page, TEMPLATES_PLAY_APP, "tpl-2");
  await expect(field(page)).toBeFocused();

  await page.keyboard.press(
    browserName === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab",
  );
  await expect(templates(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(item(page, "Bug noted")).toBeVisible();
  await page.keyboard.press("Escape");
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
    "No templates for this store yet. The workspace owner can add them in Settings.",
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

const SETTINGS_PAGE = "/settings#reply-templates";

const panel = (page: Page) =>
  page.getByRole("region", { name: "Reply templates" });

const addTemplate = (page: Page) =>
  panel(page).getByRole("button", { name: "Add template" });

const form = (page: Page) => page.getByRole("dialog");

const save = (page: Page) =>
  form(page).getByRole("button", { name: "Save template" });

async function openSettings(page: Page): Promise<void> {
  await page.goto(SETTINGS_PAGE);
  await hydrated(addTemplate(page));
}

async function managesATemplate(page: Page): Promise<void> {
  await openReply(page, TEMPLATES_APP, "tpl-1");
  await templates(page).click();
  await item(page, "Manage templates").click();
  await expect(panel(page).getByText("2 templates")).toBeVisible();

  await addTemplate(page).click();
  await settleAnimations(form(page));
  await expectFitsViewport(page, form(page));
  await expect(save(page)).toBeDisabled();
  await form(page).getByLabel("Name").fill("  Sorry  ");
  await expect(save(page)).toBeDisabled();
  await form(page).getByLabel("Text").fill("Sorry, {author}.");
  await expect(form(page).getByText("16 / 2000")).toBeVisible();
  await form(page).getByRole("combobox", { name: "Store" }).click();
  await page.getByRole("option", { name: "App Store" }).click();
  await save(page).click();

  await expect(form(page)).toBeHidden();
  await expect(addTemplate(page)).toBeFocused();
  const row = panel(page).getByRole("listitem").filter({ hasText: "Sorry" });
  await expect(row).toContainText("App Store");
  await expect(row).toContainText("Sorry, {author}.");
  await expect(panel(page).getByText("3 templates")).toBeVisible();

  const edit = panel(page).getByRole("button", { name: "Edit Sorry" });
  await edit.click();
  await expect(form(page).getByLabel("Name")).toHaveValue("Sorry");
  await expect(form(page).getByRole("combobox", { name: "Store" })).toHaveText(
    "App Store",
  );
  await form(page).getByLabel("Name").fill("Apology");
  await save(page).click();
  await expect(form(page)).toBeHidden();
  await expect(
    panel(page).getByRole("button", { name: "Edit Apology" }),
  ).toBeFocused();

  await page.goBack();
  await templates(page).click();
  await expect(item(page, "Apology")).toBeVisible();
  await expect(item(page, "Sorry")).toHaveCount(0);
  await item(page, "Manage templates").click();

  await panel(page).getByRole("button", { name: "Delete Apology" }).click();
  const question = page.getByRole("alertdialog", { name: "Delete Apology?" });
  await expect(question).toContainText(
    "Replies already written keep their text.",
  );
  await question.getByRole("button", { name: "Keep it" }).click();
  await expect(question).toBeHidden();
  await panel(page).getByRole("button", { name: "Delete Apology" }).click();
  await question.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(question).toBeHidden();
  await expect(panel(page).getByText("Apology")).toHaveCount(0);
  await expect(panel(page).getByText("2 templates")).toBeVisible();

  await page.goBack();
  await templates(page).click();
  await expect(item(page, "Thanks")).toBeVisible();
  await expect(item(page, "Apology")).toHaveCount(0);
}

test("the owner adds, edits and deletes a template", async ({ page }) => {
  await managesATemplate(page);
});

test("the owner manages templates on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });

  await managesATemplate(page);
});

test("starts from an example", async ({ page, context }) => {
  await seedCookies(context, { [REPLY_TEMPLATES_COOKIE]: "empty" });
  await openSettings(page);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") sent.push(request.url());
  });
  await expect(panel(page)).toContainText(
    "Start from an example or write your own.",
  );
  for (const name of ["Thanks", "Bug noted", "Billing help"]) {
    await expect(
      panel(page).getByRole("button", { name, exact: true }),
    ).toBeVisible();
  }

  await panel(page)
    .getByRole("button", { name: "Fixed since your version" })
    .click();

  await expect(form(page).getByLabel("Name")).toHaveValue(
    "Fixed since your version",
  );
  await expect(form(page).getByLabel("Text")).toHaveValue(
    /^Hi \{author\}, thank you for your patience\./,
  );
  await expect(form(page).getByRole("combobox", { name: "Store" })).toHaveText(
    "Both stores",
  );
  expect(sent.filter((url) => url.includes("templates"))).toHaveLength(0);

  await save(page).click();

  await expect(form(page)).toBeHidden();
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
  await expect(
    panel(page).getByText("1 template", { exact: true }),
  ).toBeVisible();
  await expect(addTemplate(page)).toBeFocused();
});

test("keeps the form open on a name in use", async ({ page }) => {
  await openSettings(page);
  await addTemplate(page).click();
  await form(page).getByLabel("Name").fill("Thanks");
  await form(page).getByLabel("Text").fill("Many thanks.");

  await pressFromKeyboard(save(page));

  await expect(form(page).getByRole("alert")).toHaveText(
    "A template with that name already exists",
  );
  await expect(form(page).getByLabel("Text")).toHaveValue("Many thanks.");
  await expect(save(page)).toBeFocused();
  const name = form(page).getByLabel("Name");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription(
    "A template with that name already exists",
  );
  await name.fill("Many thanks");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await expect(form(page).getByRole("alert")).toHaveCount(0);
  await save(page).click();
  await expect(form(page)).toBeHidden();
});

test("a save that lands after its form was closed leaves the next form open", async ({
  page,
}) => {
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  await page.route(
    "**/review-reply-templates/template-thanks",
    async (route) => {
      await released;
      return route.fallback();
    },
  );
  await openSettings(page);
  await panel(page).getByRole("button", { name: "Edit Thanks" }).click();
  await form(page).getByLabel("Text").fill("First words");
  await save(page).click();
  await page.keyboard.press("Escape");
  await expect(form(page)).toBeHidden();
  await panel(page).getByRole("button", { name: "Edit Bug noted" }).click();
  await form(page).getByLabel("Text").fill("Second words");

  release();

  await expect(page.getByText("Template saved")).toBeVisible();
  await expect(page.locator("#reply-templates")).toContainText("First words");
  await expect(form(page).getByLabel("Text")).toHaveValue("Second words");
});

test("saves only what was changed, so another edit is kept", async ({
  page,
}) => {
  await openSettings(page);
  await panel(page).getByRole("button", { name: "Edit Thanks" }).click();
  const saved = page.waitForRequest((request) => request.method() === "PATCH");
  await form(page).getByRole("combobox", { name: "Store" }).click();
  await page.getByRole("option", { name: "App Store" }).click();

  await save(page).click();

  expect((await saved).postDataJSON()).toEqual({ store: "APP_STORE" });
  await expect(page.getByText("Template saved")).toBeVisible();
});

test("refuses a brace that belongs to no variable", async ({ page }) => {
  await openSettings(page);
  await panel(page).getByRole("button", { name: "Edit Thanks" }).click();

  await form(page).getByLabel("Text").fill("Hi ｛author｝");

  await expect(form(page)).toContainText(
    "Braces are only for variables. Write {author}, {app} or {version}.",
  );
  await expect(save(page)).toBeDisabled();
});

test("keeps the form open on an unknown variable", async ({ page }) => {
  await openSettings(page);
  await addTemplate(page).click();
  await form(page).getByLabel("Name").fill("Hello");
  const text = form(page).getByLabel("Text");
  await text.fill("Hi {name}");

  await expect(
    form(page).getByText(
      "{name} is not a variable. Use {author}, {app} or {version}.",
    ),
  ).toBeVisible();
  await expect(text).toHaveAttribute("aria-invalid", "true");
  await expect(text).toHaveAccessibleDescription(/\{name\} is not a variable/);
  await expect(save(page)).toBeDisabled();

  await text.fill("Hi {author}");
  await expect(save(page)).toBeEnabled();
});

test("warns about a text Google Play cannot take and still saves it", async ({
  page,
}) => {
  await openSettings(page);
  await addTemplate(page).click();
  await form(page).getByLabel("Name").fill("Long");
  await form(page).getByLabel("Text").fill("a".repeat(351));
  const note = form(page).getByText(
    "Google Play shows at most 350 characters. A longer reply cannot be posted there.",
  );

  await expect(note).toBeVisible();
  await form(page).getByRole("combobox", { name: "Store" }).click();
  await page.getByRole("option", { name: "App Store" }).click();
  await expect(note).toHaveCount(0);
  await form(page).getByRole("combobox", { name: "Store" }).click();
  await page.getByRole("option", { name: "Google Play" }).click();
  await expect(note).toBeVisible();
  await save(page).click();

  await expect(form(page)).toBeHidden();
  await expect(panel(page).getByText("3 templates")).toBeVisible();
});

const deletedElsewhere = (page: Page, id: string) =>
  page.request.delete(`${MOCK_API_URL}/review-reply-templates/${id}`, {
    failOnStatusCode: true,
  });

test("a template deleted meanwhile keeps the form and leaves the list", async ({
  page,
}) => {
  await openSettings(page);
  await panel(page).getByRole("button", { name: "Edit Thanks" }).click();
  await form(page).getByLabel("Text").fill("New words");
  await deletedElsewhere(page, "template-thanks");

  await save(page).click();

  await expect(form(page).getByRole("alert")).toHaveText(
    "This template was deleted. Copy the text if you still need it.",
  );
  await expect(form(page).getByLabel("Text")).toHaveValue("New words");
  await expect(page.locator("#reply-templates li")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(form(page)).toBeHidden();
  await expect(addTemplate(page)).toBeFocused();
});

test("deleting a template that is already gone closes the question", async ({
  page,
}) => {
  await openSettings(page);
  await panel(page).getByRole("button", { name: "Delete Bug noted" }).click();
  await deletedElsewhere(page, "template-bug");

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();

  await expect(page.getByText("Template deleted")).toBeVisible();
  await expect(
    page.getByText("Reply template template-bug not found"),
  ).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
  await expect(
    panel(page).getByRole("button", { name: "Delete Thanks" }),
  ).toBeFocused();
});

test("a member reads the list and has no controls", async ({
  page,
  context,
}) => {
  await seedViewer(context, "member");
  await page.goto(SETTINGS_PAGE);

  await expect(panel(page).getByRole("listitem")).toHaveCount(2);
  await expect(panel(page).getByRole("button")).toHaveCount(0);

  await seedCookies(context, {
    [REPLY_TEMPLATES_COOKIE]: "empty",
    [SETUP_SESSION_COOKIE]: "reply-templates-empty-member",
  });
  await page.reload();
  await expect(panel(page)).toContainText(
    "No templates yet. The workspace owner can add them.",
  );
  await expect(panel(page).getByRole("button")).toHaveCount(0);
});

test("keeps focus in the panel after a delete", async ({ page }) => {
  await openSettings(page);
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete", exact: true });

  await pressFromKeyboard(
    panel(page).getByRole("button", { name: "Delete Bug noted" }),
  );
  await confirm.press("Enter");
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
  const last = panel(page).getByRole("button", { name: "Delete Thanks" });
  await expect(last).toBeFocused();

  await page.keyboard.press("Enter");
  await confirm.press("Enter");
  await expect(panel(page)).toContainText(
    "Start from an example or write your own.",
  );
  await expect(addTemplate(page)).toBeFocused();
});

test("says so when the list cannot be read, and Retry brings it", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [REPLY_TEMPLATES_COOKIE]: "failing" });
  await page.goto(SETTINGS_PAGE);
  await expect(panel(page)).toContainText("Templates could not be loaded.");

  await seedCookies(context, { [REPLY_TEMPLATES_COOKIE]: "default" });
  await panel(page).getByRole("button", { name: "Retry" }).click();

  await expect(panel(page).getByRole("listitem")).toHaveCount(2);
});

test("is in the On this page index", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(SETTINGS_PAGE);

  const current = page
    .getByRole("navigation", { name: "On this page" })
    .locator('[aria-current="location"]');
  await expect(current).toHaveText("Reply templates");
  await expect(panel(page)).toBeInViewport();
});
