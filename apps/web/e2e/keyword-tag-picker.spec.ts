import { KEYWORD_TAG_MAX_LENGTH } from "@asobeast/shared";
import type { Page } from "@playwright/test";
import { expectFitsViewport, settleAnimations } from "./dialog.mts";
import { APP_MANY_TAGS_ID } from "./fixtures.mts";
import { openKeywordFilters } from "./keyword-controls.mts";
import { expect, test } from "./session.mts";

const KEYWORDS = `/apps/${APP_MANY_TAGS_ID}/keywords`;
const BULK = "**/api/backend/apps/*/keywords/bulk";
const LONGEST_TAG = "漢".repeat(KEYWORD_TAG_MAX_LENGTH);

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 720, height: 450 },
  { width: 390, height: 844 },
];

const trigger = (page: Page) =>
  page
    .getByRole("group", { name: "Bulk keyword actions" })
    .getByRole("button", { name: "Tag", exact: true });

const field = (page: Page) =>
  page.getByRole("textbox", { name: "Tag to add or remove" });

const suggestions = (page: Page) =>
  page.getByRole("group", { name: "Suggested tags" });

async function openTagPicker(
  page: Page,
  selected = ["Select focus timer", "Select pomodoro"],
) {
  await page.goto(KEYWORDS);
  for (const name of selected) {
    await page.getByRole("checkbox", { name }).check();
  }
  await trigger(page).click();
  const picker = page.getByRole("dialog", { name: "Tag keywords" });
  await settleAnimations(picker);
  return picker;
}

for (const viewport of VIEWPORTS) {
  test(`80 tags leave the picker inside a ${viewport.width}x${viewport.height} window`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.route(BULK, (route) =>
      route.fulfill({
        json: {
          action: "tag",
          requested: 2,
          changed: 2,
          unchanged: 0,
          missing: [],
        },
      }),
    );
    const picker = await openTagPicker(page);
    const add = picker.getByRole("button", { name: "Add to 2 keywords" });

    await expectFitsViewport(page, picker);
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await expect(add).toBeInViewport({ ratio: 1 });

    await picker.getByRole("button", { name: LONGEST_TAG }).click();
    await expect(field(page)).toHaveValue(LONGEST_TAG);
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await expect(add).toBeInViewport({ ratio: 1 });
    expect(
      await suggestions(page).evaluate(
        (list) => list.scrollWidth - list.clientWidth,
      ),
    ).toBe(0);

    await field(page).fill("theme 41");
    const sent = page.waitForRequest(BULK);
    await add.click();
    expect((await sent).postDataJSON()).toEqual({
      action: "tag",
      keywordIds: ["kw-1", "kw-2"],
      tag: "theme 41",
    });
    await expect(page.getByText("Tagged 2 keywords")).toBeVisible();
  });
}

test("typing narrows the suggestions and picking one keeps them", async ({
  page,
}) => {
  const picker = await openTagPicker(page);
  const offered = suggestions(page).getByRole("button");
  await expect(offered).toHaveCount(83);

  await field(page).fill("  Cafe ");
  await expect(offered).toHaveText(["cafe", "café"]);

  await offered.last().click();
  await expect(field(page)).toHaveValue("café");
  await expect(offered).toHaveText(["cafe", "café"]);

  await field(page).fill("launch");
  await expect(offered).toHaveCount(0);
  await expect(picker.getByRole("status")).toHaveText("No matching tags");
  await expect(
    picker.getByRole("button", { name: "Add to 2 keywords" }),
  ).toBeEnabled();

  await page.keyboard.press("Escape");
  await trigger(page).click();
  await expect(field(page)).toHaveValue("launch");
  await expect(offered).toHaveCount(83);
});

test("the keyboard reaches the last tag and Escape returns to the button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 450 });
  const picker = await openTagPicker(page);
  await expect(field(page)).toBeFocused();
  await expect(
    picker.getByRole("button", { name: "Add to 2 keywords" }),
  ).toBeDisabled();

  await page.keyboard.press("Shift+Tab");
  const last = picker.getByRole("button", { name: LONGEST_TAG });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(field(page)).toBeInViewport({ ratio: 1 });

  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
});

test("the picker keeps its side while typing shortens the list", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 450 });
  await page.goto(KEYWORDS);
  await page.getByRole("checkbox", { name: "Select focus timer" }).check();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await trigger(page).click();
  const picker = page.getByRole("dialog", { name: "Tag keywords" });
  await expect(picker).toHaveAttribute("data-side", "bottom");

  await field(page).fill("launch");
  await expect(picker.getByRole("status")).toHaveText("No matching tags");
  await settleAnimations(picker);
  await expect(picker).toHaveAttribute("data-side", "bottom");
  await expectFitsViewport(page, picker);
});

test("many skipped keywords leave the picker inside a short window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 450 });
  const picker = await openTagPicker(page, ["Select all keywords"]);
  await field(page).fill("theme");

  await expect(
    picker.getByText(/^Skips 10 keywords at the 8 tag limit: /),
  ).toBeVisible();
  await expectFitsViewport(page, picker);
  await expect(field(page)).toBeInViewport({ ratio: 1 });
});

for (const viewport of [
  { width: 720, height: 450 },
  { width: 1024, height: 420 },
]) {
  test(`80 tags leave the tag filter inside a ${viewport.width}x${viewport.height} window`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(KEYWORDS);
    await openKeywordFilters(page);
    await page.getByRole("button", { name: "Filter by tags" }).click();
    const filter = page.getByRole("dialog", { name: "Filter by tags" });
    await settleAnimations(filter);

    await expectFitsViewport(page, filter);
    const search = filter.getByRole("combobox", { name: "Search tags" });
    await expect(search).toBeInViewport({ ratio: 1 });

    await search.fill("theme 77");
    await filter.getByRole("option", { name: /^theme 77/ }).click();
    await expect(page).toHaveURL(/tag=theme(\+|%20)77/);
  });
}
