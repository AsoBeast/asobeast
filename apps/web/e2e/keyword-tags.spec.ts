import type { Page } from "@playwright/test";
import { expect, test } from "./session.mts";
import { hydrated } from "./hydrated.mts";
import { showKeywordColumns } from "./keyword-controls.mts";

test.describe.configure({ mode: "serial" });

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const KEYWORDS = "/apps/app-tags/keywords";

test.beforeEach(async ({ page }) => {
  await showKeywordColumns(page, ["tags"]);
});

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_API_URL}/__reset/keyword-annotations/app-tags`, {
    failOnStatusCode: true,
  });
});

async function openKeywords(page: Page) {
  await page.goto(KEYWORDS);
  await expect(
    page.getByRole("columnheader", { name: "Tags", exact: true }),
  ).toBeVisible();
}

const row = (page: Page, text: string) =>
  page.getByRole("row", { name: new RegExp(text) });

async function openEditor(page: Page, text: string) {
  await row(page, text)
    .getByRole("button", { name: "Keyword actions" })
    .click();
  await page.getByRole("menuitem", { name: "Edit tags and note" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit tags and note" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("the row menu pauses a keyword through the shared update", async ({
  page,
}) => {
  await openKeywords(page);

  const patch = page.waitForRequest((request) => request.method() === "PATCH");
  await (
    await hydrated(
      row(page, "focus timer").getByRole("button", { name: "Keyword actions" }),
    )
  ).click();
  await page.getByRole("menuitem", { name: "Pause tracking" }).click();

  expect((await patch).postDataJSON()).toEqual({ active: false });
});

test("the row menu offers to resume a paused keyword", async ({ page }) => {
  await page.goto("/apps/app-1/keywords");
  const paused = row(page, "time blocking");
  await expect(paused.getByText("Paused")).toBeVisible();

  const patch = page.waitForRequest((request) => request.method() === "PATCH");
  await (
    await hydrated(paused.getByRole("button", { name: "Keyword actions" }))
  ).click();
  await expect(
    page.getByRole("menuitem", { name: "Pause tracking" }),
  ).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Resume tracking" }).click();

  expect((await patch).postDataJSON()).toEqual({ active: true });
});

test("tags are added with enter, a comma and a suggestion, and saved", async ({
  page,
}) => {
  await openKeywords(page);
  const dialog = await openEditor(page, "focus timer");
  const input = dialog.getByRole("textbox", { name: "Tags" });

  await input.fill("Exam Season");
  await input.press("Enter");
  await input.pressSequentially("students,");
  await input.pressSequentially("draft");
  await input.press("Enter");
  await input.press("Backspace");
  await dialog.getByRole("button", { name: "Add tag core" }).click();

  await expect(
    dialog.getByRole("button", { name: /^Remove tag / }),
  ).toHaveCount(3);
  const patch = page.waitForRequest((request) => request.method() === "PATCH");
  await dialog.getByRole("button", { name: "Save" }).click();

  expect((await patch).postDataJSON()).toEqual({
    tags: ["exam season", "students", "core"],
    note: null,
  });
  await expect(dialog).toBeHidden();
  await expect(
    row(page, "focus timer").getByRole("group", {
      name: "Tags: exam season, students, core",
    }),
  ).toBeVisible();
});

test("enter while composing text does not add a tag", async ({ page }) => {
  await openKeywords(page);
  const dialog = await openEditor(page, "focus timer");
  const input = dialog.getByRole("textbox", { name: "Tags" });

  await input.fill("专注");
  await input.evaluate((element) =>
    element.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
      }),
    ),
  );

  await expect(
    dialog.getByRole("button", { name: /^Remove tag / }),
  ).toHaveCount(0);
  await expect(input).toHaveValue("专注");
});

test("a duplicate left in the field does not block saving", async ({
  page,
}) => {
  await openKeywords(page);
  const dialog = await openEditor(page, "focus timer");
  const input = dialog.getByRole("textbox", { name: "Tags" });
  await input.fill("core");
  await input.press("Enter");
  await input.fill("Core");

  const patch = page.waitForRequest((request) => request.method() === "PATCH");
  await dialog.getByRole("button", { name: "Save" }).click();

  expect((await patch).postDataJSON()).toEqual({ tags: ["core"], note: null });
  await expect(dialog).toBeHidden();
});

test("an invalid or a ninth tag is refused and the note counts", async ({
  page,
}) => {
  await openKeywords(page);
  const dialog = await openEditor(page, "focus timer");
  const input = dialog.getByRole("textbox", { name: "Tags" });

  await input.fill("#hash");
  await input.press("Enter");
  await expect(dialog.getByText(/start with a letter or number/)).toBeVisible();

  for (const tag of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
    await input.fill(tag);
    await input.press("Enter");
  }
  await input.fill("i");
  await input.press("Enter");
  await expect(dialog.getByText("A keyword has at most 8 tags.")).toBeVisible();

  await dialog.getByRole("textbox", { name: "Note" }).fill("Push in May");
  await expect(dialog.getByText("11 / 500")).toBeVisible();
});

test("a note of 500 emoji counts as 500 and one more is refused", async ({
  page,
}) => {
  await openKeywords(page);
  const dialog = await openEditor(page, "focus timer");
  const note = dialog.getByRole("textbox", { name: "Note" });
  const save = dialog.getByRole("button", { name: "Save" });

  await note.fill("😀".repeat(500));
  await expect(note).toHaveValue("😀".repeat(500));
  await expect(dialog.getByText("500 / 500", { exact: true })).toBeVisible();
  await expect(save).toBeEnabled();

  await note.fill("😀".repeat(501));
  await expect(
    dialog.getByText("501 / 500 · 1 over the limit", { exact: true }),
  ).toBeVisible();
  await expect(note).toHaveAttribute("aria-invalid", "true");
  await expect(save).toBeDisabled();

  await note.fill(`${"😀".repeat(500)}   `);
  await expect(dialog.getByText("500 / 500", { exact: true })).toBeVisible();
  await expect(save).toBeEnabled();
});

test("a failed save rolls the row back and keeps the dialog open", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "e2e-fail-keyword-patch",
      value: "1",
      domain: "localhost",
      path: "/",
    },
  ]);
  await openKeywords(page);
  const dialog = await openEditor(page, "focus timer");
  const input = dialog.getByRole("textbox", { name: "Tags" });
  await input.fill("core");
  await input.press("Enter");

  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Could not update focus timer")).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Remove tag core" }),
  ).toBeVisible();
});

test("saved tags and a note survive a reload", async ({ page }) => {
  await openKeywords(page);
  const dialog = await openEditor(page, "pomodoro");
  const input = dialog.getByRole("textbox", { name: "Tags" });
  await input.fill("brand");
  await input.press("Enter");
  await dialog.getByRole("textbox", { name: "Note" }).fill("  Keep it  ");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();

  await expect(
    row(page, "pomodoro").getByRole("group", { name: "Tags: brand" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Note: Keep it" }),
  ).toBeVisible();
});

test.describe("bulk tagging", () => {
  const UNTRACKED_ONE = {
    action: "untrack",
    requested: 1,
    changed: 1,
    unchanged: 0,
    missing: [],
  };

  const seedTags = (
    request: import("@playwright/test").APIRequestContext,
    keywordId: string,
    tags: string[],
  ) =>
    request.patch(`${MOCK_API_URL}/apps/app-tags/keywords/${keywordId}`, {
      data: { tags },
      failOnStatusCode: true,
    });

  async function tagSelection(page: Page, texts: string[], tag: string) {
    await openKeywords(page);
    for (const text of texts) {
      await page.getByRole("checkbox", { name: `Select ${text}` }).check();
    }
    await page
      .getByRole("group", { name: "Bulk keyword actions" })
      .getByRole("button", { name: "Tag", exact: true })
      .click();
    await page.getByRole("textbox", { name: "Tag to add or remove" }).fill(tag);
  }

  const keywordWrites = (page: Page) => {
    const sent: unknown[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET" && request.url().includes("/keywords/")) {
        sent.push(request.postDataJSON());
      }
    });
    return sent;
  };

  test("adds a tag only to the keywords without it", async ({
    page,
    request,
  }) => {
    await seedTags(request, "kw-2", ["core"]);
    const sent = keywordWrites(page);
    await tagSelection(
      page,
      ["focus timer", "pomodoro", "study timer"],
      "core",
    );

    await page.getByRole("button", { name: "Add to 2 keywords" }).click();

    await expect(page.getByText("Tagged 2 keywords")).toBeVisible();
    expect(sent).toEqual([
      { action: "tag", keywordIds: ["kw-1", "kw-3"], tag: "core" },
    ]);
    await expect(
      row(page, "study timer").getByRole("group", { name: "Tags: core" }),
    ).toBeVisible();
  });

  test("keeps focus in the table after a tag is applied", async ({
    page,
    request,
  }) => {
    await seedTags(request, "kw-1", []);
    await seedTags(request, "kw-2", []);
    await tagSelection(page, ["focus timer", "pomodoro"], "launch");

    await page.getByRole("button", { name: "Add to 2 keywords" }).click();

    await expect(page.getByText("Tagged 2 keywords")).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Bulk keyword actions" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: "Select all keywords" }),
    ).toBeFocused();
  });

  test("keeps focus in the table after the selection is cleared", async ({
    page,
  }) => {
    await openKeywords(page);
    await page.getByRole("checkbox", { name: "Select focus timer" }).check();

    await page
      .getByRole("group", { name: "Bulk keyword actions" })
      .getByRole("button", { name: "Pause" })
      .click();

    await expect(
      page.getByRole("group", { name: "Bulk keyword actions" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: "Select all keywords" }),
    ).toBeFocused();
  });

  test("returns focus to Stop tracking when the removal is cancelled", async ({
    page,
  }) => {
    await openKeywords(page);
    await page.getByRole("checkbox", { name: "Select focus timer" }).check();
    const remove = page
      .getByRole("group", { name: "Bulk keyword actions" })
      .getByRole("button", { name: "Stop tracking", exact: true });

    await remove.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Cancel" })
      .click();

    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(remove).toBeFocused();
  });

  test("keeps focus in the table after a removal is confirmed", async ({
    page,
  }) => {
    await page.route("**/api/backend/apps/app-tags/keywords/bulk", (route) =>
      route.fulfill({ json: UNTRACKED_ONE }),
    );
    await openKeywords(page);
    await page.getByRole("checkbox", { name: "Select focus timer" }).check();

    await page
      .getByRole("group", { name: "Bulk keyword actions" })
      .getByRole("button", { name: "Stop tracking", exact: true })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Stop tracking" })
      .click();

    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: "Select all keywords" }),
    ).toBeFocused();
  });

  test("moves focus to Add keywords after the last keyword is removed", async ({
    page,
  }) => {
    let removed = false;
    await page.route("**/api/backend/apps/app-tags/keywords/bulk", (route) => {
      removed = true;
      return route.fulfill({ json: UNTRACKED_ONE });
    });
    await page.route("**/api/backend/apps/app-tags/keywords**", (route) => {
      const request = route.request();
      if (request.method() === "POST") return route.fallback();
      const listed = new URL(request.url()).pathname.endsWith("/keywords");
      return removed && listed ? route.fulfill({ json: [] }) : route.fallback();
    });
    await openKeywords(page);
    await page.getByRole("checkbox", { name: "Select all keywords" }).check();

    await page
      .getByRole("group", { name: "Bulk keyword actions" })
      .getByRole("button", { name: "Stop tracking", exact: true })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Stop tracking" })
      .click();

    await expect(page.locator('[data-slot="empty-state"]')).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add keywords" }),
    ).toBeFocused();
  });

  test("removes a tag only from the keywords carrying it", async ({
    page,
    request,
  }) => {
    await seedTags(request, "kw-1", ["core"]);
    await seedTags(request, "kw-2", ["core", "brand"]);
    const sent = keywordWrites(page);
    await tagSelection(
      page,
      ["focus timer", "pomodoro", "study timer"],
      "core",
    );

    await page.getByRole("button", { name: "Remove from 2 keywords" }).click();

    await expect(page.getByText("Untagged 2 keywords")).toBeVisible();
    expect(sent).toEqual([
      { action: "untag", keywordIds: ["kw-1", "kw-2"], tag: "core" },
    ]);
  });

  test("keeps the selection and the tag when it could not be saved", async ({
    page,
  }) => {
    await page.context().addCookies([
      {
        name: "e2e-fail-keyword-bulk",
        value: "1",
        domain: "localhost",
        path: "/",
      },
    ]);
    await tagSelection(page, ["focus timer", "pomodoro"], "launch");

    await page.getByRole("button", { name: "Add to 2 keywords" }).click();

    await expect(page.getByText("Could not tag 2 keywords")).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Bulk keyword actions" }),
    ).toContainText("2 selected");
    await page
      .getByRole("group", { name: "Bulk keyword actions" })
      .getByRole("button", { name: "Tag", exact: true })
      .click();
    await expect(
      page.getByRole("textbox", { name: "Tag to add or remove" }),
    ).toHaveValue("launch");
  });

  test("names a keyword skipped at the tag limit", async ({
    page,
    request,
  }) => {
    await seedTags(request, "kw-1", ["a", "b", "c", "d", "e", "f", "g", "h"]);
    await tagSelection(page, ["focus timer", "pomodoro"], "core");

    await expect(
      page.getByText("Skips 1 keyword at the 8 tag limit: focus timer"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add to 1 keyword" }),
    ).toBeVisible();
  });
});
