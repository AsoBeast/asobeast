import type { Page } from "@playwright/test";
import { holdRequest } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { VIEWER_ZONE_COOKIE } from "../src/lib/viewer-zone";
import { expect, test } from "./session.mts";
import { seedCookies } from "./routes.mts";

test.describe.configure({ mode: "serial" });

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const card = (id: string) => `[id='action-${id}']`;
const ROWS = "#queue li[id^='action-']";

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK_API_URL}/__reset/actions`, {
    failOnStatusCode: true,
  });
});

test("the queue groups by priority from critical to low", async ({ page }) => {
  await page.goto("/actions");

  await expect(page.locator("#queue h3")).toHaveText([
    "Critical · 1",
    "High · 6",
    "Medium · 11",
    "Low · 3",
  ]);
  const high = page.locator('[data-slot="action-group"]').nth(1);
  await expect(
    page.locator(card("act-snoozed")).getByText(/^Snoozed until/),
  ).toBeVisible();
  await expect(high.locator(card("act-snoozed"))).toHaveCount(1);
});

test.describe("a viewer in Los Angeles", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("a snooze wakes on the viewer's own day", async ({ page, context }) => {
    await seedCookies(context, {
      [VIEWER_ZONE_COOKIE]: "America%2FLos_Angeles",
    });
    await page.goto("/actions");

    await expect(
      page.locator(card("act-snoozed")).getByText("Snoozed until Aug 14, 2036"),
    ).toBeVisible();
    await expect(page.getByText("next wakes Aug 14, 2036")).toBeVisible();
  });
});

test("the queue groups by app on the workspace page only", async ({ page }) => {
  await page.goto("/actions?group=app");
  await expect(page.locator("#queue h3")).toHaveText([
    "Focus Timer · US · 19",
    "Tomato Clock · DE · 2",
  ]);

  await page.goto("/apps/app-1/actions");
  const groupBy = page.getByRole("combobox", { name: "Group by" });
  await (await hydrated(groupBy)).click();
  await expect(page.getByRole("option", { name: "Priority" })).toBeVisible();
  await expect(page.getByRole("option", { name: "App" })).toHaveCount(0);
});

test("sorting by newest orders each group by first sighting", async ({
  page,
}) => {
  await page.goto("/actions?sort=newest&group=category");

  const metadata = page
    .locator('[data-slot="action-group"]')
    .filter({ has: page.getByRole("heading", { name: /^Metadata/ }) });
  await expect(metadata.locator("li").first()).toHaveAttribute(
    "id",
    "action-act-uncovered",
  );
});

test("marking done removes the row and moves focus to the next one", async ({
  page,
}) => {
  await page.goto("/actions");
  const row = page.locator(card("act-audit"));
  const next = page.locator(ROWS).nth(
    await page
      .locator(ROWS)
      .evaluateAll((rows) =>
        rows.findIndex((entry) => entry.id === "action-act-audit"),
      )
      .then((index) => index + 1),
  );
  const nextId = await next.getAttribute("id");

  await (await hydrated(row.getByRole("button", { name: "Done" }))).click();

  await expect(row).toHaveCount(0);
  await expect(page.locator(`[id='${nextId}']`)).toBeFocused();
});

const neighbourOf = async (page: Page, id: string) =>
  page.locator(ROWS).evaluateAll((rows, own) => {
    const index = rows.findIndex((entry) => entry.id === own);
    return (rows[index + 1] ?? rows[index - 1]).id;
  }, `action-${id}`);

test("reopening from the done filter removes the row and moves focus to its neighbour", async ({
  page,
}) => {
  await page.goto("/actions?status=DONE");
  const row = page.locator(card("act-done-confirmed"));
  const neighbourId = await neighbourOf(page, "act-done-confirmed");

  await (await hydrated(row.getByRole("button", { name: "Reopen" }))).focus();
  await page.keyboard.press("Enter");

  await expect(row).toHaveCount(0);
  await expect(page.locator(`[id='${neighbourId}']`)).toBeFocused();
});

test("waking the last snoozed action from the snoozed filter moves focus to the search", async ({
  page,
}) => {
  await page.goto("/actions?status=SNOOZED");
  const row = page.locator(card("act-snoozed"));

  await (
    await hydrated(row.getByRole("button", { name: /^More actions for / }))
  ).click();
  await page.getByRole("menuitem", { name: "Wake now" }).click();

  await expect(row).toHaveCount(0);
  await expect(page.getByLabel("Search actions")).toBeFocused();
});

test("waking a snoozed action on the to do list keeps the row and its menu focused", async ({
  page,
}) => {
  await page.goto("/actions");
  const row = page.locator(card("act-snoozed"));
  const menu = row.getByRole("button", { name: /^More actions for / });

  await (await hydrated(menu)).click();
  await page.getByRole("menuitem", { name: "Wake now" }).click();

  await expect(row.getByText(/^Snoozed until/)).toHaveCount(0);
  await expect(menu).toBeFocused();
});

test("dismissing on a list that shows dismissed actions keeps the row and focuses its Reopen", async ({
  page,
}) => {
  await page.goto("/actions?status=OPEN,DISMISSED");
  const row = page.locator(card("act-reviews"));

  await (
    await hydrated(row.getByRole("button", { name: /^More actions for / }))
  ).click();
  await page.getByRole("menuitem", { name: "Dismiss" }).click();
  await page
    .getByRole("menuitem", { name: "Not relevant to this app" })
    .click();

  await expect(row.getByRole("button", { name: "Reopen" })).toBeFocused();
});

test("a failing update brings the row back with focus on it", async ({
  page,
}) => {
  await page.goto("/actions");
  const row = page.locator(card("act-degraded"));
  const rejected = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().endsWith("/api/backend/actions/act-degraded"),
  );

  await (await hydrated(row.getByRole("button", { name: "Done" }))).focus();
  await page.keyboard.press("Enter");

  expect((await rejected).status()).toBe(500);
  await expect(row.getByRole("button", { name: "Done" })).toBeFocused();
});

test("row buttons are large enough to tap on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/actions");

  const row = page.locator(ROWS).first();
  for (const button of await row.getByRole("button").all()) {
    if (!(await button.isVisible())) continue;
    expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      44,
    );
  }
  const link = row.getByRole("link");
  const lineHeight = await link.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).lineHeight),
  );
  expect((await link.boundingBox())?.height ?? 0).toBeLessThanOrEqual(
    lineHeight * 2 + 1,
  );
});

test("the queue sits under a queue heading with group headings below it", async ({
  page,
}) => {
  await page.goto("/actions");
  await expect(page.locator("#queue h3").first()).toBeVisible();

  const levels = await page.evaluate(() =>
    Array.from(document.querySelectorAll("main h1, main h2, main h3")).map(
      (heading) => `${heading.tagName}:${heading.textContent}`,
    ),
  );
  expect(levels.slice(0, 4)).toEqual([
    "H1:Action Center",
    "H2:Start here",
    "H2:Queue",
    "H3:Critical · 1",
  ]);
});

test.describe("closing several actions at once", () => {
  const select = async (page: Page, id: string) =>
    (await hydrated(page.locator(card(id)).getByRole("checkbox"))).click();
  const openTile = (page: Page) =>
    page.locator('[data-slot="stat-tile"]').first();

  test("marks the selected rows done in one go", async ({ page }) => {
    await page.goto("/actions");
    await expect(openTile(page)).toContainText("20");
    await select(page, "act-prune");
    await select(page, "act-volatile");

    const bar = page.getByRole("toolbar", { name: "Bulk actions" });
    await expect(bar).toContainText("2 selected");
    await bar.getByRole("button", { name: "Done" }).click();

    await expect(page.locator(card("act-prune"))).toHaveCount(0);
    await expect(page.locator(card("act-volatile"))).toHaveCount(0);
    await expect(page.getByText("Marked 2 done")).toBeVisible();
    await expect(openTile(page)).toContainText("18");
  });

  test("Undo brings the closed rows back", async ({ page }) => {
    await page.goto("/actions");
    await select(page, "act-prune");
    await select(page, "act-volatile");
    await page
      .getByRole("toolbar", { name: "Bulk actions" })
      .getByRole("button", { name: "Done" })
      .click();
    await page.getByRole("button", { name: "Undo" }).click();

    await expect(page.locator(card("act-prune"))).toBeVisible();
    await expect(page.locator(card("act-volatile"))).toBeVisible();
    await expect(
      page.locator(card("act-prune")).getByText(/Reopened/),
    ).toHaveCount(0);
  });

  test("a partly selected group shows a dash, not a check", async ({
    page,
  }) => {
    await page.goto("/actions");
    await select(page, "act-prune");

    const group = page
      .locator('[data-slot="action-group"]')
      .filter({ has: page.locator(card("act-prune")) })
      .getByRole("checkbox", { name: /^Select all in / });
    await expect(group).toHaveAttribute("aria-checked", "mixed");
    await expect(group.locator("svg.lucide-minus")).toBeVisible();
    await expect(group.locator("svg.lucide-check")).toBeHidden();
  });

  test("a selection that a filter hides no longer counts", async ({ page }) => {
    await page.goto("/actions");
    await select(page, "act-prune");
    await expect(
      page.getByRole("toolbar", { name: "Bulk actions" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /^Critical/ }).click();

    await expect(
      page.getByRole("toolbar", { name: "Bulk actions" }),
    ).toHaveCount(0);
  });

  test("a failing bulk request rolls the rows back", async ({ page }) => {
    await page.goto("/actions");
    await select(page, "act-prune");
    await select(page, "act-degraded");
    await page
      .getByRole("toolbar", { name: "Bulk actions" })
      .getByRole("button", { name: "Done" })
      .click();

    await expect(page.locator(card("act-prune"))).toBeVisible();
    await expect(page.locator(card("act-degraded"))).toBeVisible();
  });

  test("the bar stays on a phone screen with tappable buttons", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/actions");
    await select(page, "act-prune");

    const bar = page.getByRole("toolbar", { name: "Bulk actions" });
    const box = await bar.boundingBox();
    expect(
      (box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 375,
    ).toBe(true);
    for (const button of await bar.getByRole("button").all()) {
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
        44,
      );
    }
  });
});

test.describe("keeping focus after a bulk action", () => {
  const select = async (page: Page, id: string) =>
    (await hydrated(page.locator(card(id)).getByRole("checkbox"))).click();
  const bulkBar = (page: Page) =>
    page.getByRole("toolbar", { name: "Bulk actions" });
  const rowIds = (page: Page) =>
    page.locator(ROWS).evaluateAll((rows) => rows.map((row) => row.id));
  const firstOf = (ids: string[], chosen: string[]) =>
    ids.find((id) => chosen.includes(id));
  const survivorOf = (ids: string[], removed: string[]) => {
    const first = ids.findIndex((id) => removed.includes(id));
    return (
      ids.slice(first + 1).find((id) => !removed.includes(id)) ?? ids[first - 1]
    );
  };
  const CHOSEN = ["act-prune", "act-volatile"];
  const CHOSEN_ROWS = CHOSEN.map((id) => `action-${id}`);

  const pickBoth = async (page: Page) => {
    await page.goto("/actions");
    for (const id of CHOSEN) await select(page, id);
    await expect(bulkBar(page)).toContainText("2 selected");
    await expect(
      page.getByRole("status").filter({ hasText: "2 selected" }),
    ).toHaveCount(1);
  };

  test("moves focus to the first selected row when the selection is cleared", async ({
    page,
  }) => {
    await pickBoth(page);
    const first = firstOf(await rowIds(page), CHOSEN_ROWS);

    await bulkBar(page)
      .getByRole("button", { name: "Clear selection" })
      .focus();
    await page.keyboard.press("Enter");

    await expect(bulkBar(page)).toHaveCount(0);
    await expect(page.locator(`[id='${first}']`)).toBeFocused();
  });

  test("moves focus to the first selected row when a click leaves focus on the page, as Safari does", async ({
    page,
  }) => {
    await pickBoth(page);
    const first = firstOf(await rowIds(page), CHOSEN_ROWS);

    await page.locator("#main-content").focus();
    await bulkBar(page)
      .getByRole("button", { name: "Clear selection" })
      .dispatchEvent("click");

    await expect(bulkBar(page)).toHaveCount(0);
    await expect(page.locator(`[id='${first}']`)).toBeFocused();
  });

  test("moves focus to the next unselected row after a bulk Done", async ({
    page,
  }) => {
    await pickBoth(page);
    const survivor = survivorOf(await rowIds(page), CHOSEN_ROWS);

    await bulkBar(page).getByRole("button", { name: "Done" }).focus();
    await page.keyboard.press("Enter");

    for (const id of CHOSEN)
      await expect(page.locator(card(id))).toHaveCount(0);
    await expect(page.locator(`[id='${survivor}']`)).toBeFocused();
  });

  test("moves focus to the next unselected row when a click on Done leaves focus on the page, as Safari does", async ({
    page,
  }) => {
    await pickBoth(page);
    const survivor = survivorOf(await rowIds(page), CHOSEN_ROWS);

    await page.locator("#main-content").focus();
    await bulkBar(page)
      .getByRole("button", { name: "Done" })
      .dispatchEvent("click");

    for (const id of CHOSEN)
      await expect(page.locator(card(id))).toHaveCount(0);
    await expect(page.locator(`[id='${survivor}']`)).toBeFocused();
  });

  test("keeps the snoozed rows and focuses the first of them", async ({
    page,
  }) => {
    await pickBoth(page);
    const first = firstOf(await rowIds(page), CHOSEN_ROWS);

    await bulkBar(page).getByRole("button", { name: "Snooze" }).click();
    await page.getByRole("menuitem", { name: "7 days" }).click();

    await expect(bulkBar(page)).toHaveCount(0);
    await expect(page.locator(`[id='${first}']`)).toBeFocused();
  });

  test("moves focus to the next unselected row after a bulk Dismiss", async ({
    page,
  }) => {
    await pickBoth(page);
    const survivor = survivorOf(await rowIds(page), CHOSEN_ROWS);

    await bulkBar(page).getByRole("button", { name: "Dismiss" }).click();
    await page
      .getByRole("menuitem", { name: "Dismiss without a reason" })
      .click();

    for (const id of CHOSEN)
      await expect(page.locator(card(id))).toHaveCount(0);
    await expect(page.locator(`[id='${survivor}']`)).toBeFocused();
  });

  test("moves focus to the search field when the last row is closed", async ({
    page,
  }) => {
    await page.goto("/actions");
    await page.getByRole("button", { name: /^Critical/ }).click();
    const rows = page.locator(ROWS);
    await expect(rows).toHaveCount(1);
    await (await hydrated(rows.getByRole("checkbox"))).click();

    await bulkBar(page).getByRole("button", { name: "Done" }).focus();
    await page.keyboard.press("Enter");

    await expect(rows).toHaveCount(0);
    await expect(
      page.locator('input[aria-label="Search actions"]'),
    ).toBeFocused();
  });

  test("keeps focus on a row when a failing request rolls the rows back", async ({
    page,
  }) => {
    await page.goto("/actions");
    await select(page, "act-prune");
    await select(page, "act-degraded");

    await bulkBar(page).getByRole("button", { name: "Done" }).focus();
    await page.keyboard.press("Enter");

    await expect(page.locator(card("act-degraded"))).toBeVisible();
    expect(
      await page.evaluate(() =>
        document.activeElement?.id.startsWith("action-"),
      ),
    ).toBe(true);
  });
});

test.describe("Escape in the bulk bar", () => {
  const select = async (page: Page, id: string) =>
    (await hydrated(page.locator(card(id)).getByRole("checkbox"))).click();
  const bulkBar = (page: Page) =>
    page.getByRole("toolbar", { name: "Bulk actions" });

  for (const [menu, item] of [
    ["Snooze", "7 days"],
    ["Dismiss", "Dismiss without a reason"],
  ] as const) {
    test(`closes the ${menu} menu and keeps the selection`, async ({
      page,
    }) => {
      await page.goto("/actions");
      await select(page, "act-prune");
      const trigger = bulkBar(page).getByRole("button", { name: menu });

      await trigger.click();
      await expect(page.getByRole("menuitem", { name: item })).toBeVisible();
      await page.keyboard.press("Escape");

      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(bulkBar(page)).toContainText("1 selected");
      await expect(trigger).toBeFocused();
    });
  }

  test("a second Escape, with no menu open, clears the selection", async ({
    page,
  }) => {
    await page.goto("/actions");
    await select(page, "act-prune");
    await bulkBar(page).getByRole("button", { name: "Snooze" }).click();
    await page.keyboard.press("Escape");
    await expect(bulkBar(page)).toContainText("1 selected");

    await page.keyboard.press("Escape");

    await expect(bulkBar(page)).toHaveCount(0);
  });

  test("Escape on a bar button clears the selection", async ({ page }) => {
    await page.goto("/actions");
    await select(page, "act-prune");
    await bulkBar(page).getByRole("button", { name: "Done" }).focus();

    await page.keyboard.press("Escape");

    await expect(bulkBar(page)).toHaveCount(0);
    await expect(page.locator(card("act-prune"))).toBeVisible();
  });
});

const shortcuts = (page: Page) =>
  page.getByRole("dialog", { name: "Keyboard shortcuts" });

const pressUntil = (page: Page, key: string, settled: () => Promise<void>) =>
  expect(async () => {
    await page.keyboard.press(key);
    await settled();
  }).toPass();

const openShortcuts = (page: Page) =>
  pressUntil(page, "Shift+?", () =>
    expect(shortcuts(page)).toBeVisible({ timeout: 500 }),
  );

const keysReady = async (page: Page) => {
  await openShortcuts(page);
  await page.keyboard.press("Escape");
  await expect(shortcuts(page)).toHaveCount(0);
};

test.describe("working the queue from the keyboard", () => {
  const openQueue = async (page: Page) => {
    await page.goto("/actions");
    await keysReady(page);
  };

  test("j moves focus down the rows", async ({ page }) => {
    await openQueue(page);
    const rows = page.locator(ROWS);
    await rows.first().focus();

    await page.keyboard.press("j");
    await page.keyboard.press("j");

    await expect(rows.nth(2)).toBeFocused();
  });

  test("Enter opens the focused row and Escape returns to it", async ({
    page,
  }) => {
    await openQueue(page);
    const first = page.locator(ROWS).first();
    await first.focus();

    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(first).toBeFocused();
  });

  test("Escape before the url catches up stays on the action center", async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto("/settings");
    await openQueue(page);
    const first = page.locator(ROWS).first();
    await first.focus();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);

    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.clock.resume();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/actions$/);
    await expect(first).toBeFocused();
  });

  test("d marks the focused row done and focuses the next one", async ({
    page,
  }) => {
    await openQueue(page);
    const rows = page.locator(ROWS);
    await rows.nth(1).focus();
    const secondId = await rows.nth(1).getAttribute("id");
    const thirdId = await rows.nth(2).getAttribute("id");

    await page.keyboard.press("d");

    await expect(page.locator(`[id='${secondId}']`)).toHaveCount(0);
    await expect(page.locator(`[id='${thirdId}']`)).toBeFocused();
  });

  test("s opens the focused row's menu on its snooze options", async ({
    page,
  }) => {
    await openQueue(page);
    const rows = page.locator(ROWS);
    await rows.first().focus();
    const more = rows.first().locator('[data-command="more"]');

    await page.keyboard.press("s");

    await expect(page.getByRole("menu")).toBeVisible();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.getByRole("menuitem", { name: "Snooze 7 days" }),
    ).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(more).toBeFocused();
    await page.keyboard.press("j");
    await expect(rows.nth(1)).toBeFocused();
  });

  test("Shift D opens the focused row's menu on Dismiss", async ({ page }) => {
    await openQueue(page);
    const rows = page.locator(ROWS);
    await rows.first().focus();
    const firstId = await rows.first().getAttribute("id");

    await page.keyboard.press("Shift+D");

    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Dismiss" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    const reasons = page.getByRole("menu").last();
    await expect(reasons.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page.locator(`[id='${firstId}']`)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  });

  test("s on a snoozed row offers Wake now", async ({ page }) => {
    await openQueue(page);
    await page.locator(card("act-snoozed")).focus();

    await page.keyboard.press("s");

    await expect(
      page.getByRole("menuitem", { name: "Wake now" }),
    ).toBeFocused();
  });

  test("s leaves the menu of a row with a change running closed", async ({
    page,
  }) => {
    await openQueue(page);
    const row = page.locator(card("act-snoozed"));
    const more = row.locator('[data-command="more"]');
    const held = await holdRequest(page, /\/actions\/act-snoozed$/, "PATCH");
    await row.focus();
    await page.keyboard.press("s");
    await page.getByRole("menuitem", { name: "Wake now" }).press("Enter");
    await expect(more).toHaveAttribute("aria-disabled", "true");
    await expect(more).toBeFocused();
    await row.focus();

    await page.keyboard.press("s");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(row).toBeFocused();

    held.release();
    await expect(more).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(more).toHaveAttribute("aria-expanded", "false");
  });

  test("typing in the search box never moves the focus", async ({ page }) => {
    await openQueue(page);
    const search = page.getByRole("textbox", { name: "Search actions" });
    await search.fill("");
    await search.press("j");

    await expect(search).toHaveValue("j");
    await expect(search).toBeFocused();
  });

  test("? shows the keyboard shortcuts", async ({ page }) => {
    await openQueue(page);
    await page.locator(ROWS).first().focus();

    await page.keyboard.press("Shift+?");

    await expect(
      page.getByRole("dialog", { name: "Keyboard shortcuts" }),
    ).toBeVisible();
  });
});

test.describe("the page keys work before any row has focus", () => {
  test("? opens the shortcuts on a freshly loaded page", async ({ page }) => {
    await page.goto("/actions");

    await openShortcuts(page);
  });

  test("j focuses the first row and the next j the second", async ({
    page,
  }) => {
    await page.goto("/actions");
    const rows = page.locator(ROWS);

    await pressUntil(page, "j", () =>
      expect(rows.nth(0)).toBeFocused({ timeout: 500 }),
    );
    await page.keyboard.press("j");

    await expect(rows.nth(1)).toBeFocused();
  });

  test("/ focuses the search box without typing a slash", async ({ page }) => {
    await page.goto("/actions");
    const search = page.getByRole("textbox", { name: "Search actions" });

    await pressUntil(page, "/", () =>
      expect(search).toBeFocused({ timeout: 500 }),
    );

    await expect(search).toHaveValue("");
  });

  test("a chord with a modifier is left to the browser", async ({ page }) => {
    await page.goto("/actions");
    await keysReady(page);

    await page.keyboard.press("Control+j");

    await expect(page.locator(`${ROWS}:focus`)).toHaveCount(0);
  });

  test("a focused sort menu keeps its own type-ahead", async ({ page }) => {
    await page.goto("/actions");
    await keysReady(page);
    const sort = page.getByRole("combobox", { name: "Sort by" });
    await sort.focus();

    await page.keyboard.press("j");

    await expect(sort).toBeFocused();
    await expect(page.locator(`${ROWS}:focus`)).toHaveCount(0);
  });

  test("the arrow keys still scroll the page when no row is focused", async ({
    page,
  }) => {
    await page.goto("/actions");
    await keysReady(page);

    await page.keyboard.press("ArrowDown");

    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);
    await expect(page.locator(`${ROWS}:focus`)).toHaveCount(0);
  });

  test("the keys stop when the page is left", async ({ page }) => {
    await page.goto("/actions");
    await keysReady(page);
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);

    await page.keyboard.press("Shift+?");

    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("the app scoped queue answers too", async ({ page }) => {
    await page.goto("/apps/app-1/actions");

    await openShortcuts(page);
  });
});
