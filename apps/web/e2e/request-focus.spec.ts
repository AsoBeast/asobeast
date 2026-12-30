import { randomUUID } from "node:crypto";
import type { BrowserContext, Locator, Page, Route } from "@playwright/test";
import type {
  ActionListResult,
  ActionUpdateRequest,
  ApiTokenCreated,
  ApiTokenItem,
  AppLocalizationItem,
  AppLocalizationsResult,
  CompetitorItem,
  SupportWorkspaceDetail,
  TrackedKeywordItem,
  WebhookItem,
  WorkspaceTeam,
} from "@asobeast/shared";
import { ALERT_EVENTS_COOKIE } from "./alert-feed-fixtures.mts";
import { BUSY_LINE, answerBusy } from "./busy-answer.mts";
import { CROWDED_COOKIE } from "./actions-fixtures.mts";
import { holdRender } from "./chart-image.mts";
import { settleAnimations } from "./dialog.mts";
import { openEmbedded } from "./embedded-checkout.mts";
import {
  APP_GP_DETAIL,
  APP_GP_SERP_MOVERS,
  APP_BULK_REPLIED_FOCUS_ID,
  APP_CLASS_FOCUS_ID,
  APP_IMPORT_FOCUS_ID,
  APP_POSTING_FOCUS_ID,
  APP_TARGETS_FOCUS_ID,
  APP_TICKS_FOCUS_ID,
  AWAITING_ALERT_COOKIE,
  CROWDED_COMPETITORS_COOKIE,
  RANKINGS_FAIL_COOKIE,
  TOP_CHART_DATES,
  WEBHOOK_PAIR,
  WEBHOOK_PAIR_COOKIE,
} from "./fixtures.mts";
import {
  expectFocusKeptWhileHeld,
  holdRequest,
  pressFromKeyboard,
} from "./held-request.mts";
import { DISCOVERY_FOCUS_APP } from "./keyword-discoveries.mts";
import {
  FAILING_KEYWORD,
  readInspection,
  requestInspection,
} from "./keyword-inspections-mock.mts";
import { MOCK_API_URL, seedLocalizations } from "./localizations.mts";
import { fulfillJson, routePlan } from "./plan-helpers.mts";
import { activateTwiceInOneTask, hydrated } from "./hydrated.mts";
import { REPLY_POST_COOKIE } from "./review-replies.mts";
import {
  answerTrack,
  SERP_TRACK_PATH,
  showTrackedAfterAdd,
} from "./serp-track.mts";
import { test as signedOut } from "./reporting.mts";
import { expect, test } from "./session.mts";
import { STORE_CONNECTION_COOKIE } from "./store-connections.mts";
import { startedSetup } from "./setup-session.mts";
import { TRIALING_PLAN } from "./trial-plans.mts";
import { seedChecklist } from "./workspace-checklist.mts";
import { REVIEW_QUEUE_COOKIE } from "./workspace-reviews.mts";

const seedCookie = (context: BrowserContext, name: string, value = "1") =>
  context.addCookies([{ name, value, domain: "localhost", path: "/" }]);

const confirmIn = (page: Page, name: string) =>
  page
    .getByRole("alertdialog")
    .getByRole("button", { name, exact: true })
    .press("Enter");

const becameInert = (control: Locator) =>
  expect
    .poll(() =>
      control.evaluate(
        (element) =>
          element.hasAttribute("disabled") ||
          element.getAttribute("aria-disabled") === "true",
      ),
    )
    .toBe(true);

const storeConnections = (page: Page) =>
  page.getByRole("region", { name: "Store connections" });

test("choosing a keyword type from the keyboard returns focus to the row menu", async ({
  page,
}) => {
  await page.goto(`/apps/${APP_CLASS_FOCUS_ID}/keywords`);
  const actions = page
    .getByRole("row")
    .filter({
      has: page.getByRole("checkbox", { name: "Select pomodoro", exact: true }),
    })
    .getByRole("button", { name: "Keyword actions" });
  const held = await holdRequest(
    page,
    new RegExp(`/api/backend/apps/${APP_CLASS_FOCUS_ID}/keywords/[^/?]+$`),
    "PATCH",
  );

  await pressFromKeyboard(actions);
  await page.getByRole("menuitem", { name: "Keyword type" }).focus();
  await page.keyboard.press("ArrowRight");
  await page
    .getByRole("menuitemradio", { name: "Detected automatically" })
    .focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  await expect(actions).toBeFocused();
  held.release();
  await page.waitForLoadState("networkidle");
  await expect(actions).toBeFocused();
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(false);
});

test("a bulk mark keeps focus while it runs and hands it to the next review", async ({
  page,
  request,
}) => {
  await request.post(
    `${MOCK_API_URL}/__reset/review-replies/${APP_BULK_REPLIED_FOCUS_ID}`,
    { failOnStatusCode: true },
  );
  await page.goto(
    `/apps/${APP_BULK_REPLIED_FOCUS_ID}/reviews?replyState=needs_reply`,
  );
  const held = await holdRequest(page, /\/reviews\/replied$/, "POST");
  const first = page.getByRole("checkbox", { name: /^Select the .*Casey/ });
  await (await hydrated(first)).focus();
  await page.keyboard.press("Space");
  const mark = page
    .getByRole("group", { name: "Bulk review actions" })
    .getByRole("button", { name: "Mark as replied" });

  await pressFromKeyboard(mark);
  await expect(mark).toHaveAttribute("aria-disabled", "true");
  await expect(mark).toBeFocused();
  held.release();

  await expect(first).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: /^Select the .*Anonymous/ }),
  ).toBeFocused();
});

test("Save and next keeps focus while it saves and hands it to the next reply", async ({
  page,
  context,
}) => {
  await seedCookie(context, REVIEW_QUEUE_COOKIE, "focus");
  await page.goto("/reviews");
  const held = await holdRequest(
    page,
    /\/api\/backend\/apps\/[^/]+\/reviews\/[^/]+\/reply$/,
    "PATCH",
  );
  const field = page.getByRole("textbox", { name: "Reply text" });
  await pressFromKeyboard(
    page.getByRole("button", { name: /^Reply to/ }).first(),
  );
  await field.fill("An answer");
  const next = page.getByRole("button", { name: "Save and next" });

  await pressFromKeyboard(next);

  await expect(next).toHaveAttribute("aria-disabled", "true");
  await expect(next).not.toHaveAttribute("disabled");
  await expect(next).toBeFocused();
  held.release();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
});

test("the newer reply dialog holds focus and hands it to the reply on Escape and Keep it", async ({
  page,
  context,
}) => {
  await seedCookie(context, STORE_CONNECTION_COOKIE, "active");
  await seedCookie(context, REPLY_POST_COOKIE, "changed");
  const api = `${MOCK_API_URL}/__reset/review-replies/${APP_POSTING_FOCUS_ID}`;
  const field = page.getByRole("textbox", { name: "Reply text" });
  const dialog = page.getByRole("alertdialog", {
    name: "This review has a newer reply",
  });

  for (const close of ["Escape", "Keep it"] as const) {
    await page.request.post(api, { failOnStatusCode: true });
    await page.goto(`/apps/${APP_POSTING_FOCUS_ID}/reviews?reply=rep-2`);
    const held = await holdRequest(page, /\/reply\/post$/, "POST");
    await pressFromKeyboard(
      page.getByRole("button", { name: "Post to App Store" }),
    );
    await confirmIn(page, "Post");
    await expect(field).toBeFocused();
    held.release();

    await expect(dialog.getByRole("button", { name: "Keep it" })).toBeFocused();
    if (close === "Escape") await page.keyboard.press("Escape");
    else await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(field).toBeFocused();
    await page.unrouteAll({ behavior: "wait" });
  }
});

for (const [item, dialog, role] of [
  ["Edit tags and note", "Edit tags and note", "dialog"],
  ["Stop tracking", "Stop tracking pomodoro?", "alertdialog"],
] as const) {
  for (const close of ["Escape", "Cancel"] as const) {
    test(`closing ${item} with ${close} returns focus to the row menu`, async ({
      page,
    }) => {
      await page.goto("/apps/app-1/keywords");
      const actions = page.getByRole("button", {
        name: "Keyword actions for pomodoro",
      });

      await pressFromKeyboard(actions);
      await page.getByRole("menuitem", { name: item }).click();
      const opened = page.getByRole(role, { name: dialog });
      await expect(opened).toBeVisible();
      if (close === "Escape") await page.keyboard.press("Escape");
      else await opened.getByRole("button", { name: "Cancel" }).click();

      await expect(opened).toBeHidden();
      await expect(actions).toBeFocused();
    });
  }
}

test("stopping a keyword keeps focus on the confirmation, then on a row that stays", async ({
  page,
}) => {
  let stopped = false;
  const refetch = Promise.withResolvers<void>();
  await page.route("**/api/backend/apps/app-1/keywords?*", async (route) => {
    if (!stopped || route.request().method() !== "GET") return route.fallback();
    await refetch.promise;
    const rows: TrackedKeywordItem[] = await (await route.fetch()).json();
    return route.fulfill({
      json: rows.filter((row) => row.text !== "pomodoro"),
    });
  });
  await page.goto("/apps/app-1/keywords");
  const actions = page.getByRole("button", {
    name: "Keyword actions for pomodoro",
  });
  const held = await holdRequest(
    page,
    /\/api\/backend\/apps\/app-1\/keywords\/[^/?]+$/,
    "DELETE",
    (route) => {
      stopped = true;
      return route.fulfill({ status: 204 });
    },
  );

  await pressFromKeyboard(actions);
  await page.getByRole("menuitem", { name: "Stop tracking" }).click();
  const dialog = page.getByRole("alertdialog", {
    name: "Stop tracking pomodoro?",
  });
  const confirm = dialog.getByRole("button", {
    name: /Stop tracking|Removing/,
  });
  await confirm.press("Enter");

  await expect(confirm).toHaveAttribute("aria-disabled", "true");
  await expect(confirm).toBeFocused();
  held.release();

  const focusedMenu = page
    .getByRole("button", { name: /^Keyword actions for / })
    .and(page.locator(":focus"));

  await expect(dialog).toBeHidden();
  await expect(actions).toBeVisible();
  await expect(focusedMenu).toHaveCount(1);
  await expect(actions).not.toBeFocused();
  refetch.resolve();

  await expect(actions).toHaveCount(0);
  await expect(focusedMenu).toHaveCount(1);
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(false);
});

test("stopping a keyword keeps focus in the table when the list answers at once", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const listed: TrackedKeywordItem[] = await (
    await page.request.get("/api/backend/apps/app-1/keywords?country=us")
  ).json();
  expect(listed.map((row) => row.text)).toContain("pomodoro");
  let stopped = false;
  await page.route("**/api/backend/apps/app-1/keywords?*", (route) =>
    stopped && route.request().method() === "GET"
      ? route.fulfill({
          json: listed.filter((row) => row.text !== "pomodoro"),
        })
      : route.fallback(),
  );
  await page.route(
    /\/api\/backend\/apps\/app-1\/keywords\/[^/?]+$/,
    (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      stopped = true;
      return route.fulfill({ status: 204 });
    },
  );
  const actions = page.getByRole("button", {
    name: "Keyword actions for pomodoro",
  });

  await pressFromKeyboard(actions);
  await page.getByRole("menuitem", { name: "Stop tracking" }).click();
  const dialog = page.getByRole("alertdialog", {
    name: "Stop tracking pomodoro?",
  });
  await dialog.getByRole("button", { name: "Stop tracking" }).press("Enter");

  await expect(dialog).toBeHidden();
  await expect(actions).toHaveCount(0);
  await expect(page.getByRole("row", { name: /focus timer/ })).toBeVisible();
  await expect(
    page
      .getByRole("button", { name: /^Keyword actions for / })
      .and(page.locator(":focus")),
  ).toHaveCount(1);
});

test("stopping the only keyword a search shows moves focus to the search", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const listed: TrackedKeywordItem[] = await (
    await page.request.get("/api/backend/apps/app-1/keywords?country=us")
  ).json();
  let stopped = false;
  await page.route("**/api/backend/apps/app-1/keywords?*", (route) =>
    stopped && route.request().method() === "GET"
      ? route.fulfill({
          json: listed.filter((row) => row.text !== "pomodoro"),
        })
      : route.fallback(),
  );
  await page.route(
    /\/api\/backend\/apps\/app-1\/keywords\/[^/?]+$/,
    (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      stopped = true;
      return route.fulfill({ status: 204 });
    },
  );
  await page.goto("/apps/app-1/keywords?q=pomodoro");
  const actions = page.getByRole("button", {
    name: "Keyword actions for pomodoro",
  });
  await expect(
    page.getByRole("button", { name: /^Keyword actions for / }),
  ).toHaveCount(1);

  await pressFromKeyboard(actions);
  await page.getByRole("menuitem", { name: "Stop tracking" }).click();
  const dialog = page.getByRole("alertdialog", {
    name: "Stop tracking pomodoro?",
  });
  await dialog.getByRole("button", { name: "Stop tracking" }).press("Enter");

  await expect(dialog).toBeHidden();
  await expect(actions).toHaveCount(0);
  await expect(page.getByText("No keywords match these filters")).toBeVisible();
  await expect(
    page
      .getByRole("searchbox", { name: "Search keywords" })
      .or(page.getByRole("textbox", { name: "Search keywords" })),
  ).toBeFocused();
});

test("pausing a keyword from the keyboard keeps focus on its row menu", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const actions = page.getByRole("button", {
    name: "Keyword actions for pomodoro",
  });
  const held = await holdRequest(
    page,
    /\/api\/backend\/apps\/app-1\/keywords\/[^/?]+$/,
    "PATCH",
  );

  await pressFromKeyboard(actions);
  await page.getByRole("menuitem", { name: "Pause tracking" }).press("Enter");
  await expect(actions).toBeFocused();
  await actions.press("Enter");
  const pending = page.getByRole("menuitem", {
    name: /Pause tracking|Resume tracking/,
  });

  await expect(pending).toHaveAttribute("aria-disabled", "true");
  await pending.focus();
  await expect(pending).toBeFocused();
  await pending.press("Enter");
  await expect(pending).toBeVisible();
  held.release();
});

test.describe("store connection controls keep focus", () => {
  test.beforeEach(({ context }) =>
    seedCookie(context, STORE_CONNECTION_COOKIE, "active"),
  );

  for (const [name, path] of [
    ["Verify", /\/api\/backend\/store-connections\/APP_STORE\/verify$/],
    ["Sync now", /\/api\/backend\/store-connections\/APP_STORE\/sync$/],
  ] as const) {
    test(`${name} keeps focus while its request runs`, async ({ page }) => {
      const held = await holdRequest(page, path, "POST");
      await page.goto("/integrations#store-connections");
      const control = storeConnections(page).getByRole("button", {
        name,
        exact: true,
      });

      await pressFromKeyboard(control);

      await expectFocusKeptWhileHeld(control, held);
    });
  }

  test("closing the disconnect dialog returns focus to its opener", async ({
    page,
  }) => {
    await page.goto("/integrations#store-connections");
    const opener = storeConnections(page).getByRole("button", {
      name: "Disconnect",
    });

    await pressFromKeyboard(opener);
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("a confirmed disconnect hands focus to the connect button", async ({
    page,
  }) => {
    await page.goto("/integrations#store-connections");

    await pressFromKeyboard(
      storeConnections(page).getByRole("button", { name: "Disconnect" }),
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Disconnect" })
      .press("Enter");

    await expect(
      storeConnections(page).getByRole("button", {
        name: "Connect App Store Connect",
      }),
    ).toBeFocused();
  });
});

test.describe("the keyword field import controls keep focus", () => {
  test.describe.configure({ mode: "serial" });
  const localizations = (page: Page) =>
    page.getByRole("region", { name: "App Store localizations" });
  const metadata = `/apps/${APP_IMPORT_FOCUS_ID}/metadata`;

  test("cancelling the import dialog returns focus to its opener", async ({
    page,
  }) => {
    await page.goto(metadata);
    const opener = localizations(page).getByRole("button", {
      name: "Import from App Store Connect",
    });

    await pressFromKeyboard(opener);
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("the confirm button keeps focus while the import runs", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/[^/]+\/keyword-fields\/import$/,
      "POST",
      (route) =>
        route.fulfill({
          status: 500,
          json: {
            statusCode: 500,
            error: "Server Error",
            message: "down",
            path: "/api/backend/apps/app-import-focus/keyword-fields/import",
            timestamp: new Date().toISOString(),
          },
        }),
    );
    await page.goto(metadata);
    await pressFromKeyboard(
      localizations(page).getByRole("button", {
        name: "Import from App Store Connect",
      }),
    );
    const confirm = page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(Import|Importing…)$/ });

    await pressFromKeyboard(confirm);

    await expectFocusKeptWhileHeld(confirm, held);
    await expect(page.getByRole("alertdialog")).toBeVisible();
    held.release();
    await expect(page.getByRole("alertdialog").getByText("down")).toBeVisible();
  });

  test("a confirmed import hands focus to Stop importing", async ({ page }) => {
    await page.goto(metadata);

    await pressFromKeyboard(
      localizations(page).getByRole("button", {
        name: "Import from App Store Connect",
      }),
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Import", exact: true })
      .press("Enter");

    await expect(
      localizations(page).getByRole("button", { name: "Stop importing" }),
    ).toBeFocused();
  });

  test("Stop importing keeps focus while the request runs", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/[^/]+\/keyword-fields\/import$/,
      "DELETE",
      (route) =>
        route.fulfill({
          status: 500,
          json: {
            statusCode: 500,
            error: "Server Error",
            message: "down",
            path: "/api/backend/apps/app-import-focus/keyword-fields/import",
            timestamp: new Date().toISOString(),
          },
        }),
    );
    await seedLocalizations(page.request, APP_IMPORT_FOCUS_ID, {
      markets: ["us"],
      fields: { "en-US": ["focus", "timer"] },
      storeManaged: true,
    });
    await page.goto(metadata);
    const stop = localizations(page).getByRole("button", {
      name: "Stop importing",
    });

    await pressFromKeyboard(stop);

    await expectFocusKeptWhileHeld(stop, held);
    held.release();
  });

  test("a confirmed stop hands focus to Import from App Store Connect", async ({
    page,
  }) => {
    await seedLocalizations(page.request, APP_IMPORT_FOCUS_ID, {
      markets: ["us"],
      fields: { "en-US": ["focus", "timer"] },
      storeManaged: true,
    });
    await page.goto(metadata);
    const stop = localizations(page).getByRole("button", {
      name: "Stop importing",
    });

    await pressFromKeyboard(stop);

    await expect(
      localizations(page).getByRole("button", {
        name: "Import from App Store Connect",
      }),
    ).toBeFocused();
  });
});

test.describe("the annotation remove dialog returns focus", () => {
  for (const close of ["Escape", "Cancel"] as const) {
    test(`to its trash button after ${close}`, async ({ page }) => {
      await page.goto("/apps/app-1/rankings");
      const remove = page.getByRole("button", {
        name: "Remove Autumn campaign",
      });

      await pressFromKeyboard(remove);
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      if (close === "Escape") await page.keyboard.press("Escape");
      else await dialog.getByRole("button", { name: "Cancel" }).press("Enter");

      await expect(dialog).toBeHidden();
      await expect(remove).toBeFocused();
    });
  }
});

const webhookList = (page: Page) =>
  page.getByRole("list", { name: /alert webhooks/ });

const countPosts = (page: Page, path: RegExp) => {
  const seen: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && path.test(request.url())) {
      seen.push(request.url());
    }
  });
  return seen;
};

async function deleteWebhooksInBrowser(page: Page, rows: WebhookItem[]) {
  let listed = rows;
  await page.route(/\/api\/backend\/webhooks(\/[^/]+)?$/, (route) => {
    const request = route.request();
    const id = /\/webhooks\/([^/]+)$/.exec(request.url())?.[1];
    if (request.method() === "DELETE" && id) {
      listed = listed.filter((row) => row.id !== id);
      return route.fulfill({ status: 204 });
    }
    if (request.method() === "GET" && !id) {
      return route.fulfill({ json: listed });
    }
    return route.fallback();
  });
}

test.describe("the edit events dialog keeps focus", () => {
  test("Save events keeps focus while the save runs", async ({ page }) => {
    await page.goto("/settings");
    const row = webhookList(page).getByRole("listitem").first();
    const edit = row.getByRole("button", { name: "Edit rules" });
    await pressFromKeyboard(edit);
    const dialog = page.getByRole("dialog", { name: "Edit rules" });
    await dialog
      .getByRole("switch", { name: "SERP entrant", exact: true })
      .click();
    const held = await holdRequest(
      page,
      /\/api\/backend\/webhooks\/[^/]+$/,
      "PATCH",
    );
    const save = dialog.getByRole("button", { name: "Save rules" });

    await pressFromKeyboard(save);

    await expect(save).toHaveAttribute("aria-disabled", "true");
    await expect(save).not.toHaveAttribute("disabled");
    await expect(save).toBeFocused();
    held.release();
    await expect(dialog).toBeHidden();
    await expect(edit).toBeFocused();
  });
});

test("Save rules keeps focus while a save with a rank threshold runs", async ({
  page,
}) => {
  await page.goto("/settings");
  const row = webhookList(page).getByRole("listitem").first();
  await pressFromKeyboard(row.getByRole("button", { name: "Edit rules" }));
  const dialog = page.getByRole("dialog", { name: "Edit rules" });
  const rankDropped = dialog.getByRole("switch", {
    name: "Rank dropped",
    exact: true,
  });
  if ((await rankDropped.getAttribute("aria-checked")) !== "true") {
    await rankDropped.click();
  }
  await dialog.getByRole("textbox", { name: "Rank drop positions" }).fill("12");
  const held = await holdRequest(
    page,
    /\/api\/backend\/webhooks\/[^/]+$/,
    "PATCH",
  );
  const save = dialog.getByRole("button", { name: "Save rules" });
  const patch = page.waitForRequest((request) => request.method() === "PATCH");

  await pressFromKeyboard(save);

  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toBeFocused();
  expect((await patch).postDataJSON()).toMatchObject({
    rankDropThreshold: 12,
  });
  held.release();
  await expect(dialog).toBeHidden();
});

test.describe("alert rows keep focus", () => {
  test.beforeEach(({ context }) => seedCookie(context, WEBHOOK_PAIR_COOKIE));

  test("Send test keeps focus while the test runs", async ({ page }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/webhooks\/[^/]+\/test$/,
      "POST",
    );
    await page.goto("/settings");
    const send = webhookList(page)
      .getByRole("button", { name: "Send test" })
      .first();

    await pressFromKeyboard(send);

    await expectFocusKeptWhileHeld(send, held);
  });

  test("two activations of Send test in one task send one test", async ({
    page,
  }) => {
    const posts = countPosts(page, /\/webhooks\/[^/]+\/test$/);
    await page.goto("/settings");

    const send = webhookList(page)
      .getByRole("button", { name: "Send test" })
      .first();

    await activateTwiceInOneTask(send);

    await expect.poll(() => posts.length).toBe(1);
    await expect(send).not.toHaveAttribute("aria-disabled", "true");
    expect(posts).toHaveLength(1);
  });

  test("the channel switch keeps focus while it saves", async ({ page }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/webhooks\/[^/]+$/,
      "PATCH",
    );
    await page.goto("/settings");
    const toggle = webhookList(page)
      .getByRole("switch", { name: `Toggle ${WEBHOOK_PAIR[0].url}` })
      .first();

    await (await hydrated(toggle)).focus();
    await page.keyboard.press("Space");

    await expectFocusKeptWhileHeld(toggle, held);
  });

  test("two activations of the channel switch in one task send one save", async ({
    page,
  }) => {
    const patches: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "PATCH" && /\/webhooks\//.test(request.url())) {
        patches.push(request.url());
      }
    });
    await page.goto("/settings");
    const toggle = webhookList(page)
      .getByRole("switch", { name: `Toggle ${WEBHOOK_PAIR[0].url}` })
      .first();

    await activateTwiceInOneTask(toggle);

    await expect.poll(() => patches.length).toBe(1);
    await expect(toggle).not.toHaveAttribute("aria-disabled", "true");
    expect(patches).toHaveLength(1);
  });

  test("Resend confirmation keeps focus while it sends", async ({ page }) => {
    await seedCookie(page.context(), AWAITING_ALERT_COOKIE);
    const held = await holdRequest(
      page,
      /\/api\/backend\/email-alerts\/[^/]+\/resend-confirmation$/,
      "POST",
    );
    await page.goto("/settings");
    const resend = page.getByRole("button", { name: "Resend confirmation" });

    await pressFromKeyboard(resend);

    await expectFocusKeptWhileHeld(resend, held);
  });

  test("cancelling a delete returns focus to its trash button", async ({
    page,
  }) => {
    await page.goto("/settings");
    const trash = webhookList(page)
      .getByRole("button", { name: /^Delete / })
      .first();

    await pressFromKeyboard(trash);
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(trash).toBeFocused();
  });

  test("the confirm button keeps focus while the delete runs", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/webhooks\/[^/]+$/,
      "DELETE",
      (route) =>
        route.fulfill({
          status: 500,
          json: { statusCode: 500, message: "down", error: "Server Error" },
        }),
    );
    await page.goto("/settings");
    await pressFromKeyboard(
      webhookList(page)
        .getByRole("button", { name: /^Delete / })
        .first(),
    );
    const confirm = page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(Delete|Removing…)$/ });

    await pressFromKeyboard(confirm);
    await expect(confirm).toHaveText("Removing…");

    await expectFocusKeptWhileHeld(confirm, held);
    await expect(page.getByRole("alertdialog")).toBeVisible();
  });

  test("a confirmed delete hands focus to the next row", async ({ page }) => {
    await deleteWebhooksInBrowser(page, WEBHOOK_PAIR);
    await page.goto("/settings");
    const rows = webhookList(page).getByRole("listitem");
    await expect(rows).toHaveCount(2);

    await pressFromKeyboard(
      rows.first().getByRole("button", { name: /^Delete / }),
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .press("Enter");

    await expect(rows).toHaveCount(1);
    await expect(
      rows.first().getByRole("button", { name: /^Delete / }),
    ).toBeFocused();
  });

  test("Escape keeps the delete dialog open until the delete lands", async ({
    page,
  }) => {
    await deleteWebhooksInBrowser(page, WEBHOOK_PAIR);
    const held = await holdRequest(
      page,
      /\/api\/backend\/webhooks\/[^/]+$/,
      "DELETE",
    );
    await page.goto("/settings");
    const rows = webhookList(page).getByRole("listitem");

    await pressFromKeyboard(
      rows.first().getByRole("button", { name: /^Delete / }),
    );
    await confirmIn(page, "Delete");
    await expect(page.getByRole("alertdialog")).toContainText("Removing…");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toHaveAttribute(
      "data-state",
      "open",
    );
    await expect(page.getByRole("alertdialog")).not.toHaveAttribute(
      "data-state",
      "closed",
      { timeout: 1000 },
    );
    held.release();

    await expect(rows).toHaveCount(1);
    await expect(
      rows.first().getByRole("button", { name: /^Delete / }),
    ).toBeFocused();
  });

  test("deleting the last webhook hands focus to Add webhook", async ({
    page,
  }) => {
    await deleteWebhooksInBrowser(page, WEBHOOK_PAIR);
    await page.goto("/settings");
    const trash = webhookList(page).getByRole("button", { name: /^Delete / });

    for (const remaining of [1, 0]) {
      await pressFromKeyboard(trash.first());
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete" })
        .press("Enter");
      await expect(trash).toHaveCount(remaining);
    }

    await expect(
      page.getByRole("button", { name: "Add webhook" }),
    ).toBeFocused();
  });
});

const appHeader = (page: Page) => page.getByRole("banner");

test.describe("app actions keep focus", () => {
  test("Refresh keeps focus while it refreshes and gets it back from the diff", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/refresh(\?|$)/,
      "POST",
    );
    await page.goto("/apps/app-1/metadata");
    const refresh = appHeader(page).getByRole("button", {
      name: "Refresh",
      exact: true,
    });

    await pressFromKeyboard(refresh);
    await expect(refresh).toHaveAttribute("aria-disabled", "true");
    await expect(refresh).toBeFocused();
    held.release();
    const diff = page.getByRole("dialog", { name: "Snapshot refreshed" });
    await expect(diff).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(diff).toBeHidden();
    await expect(refresh).toBeFocused();
  });

  test("Run daily keeps focus while it queues", async ({ page }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/run-daily$/,
      "POST",
    );
    await page.goto("/apps/app-1");
    const run = appHeader(page).getByRole("button", { name: "Run daily" });

    await pressFromKeyboard(run);

    await expectFocusKeptWhileHeld(run, held);
  });

  test("Refresh is inert and keeps focus while Run daily runs", async ({
    page,
  }) => {
    const refreshes = countPosts(page, /\/apps\/app-1\/refresh(\?|$)/);
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/run-daily$/,
      "POST",
    );
    await page.goto("/apps/app-1/metadata");
    await pressFromKeyboard(
      appHeader(page).getByRole("button", { name: "Run daily" }),
    );
    const refresh = appHeader(page).getByRole("button", {
      name: "Refresh",
      exact: true,
    });

    await refresh.focus();
    await expect(refresh).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Enter");
    held.release();

    await expect(refresh).not.toHaveAttribute("aria-disabled", "true");
    await expect(refresh).toBeFocused();
    expect(refreshes).toHaveLength(0);
  });
});

test.describe("generate now", () => {
  const generate = (page: Page) =>
    page.getByRole("button", { name: /^(Generate now|Generating…)$/ });

  test("keeps focus while it queues and while it follows the run", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/actions\/run$/,
      "POST",
    );
    await page.goto("/actions");

    await pressFromKeyboard(generate(page));
    await expect(generate(page)).toHaveAttribute("aria-disabled", "true");
    await expect(generate(page)).toBeFocused();
    held.release();

    await expect(generate(page)).toHaveText("Generate now");
    await expect(generate(page)).toBeFocused();
  });

  test("two activations in one task send one request", async ({ page }) => {
    const posts = countPosts(page, /\/actions\/run$/);
    await page.goto("/actions");

    await activateTwiceInOneTask(generate(page));

    await expect.poll(() => posts.length).toBe(1);
    await expect(generate(page)).toHaveText("Generate now");
    expect(posts).toHaveLength(1);
  });
});

test.describe("add competitor", () => {
  const COMPETITOR_URL = "https://apps.apple.com/us/app/sample/id987654321";
  const addButton = (page: Page) =>
    page.getByRole("button", { name: /^(Add competitor|Adding…)$/ });

  test("keeps focus while it adds and after the field clears", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/competitors$/,
      "POST",
      (route) =>
        route.fulfill({
          status: 201,
          json: { id: "comp-focus", name: "Sample" },
        }),
    );
    await page.goto("/apps/app-1/competitors");
    const field = page.getByRole("textbox", {
      name: "Competitor name or App Store URL",
    });
    await field.fill(COMPETITOR_URL);

    await pressFromKeyboard(addButton(page));
    await expect(addButton(page)).toHaveAttribute("aria-disabled", "true");
    await expect(addButton(page)).toBeFocused();
    held.release();

    await expect(field).toHaveValue("");
    await expect(addButton(page)).toHaveText("Add competitor");
    await expect(addButton(page)).toHaveAttribute("aria-disabled", "true");
    await expect(addButton(page)).toBeFocused();
  });

  test("does nothing while the field is empty", async ({ page }) => {
    const posts = countPosts(page, /\/apps\/app-1\/competitors$/);
    await page.goto("/apps/app-1/competitors");

    const submitted = page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          document
            .getElementById("competitor-search")
            ?.closest("form")
            ?.addEventListener("submit", () => resolve(), { once: true });
        }),
    );

    await pressFromKeyboard(addButton(page));
    await submitted;
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );

    await expect(addButton(page)).toBeFocused();
    await expect(addButton(page)).toHaveText("Add competitor");
    expect(posts).toHaveLength(0);
  });
});

async function removeCompetitorsInBrowser(page: Page) {
  const removed = new Set<string>();
  await page.route(
    /\/api\/backend\/apps\/app-1\/competitors(\/[^/]+)?$/,
    async (route) => {
      const request = route.request();
      const id = /\/competitors\/([^/]+)$/.exec(request.url())?.[1];
      if (request.method() === "DELETE" && id) {
        removed.add(id);
        return route.fulfill({ status: 204 });
      }
      if (request.method() !== "GET" || id) return route.fallback();
      const response = await route.fetch();
      const rows = (await response.json()) as CompetitorItem[];
      return route.fulfill({
        response,
        json: rows.filter((row) => !removed.has(row.id)),
      });
    },
  );
}

const token = (id: string, name: string): ApiTokenItem => ({
  id,
  name,
  prefix: `asob_${id}`,
  scope: "read",
  expiresAt: null,
  expired: false,
  lastUsedAt: null,
  usageCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
});

async function serveTokens(page: Page, rows: ApiTokenItem[]) {
  let listed = rows;
  await page.route(/\/api\/backend\/auth\/tokens(\/[^/]+)?$/, (route) => {
    const request = route.request();
    const id = /\/tokens\/([^/]+)$/.exec(request.url())?.[1];
    if (request.method() === "DELETE" && id) {
      listed = listed.filter((row) => row.id !== id);
      return route.fulfill({ status: 204 });
    }
    if (request.method() === "GET" && !id) {
      return route.fulfill({ json: listed });
    }
    return route.fallback();
  });
}

test.describe("removal dialogs return or hand on focus", () => {
  const competitorRemoves = (page: Page) =>
    page.getByRole("button", { name: /^Remove / });

  test("cancelling a competitor removal returns focus to its button", async ({
    page,
  }) => {
    await page.goto("/apps/app-1/competitors");
    const remove = competitorRemoves(page).first();

    await pressFromKeyboard(remove);
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(remove).toBeFocused();
  });

  test("a confirmed competitor removal hands focus to the next card", async ({
    page,
  }) => {
    await seedCookie(page.context(), CROWDED_COMPETITORS_COOKIE);
    await removeCompetitorsInBrowser(page);
    await page.goto("/apps/app-1/competitors");
    const first = competitorRemoves(page).first();
    const removedName = (await first.getAttribute("aria-label")) ?? "";
    const nextName =
      (await competitorRemoves(page).nth(1).getAttribute("aria-label")) ?? "";

    await pressFromKeyboard(first);
    await confirmIn(page, "Remove");

    await expect(page.getByRole("button", { name: removedName })).toHaveCount(
      0,
    );
    await expect(page.getByRole("button", { name: nextName })).toBeFocused();
  });

  test("removing the last competitor hands focus to the competitor field", async ({
    page,
  }) => {
    await removeCompetitorsInBrowser(page);
    await page.goto("/apps/app-1/competitors");
    await expect(competitorRemoves(page)).toHaveCount(1);

    await pressFromKeyboard(competitorRemoves(page));
    await confirmIn(page, "Remove");

    await expect(competitorRemoves(page)).toHaveCount(0);
    await expect(
      page.getByRole("textbox", { name: "Competitor name or App Store URL" }),
    ).toBeFocused();
  });

  test("cancelling a token revoke returns focus to its button", async ({
    page,
  }) => {
    await serveTokens(page, [token("t1", "ci")]);
    await page.goto("/integrations");
    const revoke = page.getByRole("button", { name: "Revoke ci" });

    await pressFromKeyboard(revoke);
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(revoke).toBeFocused();
  });

  test("Escape keeps the revoke dialog open until the revoke lands", async ({
    page,
  }) => {
    await serveTokens(page, [token("t1", "ci"), token("t2", "deploy")]);
    const held = await holdRequest(
      page,
      /\/api\/backend\/auth\/tokens\/[^/]+$/,
      "DELETE",
    );
    await page.goto("/integrations");

    await pressFromKeyboard(page.getByRole("button", { name: "Revoke ci" }));
    await confirmIn(page, "Revoke");
    await expect(page.getByRole("alertdialog")).toContainText("Revoking…");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toHaveAttribute(
      "data-state",
      "open",
    );
    await expect(page.getByRole("alertdialog")).not.toHaveAttribute(
      "data-state",
      "closed",
      { timeout: 1000 },
    );
    held.release();

    await expect(page.getByRole("button", { name: "Revoke ci" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: "Revoke deploy" }),
    ).toBeFocused();
  });

  test("a revoke hands focus to the next token, then to New token", async ({
    page,
  }) => {
    await serveTokens(page, [token("t1", "ci"), token("t2", "deploy")]);
    await page.goto("/integrations");

    await pressFromKeyboard(page.getByRole("button", { name: "Revoke ci" }));
    await confirmIn(page, "Revoke");
    await expect(page.getByRole("button", { name: "Revoke ci" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: "Revoke deploy" }),
    ).toBeFocused();

    await pressFromKeyboard(
      page.getByRole("button", { name: "Revoke deploy" }),
    );
    await confirmIn(page, "Revoke");

    await expect(page.getByRole("button", { name: "New token" })).toBeFocused();
  });
});

test.describe("import app openers get focus back", () => {
  const importDialog = (page: Page) =>
    page.getByRole("dialog", { name: "Import an app" });

  test("the sidebar entry of a workspace with no app", async ({ page }) => {
    await page.route(/\/api\/backend\/apps$/, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: [] })
        : route.fallback(),
    );
    await page.goto("/settings");
    const entry = page
      .locator('[data-sidebar="sidebar"]')
      .getByRole("button", { name: "Import app" });

    await pressFromKeyboard(entry);
    await expect(importDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(importDialog(page)).toBeHidden();
    await expect(entry).toBeFocused();
  });

  test("the switcher popover entry", async ({ page }) => {
    await page.goto("/apps/app-1");
    const switcher = page.getByRole("button", {
      name: /^Switch app, currently/,
    });

    await pressFromKeyboard(switcher);
    await page.getByRole("option", { name: "Import app", exact: true }).click();
    await expect(importDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(importDialog(page)).toBeHidden();
    await expect(switcher).toBeFocused();
  });
});

test("Import keeps focus while an import waits out a busy server", async ({
  page,
}) => {
  const held = await holdRequest(
    page,
    /\/api\/backend\/apps$/,
    "POST",
    (route) =>
      route.fulfill({
        status: 400,
        json: {
          statusCode: 400,
          error: "Bad Request",
          message: "Unrecognized store URL or id",
          path: "/apps",
          timestamp: "2026-11-18T12:00:00.000Z",
        },
      }),
  );
  await answerBusy(page, "**/api/backend/apps", "/apps", 1);
  const imports = countPosts(page, /\/api\/backend\/apps$/);
  await page.goto("/");
  await page.getByRole("button", { name: "Import app" }).click();
  await page
    .getByLabel("App name or store URL")
    .fill("https://apps.apple.com/us/app/focus-timer/id123456789");
  const submit = page.getByRole("button", { name: /^(Import|Importing…)$/ });

  await pressFromKeyboard(submit);
  await expect(page.getByText(BUSY_LINE)).toBeVisible();
  await expect.poll(() => imports.length).toBe(2);

  await expectFocusKeptWhileHeld(submit, held);
  await expect(page.locator("#import-url-error")).toHaveText(
    "Unrecognized store URL or id",
  );
});

test.describe("Track keeps focus", () => {
  const [, PLAY_MOVER] = APP_GP_SERP_MOVERS.items;
  const competitorsPath = `/api/backend/apps/${APP_GP_DETAIL.id}/competitors`;
  const moverTrack = (page: Page) =>
    page
      .getByRole("listitem")
      .filter({ hasText: PLAY_MOVER.title })
      .getByRole("button", { name: "Track" });

  test.beforeEach(({ request }) =>
    request.post(
      `http://localhost:4100/__reset/competitors/${APP_GP_DETAIL.id}`,
    ),
  );

  test("Track keeps focus while it adds a competitor", async ({ page }) => {
    const held = await holdRequest(
      page,
      new RegExp(`${competitorsPath}$`),
      "POST",
    );
    await page.goto(`/apps/${APP_GP_DETAIL.id}/rankings`);
    const track = moverTrack(page);

    await pressFromKeyboard(track);
    await becameInert(track);

    await expect(track).toBeFocused();
    await expectFocusKeptWhileHeld(track, held);
  });

  test("two activations of Track in one task send one add", async ({
    page,
  }) => {
    const adds: string[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        new URL(request.url()).pathname === competitorsPath
      ) {
        adds.push(request.url());
      }
    });
    await page.goto(`/apps/${APP_GP_DETAIL.id}/rankings`);

    await activateTwiceInOneTask(moverTrack(page));

    await expect(
      page.getByText(`Now tracking ${PLAY_MOVER.title}`).first(),
    ).toBeVisible();
    expect(adds).toHaveLength(1);
  });
});

test("the search results Track keeps focus while it adds and hands it to the store link", async ({
  page,
}) => {
  const held = await holdRequest(page, SERP_TRACK_PATH, "POST", answerTrack);
  await showTrackedAfterAdd(page);
  await page.goto("/apps/app-1/keywords?serp=kw-3");
  const row = page.locator("li#serp-row-12");
  const track = row.getByRole("button", { name: /^Track / });

  await pressFromKeyboard(track);
  await becameInert(track);
  await expect(track).toBeFocused();
  held.release();

  await expect(
    row.getByRole("link", { name: /^Open .* in the store$/ }),
  ).toBeFocused();
});

test.describe("captured day buttons", () => {
  const chartReads = (page: Page) => {
    const urls: string[] = [];
    page.on("request", (request) => {
      if (/\/api\/backend\/charts\?/.test(request.url())) {
        urls.push(request.url());
      }
    });
    return urls;
  };

  for (const { name, from, to } of [
    {
      name: "Previous captured day",
      from: TOP_CHART_DATES.at(-2) ?? "",
      to: TOP_CHART_DATES.at(-1) ?? "",
    },
    {
      name: "Next captured day",
      from: TOP_CHART_DATES[1],
      to: TOP_CHART_DATES[0],
    },
  ]) {
    test(`${name} keeps focus once it reaches the last captured day`, async ({
      page,
    }) => {
      await page.goto(`/charts?view=table&date=${from}`);
      const button = page.getByRole("button", { name, exact: true });

      await pressFromKeyboard(button);
      await expect(page).toHaveURL(new RegExp(`date=${to}`));
      await becameInert(button);
      await expect(button).toBeFocused();
      await expect(button).toHaveAttribute("aria-disabled", "true");

      const reads = chartReads(page);
      await page.keyboard.press("Enter");
      await expect(button).toBeFocused();
      await expect(page).toHaveURL(new RegExp(`date=${to}`));
      expect(reads).toEqual([]);
    });
  }
});

test("closing the search results sheet returns focus to the row that opened it", async ({
  page,
}) => {
  await page.goto("/apps/app-1/keywords");
  const opener = page.getByRole("button", {
    name: "View search results for focus timer",
    exact: true,
  });

  await pressFromKeyboard(opener);
  const sheet = page.getByRole("dialog", { name: "Search results" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
});

test("keyword import keeps focus on its button from one part to the next", async ({
  page,
}) => {
  const held = await holdRequest(
    page,
    /\/api\/backend\/apps\/app-import\/keywords\/import$/,
    "POST",
    (route) => route.continue({ url: `${route.request().url()}/preview` }),
  );
  await page.goto("/apps/app-import/keywords");
  await (
    await hydrated(page.getByRole("button", { name: "Import CSV" }).first())
  ).click();
  const dialog = page.getByRole("dialog", { name: "Import keywords from CSV" });
  const rows = Array.from({ length: 501 }, (_, index) => `focus part ${index}`);
  await dialog.getByLabel("Keyword file").setInputFiles({
    name: "parts.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(["keyword", ...rows].join("\n")),
  });
  const submit = dialog.getByRole("button", { name: /^Import(ing…| \d)/ });
  await expect(submit).toHaveAttribute("aria-disabled", "false");

  await pressFromKeyboard(submit);

  await expect(dialog.getByLabel("Keyword file")).toBeDisabled();
  await expect(
    dialog.getByRole("combobox", { name: "Keyword column" }),
  ).toBeDisabled();
  await expect(
    dialog.getByRole("switch", { name: "First row is a header" }),
  ).toBeDisabled();
  await expectFocusKeptWhileHeld(submit, held);
  await expect(dialog.getByLabel("Keyword file")).toBeEnabled();
  await expect(
    dialog.getByText("Part 2 holds lines 502 to 502."),
  ).toBeVisible();
  await expect(submit).toBeFocused();
});

test.describe("keyword bulk actions keep focus", () => {
  test.describe.configure({ mode: "serial" });

  const BULK = /\/api\/backend\/apps\/app-bulk-focus\/keywords\/bulk$/;
  const KEYWORDS = "/apps/app-bulk-focus/keywords";
  const bar = (page: Page) =>
    page.getByRole("group", { name: "Bulk keyword actions" });
  const selectAll = (page: Page) =>
    page.getByRole("checkbox", { name: "Select all keywords" });

  test.beforeEach(async ({ request }) => {
    await request.post(
      `http://localhost:${process.env.MOCK_API_PORT ?? 4100}/__reset/keywords/app-bulk-focus`,
      { failOnStatusCode: true },
    );
  });

  test("Pause keeps focus while it runs and hands it to the table", async ({
    page,
  }) => {
    const held = await holdRequest(page, BULK, "POST");
    await page.goto(KEYWORDS);
    await selectAll(page).check();
    const pause = bar(page).getByRole("button", { name: "Pause" });

    await pressFromKeyboard(pause);

    await expect(pause).toHaveAttribute("aria-disabled", "true");
    await expect(pause).not.toHaveAttribute("disabled");
    await expect(pause).toBeFocused();
    held.release();
    await expect(bar(page)).toHaveCount(0);
    await expect(selectAll(page)).toBeFocused();
  });

  test("a refused Activate keeps focus on its button", async ({
    page,
    context,
  }) => {
    await page.goto(KEYWORDS);
    await selectAll(page).check();
    await bar(page).getByRole("button", { name: "Pause" }).click();
    await expect(bar(page)).toHaveCount(0);
    await seedCookie(context, "e2e-bulk-over-quota");
    const held = await holdRequest(page, BULK, "POST");
    await selectAll(page).check();
    const activate = bar(page).getByRole("button", { name: "Activate" });

    await pressFromKeyboard(activate);
    await expect(activate).toHaveAttribute("aria-disabled", "true");
    await expect(activate).toBeFocused();
    held.release();

    await expect(activate).not.toHaveAttribute("aria-disabled", "true");
    await expect(activate).toBeFocused();
    await expect(bar(page)).toContainText("3 selected");
  });

  test("two activations of Pause in one task send one request", async ({
    page,
  }) => {
    let sent = 0;
    await page.route(BULK, (route) => {
      sent += 1;
      return route.fallback();
    });
    await page.goto(KEYWORDS);
    await selectAll(page).check();

    await activateTwiceInOneTask(
      bar(page).getByRole("button", { name: "Pause" }),
    );

    await expect(page.getByText("Paused 3 keywords")).toBeVisible();
    expect(sent).toBe(1);
  });

  test("the confirm button keeps focus while the removal runs", async ({
    page,
  }) => {
    const held = await holdRequest(page, BULK, "POST", (route) =>
      route.fulfill({
        status: 500,
        json: { statusCode: 500, message: "down", error: "Server Error" },
      }),
    );
    await page.goto(KEYWORDS);
    await selectAll(page).check();
    await pressFromKeyboard(
      bar(page).getByRole("button", { name: "Stop tracking", exact: true }),
    );
    const confirm = page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(Stop tracking|Removing…)$/ });

    await pressFromKeyboard(confirm);
    await expect(confirm).toHaveText("Removing…");

    await expectFocusKeptWhileHeld(confirm, held);
    await expect(page.getByRole("alertdialog")).toBeVisible();
  });

  test("Escape keeps the removal dialog open until the request lands", async ({
    page,
  }) => {
    const held = await holdRequest(page, BULK, "POST");
    await page.goto(KEYWORDS);
    await page.getByRole("checkbox", { name: "Select focus timer" }).check();
    await pressFromKeyboard(
      bar(page).getByRole("button", { name: "Stop tracking", exact: true }),
    );
    const confirm = page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(Stop tracking|Removing…)$/ });
    await pressFromKeyboard(confirm);
    await expect(confirm).toHaveText("Removing…");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toBeVisible();

    held.release();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(selectAll(page)).toBeFocused();
  });

  test("Tag stays focusable and does not open while a bulk request runs", async ({
    page,
  }) => {
    const held = await holdRequest(page, BULK, "POST");
    await page.goto(KEYWORDS);
    await selectAll(page).check();
    await pressFromKeyboard(bar(page).getByRole("button", { name: "Pause" }));
    const tag = bar(page).getByRole("button", { name: "Tag", exact: true });
    await expect(tag).toHaveAttribute("aria-disabled", "true");

    await pressFromKeyboard(tag);

    await expect(tag).toBeFocused();
    await expect(
      page.getByRole("dialog", { name: "Tag keywords" }),
    ).toHaveCount(0);
    held.release();
  });
});

test.describe("chart image controls keep focus", () => {
  const rankingsChart = (page: Page) =>
    page.getByRole("region", { name: "Keyword rank positions" });

  for (const name of [
    "Copy image of the rankings chart",
    "Download PNG of the rankings chart",
  ]) {
    test(`${name} keeps focus while the picture is drawn`, async ({ page }) => {
      const held = await holdRender(page);
      await page.goto("/apps/app-1/rankings");
      await expect(rankingsChart(page)).toBeVisible();
      const control = page.getByRole("button", { name, exact: true });

      await pressFromKeyboard(control);

      await expectFocusKeptWhileHeld(control, held);
    });
  }

  test("two activations of Download PNG in one task save one picture", async ({
    page,
  }) => {
    const saved: string[] = [];
    page.on("download", (file) => saved.push(file.suggestedFilename()));
    await page.goto("/apps/app-1/rankings");
    const control = page.getByRole("button", {
      name: "Download PNG of the rankings chart",
      exact: true,
    });

    await activateTwiceInOneTask(control);

    await expect.poll(() => saved.length).toBe(1);
    await expect(control).not.toHaveAttribute("aria-disabled", "true");
    expect(saved).toHaveLength(1);
  });

  test("the share card's Copy image keeps focus while the card is drawn", async ({
    page,
  }) => {
    const held = await holdRender(page);
    await page.goto("/apps/app-1/rankings");
    await (
      await hydrated(
        page.getByRole("button", { name: "Share the rankings chart" }),
      )
    ).click();
    const dialog = page.getByRole("dialog", {
      name: "Share the rankings chart",
    });
    await expect(dialog.getByRole("img")).not.toHaveAttribute(
      "aria-busy",
      "true",
    );
    const control = dialog.getByRole("button", { name: "Copy image" });

    await pressFromKeyboard(control);

    await expectFocusKeptWhileHeld(control, held);
  });

  test("the position history share dialog keeps focus while the card is drawn", async ({
    page,
  }) => {
    const held = await holdRender(page);
    await page.goto("/apps/app-1/keywords");
    await (
      await hydrated(
        page.getByRole("button", { name: /^Position history: focus timer/ }),
      )
    ).click();
    const share = page.getByRole("button", {
      name: "Share the position history of focus timer",
      exact: true,
    });
    await (await hydrated(share)).click();
    const dialog = page.getByRole("dialog", {
      name: "Share the position history of focus timer",
    });
    await expect(dialog.getByRole("img")).not.toHaveAttribute(
      "aria-busy",
      "true",
    );
    const control = dialog.getByRole("button", { name: "Copy image" });

    await pressFromKeyboard(control);

    await expectFocusKeptWhileHeld(control, held);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(share).toBeFocused();
  });

  test("the position history icon keeps focus while the picture is drawn", async ({
    page,
  }) => {
    const held = await holdRender(page);
    await page.goto("/apps/app-1/keywords");
    await (
      await hydrated(
        page.getByRole("button", { name: /^Position history: focus timer/ }),
      )
    ).click();
    const control = page.getByRole("button", {
      name: "Copy image of the position history of focus timer",
      exact: true,
    });

    await pressFromKeyboard(control);

    await expectFocusKeptWhileHeld(control, held);
  });
});

test.describe("the embedded checkout retry keeps focus", () => {
  test("keeps Try again focused while a retry runs and hands focus to the form", async ({
    page,
  }) => {
    await openEmbedded(page);
    await page.unroute("**/api/backend/billing/checkout");
    const refused = fulfillJson(409, {
      statusCode: 409,
      error: "Conflict",
      message: "A checkout is already being opened. Try again.",
      path: "/billing/checkout",
      timestamp: new Date().toISOString(),
    });
    const answers = [
      refused,
      refused,
      fulfillJson(200, {
        url: "http://localhost:3000/?checkout=complete",
        clientSecret: "cs_after_retry",
      }),
    ];
    const held: { release: () => void }[] = [];
    await page.route("**/api/backend/billing/checkout", async (route) => {
      const answer = answers.shift() ?? refused;
      if (answers.length < 2) {
        await new Promise<void>((resolve) => held.push({ release: resolve }));
      }
      await route.fulfill(answer);
    });

    await page.goto("/upgrade");
    const retry = page.getByRole("button", { name: "Try again" });
    await pressFromKeyboard(retry);
    await expect(retry).toHaveAttribute("aria-disabled", "true");
    await expect(retry).toBeFocused();
    const payment = page.getByRole("region", { name: "Payment" });
    await expect(payment.getByRole("status")).toHaveText("Opening checkout…");
    await expect(payment.getByRole("alert")).toHaveCount(0);
    await expect.poll(() => held.length).toBe(1);
    held[0].release();
    await expect(retry).not.toHaveAttribute("aria-disabled", "true");
    await expect(retry).toBeFocused();
    await expect(payment.getByRole("alert")).toHaveText(
      "A checkout is already being opened. Try again.",
    );

    await page.keyboard.press("Enter");
    await expect(retry).toHaveAttribute("aria-disabled", "true");
    await expect.poll(() => held.length).toBe(2);
    held[1].release();
    const form = page.getByRole("region", {
      name: "Stripe checkout for Indie, monthly",
    });
    await expect(form).toHaveAttribute("data-mounted", "cs_after_retry");
    await expect(form).toBeFocused();
  });
});

test("Load more keeps focus while the next alerts load and hands it to the end", async ({
  page,
}) => {
  const held = await holdRequest(
    page,
    /\/api\/backend\/alerts\/events\?.*cursor=/,
    "GET",
  );
  await page.goto("/alerts");
  const loadMore = page.getByRole("button", { name: "Load more" });

  await pressFromKeyboard(loadMore);

  await expect(loadMore).toHaveAttribute("aria-disabled", "true");
  await expect(loadMore).not.toHaveAttribute("disabled");
  await expect(loadMore).toBeFocused();
  held.release();
  await expect(page.locator('[data-slot="feed-end"]')).toBeFocused();
});

test.describe("the keyword breakdown returns focus to the button that opened it", () => {
  const openerOf = (page: Page, table: RegExp) =>
    page
      .getByRole("table", { name: table })
      .getByRole("button", { name: "pomodoro, why apps rank" })
      .first();

  for (const [where, table] of [
    ["a gap row", /^Keyword/],
    ["the matrix", /compared with each tracked competitor/],
  ] as const) {
    test(`from ${where}`, async ({ page }) => {
      await page.goto("/apps/app-1/competitors?gaps=threats");
      await page.waitForLoadState("networkidle");
      const opener = openerOf(page, table);

      await opener.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("dialog", { name: "Why apps rank for this keyword" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");

      await expect(opener).toBeFocused();
    });
  }
});

test("hiding the checklist keeps focus on the confirm action while it saves", async ({
  page,
  context,
}) => {
  await seedChecklist(context, "partial");
  await page.goto("/apps/app-1");
  await (
    await hydrated(
      page.getByRole("button", { name: /done in the setup checklist$/ }),
    )
  ).click();
  await page
    .getByRole("dialog", { name: "Setup checklist" })
    .getByRole("button", { name: "Hide checklist" })
    .click();
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^(Hide checklist|Hiding…)$/ });
  const held = await holdRequest(page, /\/workspace\/checklist$/, "PATCH");

  await pressFromKeyboard(confirm);
  await expect(confirm).toHaveAttribute("aria-disabled", "true");
  await expect(confirm).toBeFocused();
  held.release();

  await expect(page.locator("#main-content")).toBeFocused();
});

test("the checklist switch keeps focus while it saves", async ({
  page,
  context,
}) => {
  await seedChecklist(context, "partial");
  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Show the setup checklist" });
  const held = await holdRequest(page, /\/workspace\/checklist$/, "PATCH");

  await (await hydrated(toggle)).focus();
  await page.keyboard.press("Space");

  await expectFocusKeptWhileHeld(toggle, held);
});

test("a goal keeps focus while its save runs", async ({ page, context }) => {
  await startedSetup(context, "app-1");
  await seedChecklist(context, "partial");
  await page.goto("/apps/app-1/setup");
  const research = page
    .getByRole("group", { name: "What would you like to get done?" })
    .getByRole("button", { name: /^Research an idea/ });
  const held = await holdRequest(page, /\/workspace\/checklist$/, "PATCH");

  await pressFromKeyboard(research);

  await expectFocusKeptWhileHeld(research, held);
});

test.describe("keyword discovery controls keep focus", () => {
  test.describe.configure({ mode: "serial" });

  const discovered = (state = "") =>
    `/apps/${DISCOVERY_FOCUS_APP}/keywords?tab=discovered${state}`;
  const write = (action: string) =>
    new RegExp(
      `/api/backend/apps/${DISCOVERY_FOCUS_APP}/keyword-discoveries/${action}$`,
    );

  test.beforeEach(({ request }) =>
    request.post(
      `${MOCK_API_URL}/__reset/keyword-discoveries/${DISCOVERY_FOCUS_APP}`,
      { failOnStatusCode: true },
    ),
  );

  test("Refresh keeps focus while its request runs", async ({ page }) => {
    const held = await holdRequest(page, write("refresh"), "POST");
    await page.goto(discovered());
    const refresh = page.getByRole("button", {
      name: "Refresh discoveries",
    });

    await pressFromKeyboard(refresh);

    await expectFocusKeptWhileHeld(refresh, held);
  });

  test("Auto-track ranked keeps focus while its request runs", async ({
    page,
  }) => {
    const held = await holdRequest(page, write("settings"), "PATCH");
    await page.goto(discovered());
    const toggle = page.getByRole("switch", { name: "Auto-track ranked" });

    await pressFromKeyboard(toggle);

    await expectFocusKeptWhileHeld(toggle, held);
  });

  for (const name of ["Track recommended", "Track all ranked"]) {
    test(`${name} keeps focus while its request runs`, async ({ page }) => {
      const held = await holdRequest(page, write("track"), "POST");
      await page.goto(discovered());
      const bulk = page.getByRole("button", { name: new RegExp(`^${name}`) });

      await pressFromKeyboard(bulk);

      await expect(bulk).toHaveAttribute("aria-disabled", "true");
      await expect(bulk).toBeFocused();
      held.release();
      await page.waitForLoadState("networkidle");
      await expect(bulk).toBeFocused();
    });
  }

  for (const action of ["Track", "Dismiss"]) {
    test(`${action} hands focus to the next row once its row leaves`, async ({
      page,
    }) => {
      const held = await holdRequest(
        page,
        write(action === "Track" ? "track" : "dismiss"),
        "POST",
      );
      await page.goto(discovered());
      const leaving = page.getByRole("button", {
        name: `${action} pomodoro clock`,
        exact: true,
      });

      await pressFromKeyboard(leaving);

      await expect(leaving).toHaveAttribute("aria-disabled", "true");
      await expect(leaving).toBeFocused();
      held.release();
      await expect(
        page.getByRole("button", { name: `${action} deep work`, exact: true }),
      ).toBeFocused();
    });
  }

  test("the last row hands focus to the panel heading", async ({ page }) => {
    await page.goto(discovered("&state=opportunity"));

    await pressFromKeyboard(
      page.getByRole("button", { name: "Dismiss study planner", exact: true }),
    );

    await expect(
      page.getByRole("heading", { name: "Discovered keywords" }),
    ).toBeFocused();
  });
});

test.describe("suggestion ticks keep focus", () => {
  const app = APP_TICKS_FOCUS_ID;

  test("Track selected on the suggestions keeps focus while it tracks and after the ticks clear", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      new RegExp(`/api/backend/apps/${app}/keywords$`),
      "POST",
      (route) => route.fulfill(fulfillJson(201, [])),
    );
    await page.goto(`/apps/${app}/keywords?tab=discovered`);
    await page
      .getByRole("button", { name: "Suggestions", exact: true })
      .click();
    const suggestions = page.locator('[data-slot="card"]').filter({
      has: page.getByRole("heading", { name: "Suggestions", exact: true }),
    });
    await suggestions.getByRole("checkbox", { name: "deep focus" }).check();
    const track = suggestions.getByRole("button", {
      name: /^Track (1 )?selected$/,
    });

    await pressFromKeyboard(track);
    await expect(track).toHaveAttribute("aria-disabled", "true");
    await expect(track).toBeFocused();
    held.release();

    await expect(
      page.getByText("Tracking 1 keyword. Positions arrive within minutes."),
    ).toBeVisible();
    await expect(track).toHaveAccessibleName("Track selected");
    await expect(track).toBeFocused();
    expect(await focusLeftForBody(page)).toBe(false);
  });

  test("Find ideas keeps focus while the deep search starts and hands it to the heading", async ({
    page,
  }) => {
    const spider = new RegExp(`/api/backend/apps/${app}/keywords/spider`);
    await page.route(spider, (route) =>
      route.request().method() === "GET"
        ? route.fulfill(
            fulfillJson(200, {
              term: "focus timer",
              probesDone: 0,
              probesTotal: 27,
              complete: false,
              suggestions: [],
            }),
          )
        : route.fallback(),
    );
    const held = await holdRequest(page, spider, "POST", (route) =>
      route.fulfill(fulfillJson(202, { enqueued: 27 })),
    );
    await page.goto(`/apps/${app}/keywords`);
    const menu = page.getByRole("button", {
      name: "Keyword actions for focus timer",
      exact: true,
    });
    await (await hydrated(menu)).click();
    await page.getByRole("menuitem", { name: "Ideas" }).click();
    const find = page.getByRole("button", { name: "Find ideas" });

    await pressFromKeyboard(find);
    await expect(find).toHaveAttribute("aria-disabled", "true");
    await expect(find).toBeFocused();
    held.release();

    await expect(find).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Ideas for “focus timer”" }),
    ).toBeFocused();
    expect(await focusLeftForBody(page)).toBe(false);
  });
});

test.describe("the keyword inspector keeps focus", () => {
  type Inspection = ReturnType<typeof requestInspection>;

  const INSPECTIONS = "**/api/backend/keyword-inspections";
  const ONE_INSPECTION = /\/api\/backend\/keyword-inspections\/[^/?]+$/;
  const STARTED = /\/api\/backend\/keyword-inspections$/;

  const pendingOf = (keyword: string, id: string): Inspection => ({
    ...requestInspection({ keyword, store: "APP_STORE", country: "us" }),
    id,
  });

  const settledOf = (keyword: string, id: string): Inspection => {
    const pending = requestInspection({
      keyword,
      store: "APP_STORE",
      country: "us",
    });
    readInspection(pending.id);
    const settled = readInspection(pending.id);
    if (!settled) throw new Error(`No inspection of ${keyword}`);
    return { ...settled, id };
  };

  const serve = async (page: Page, list: () => readonly Inspection[]) => {
    await page.route(INSPECTIONS, (route) =>
      route.request().method() === "GET"
        ? route.fulfill(fulfillJson(200, { items: list() }))
        : route.fallback(),
    );
    await page.route(ONE_INSPECTION, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const id = new URL(route.request().url()).pathname.split("/").pop();
      const found = list().find((inspection) => inspection.id === id);
      return route.fulfill(
        found ? fulfillJson(200, found) : fulfillJson(404, {}),
      );
    });
  };

  const inspectUrl = (inspection: Inspection) =>
    `/inspect?id=${inspection.id}&keyword=${encodeURIComponent(inspection.keyword)}&store=${inspection.store}&country=${inspection.country}`;

  test("Inspect keeps focus while the inspection starts and after the URL changes", async ({
    page,
  }) => {
    const started = pendingOf("focus inspect", "focus-inspect-1");
    const known: Inspection[] = [];
    await serve(page, () => known);
    const held = await holdRequest(page, STARTED, "POST", (route) => {
      known.push(started);
      return route.fulfill(fulfillJson(202, started));
    });

    await page.goto("/inspect");
    await page.getByLabel("Keyword", { exact: true }).fill("Focus Inspect");
    const submit = page
      .getByRole("form", { name: "Inspect a keyword" })
      .getByRole("button", { name: /^(Inspect|Starting…)$/ });
    await pressFromKeyboard(submit);

    await expectFocusKeptWhileHeld(submit, held);
    await expect(page).toHaveURL(/[?&]id=focus-inspect-1/);
    await expect(submit).toBeFocused();
  });

  test("Try again on a failed inspection keeps focus while the retry starts", async ({
    page,
  }) => {
    const failed = settledOf(FAILING_KEYWORD, "focus-failed-1");
    const again = { ...failed, id: "focus-failed-2" };
    const known: Inspection[] = [failed];
    await serve(page, () => known);
    const held = await holdRequest(page, STARTED, "POST", (route) => {
      known.push(again);
      return route.fulfill(fulfillJson(202, again));
    });

    await page.goto(inspectUrl(failed));
    const retry = page
      .getByRole("alert")
      .filter({ hasText: "This inspection did not finish." })
      .getByRole("button");
    await pressFromKeyboard(retry);

    await expectFocusKeptWhileHeld(retry, held);
    await expect(page).toHaveURL(/[?&]id=focus-failed-2/);
    await expect(retry).toBeFocused();
  });

  test("a suggestion chip keeps focus while its inspection starts and runs", async ({
    page,
  }) => {
    const inspected = settledOf("focus hop", "focus-hop-1");
    const hop = pendingOf("focus hop app", "focus-hop-2");
    const known: Inspection[] = [inspected];
    await serve(page, () => known);
    const held = await holdRequest(page, STARTED, "POST", (route) => {
      known.push(hop);
      return route.fulfill(fulfillJson(202, hop));
    });

    await page.goto(inspectUrl(inspected));
    const chip = page
      .getByRole("region", { name: /^Next from/ })
      .getByRole("listitem")
      .filter({ hasText: "focus hop app" })
      .getByRole("button");
    await expect(chip).toHaveAccessibleName("Inspect focus hop app");
    await pressFromKeyboard(chip);

    await expect(chip).toHaveAttribute("aria-disabled", "true");
    await expect(chip).toBeFocused();
    held.release();
    await expect(chip).toHaveAccessibleName("Inspecting focus hop app");
    await expect(chip).toBeFocused();
  });
});

const refuse = (route: Route) =>
  route.fulfill(
    fulfillJson(500, {
      statusCode: 500,
      error: "Server Error",
      message: "down",
      path: new URL(route.request().url()).pathname,
      timestamp: new Date().toISOString(),
    }),
  );

const focusLeftForBody = (page: Page) =>
  page.evaluate(() => document.activeElement === document.body);

test.describe("action center row controls keep focus", () => {
  const row = (page: Page, id: string) => page.locator(`[id='action-${id}']`);

  async function holdActionUpdate(page: Page, id: string) {
    let applied: ActionUpdateRequest | null = null;
    await page.route(/\/api\/backend\/actions(\?.*)?$/, async (route) => {
      const update = applied;
      if (route.request().method() !== "GET" || update === null) {
        return route.fallback();
      }
      const list: ActionListResult = await (await route.fetch()).json();
      return route.fulfill({
        json: {
          ...list,
          items: list.items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  status: update.status,
                  snoozedUntil:
                    update.status === "SNOOZED"
                      ? (update.snoozedUntil ?? null)
                      : null,
                }
              : item,
          ),
        },
      });
    });
    return holdRequest(
      page,
      new RegExp(`/api/backend/actions/${id}$`),
      "PATCH",
      (route) => {
        applied = route.request().postDataJSON() as ActionUpdateRequest;
        return route.fulfill({ json: {} });
      },
    );
  }

  for (const [id, item] of [
    ["act-uncovered", "Snooze 7 days"],
    ["act-snoozed", "Wake now"],
  ] as const) {
    test(`${item} from the row menu keeps focus on the menu while it saves`, async ({
      page,
    }) => {
      await page.goto("/actions");
      const menu = row(page, id).getByRole("button", {
        name: /^More actions for /,
      });
      const held = await holdActionUpdate(page, id);

      await pressFromKeyboard(menu);
      await page.getByRole("menuitem", { name: item }).press("Enter");

      await expectFocusKeptWhileHeld(menu, held);
      await page.waitForLoadState("networkidle");
      await expect(menu).toBeFocused();
    });
  }

  const startHere = (page: Page) =>
    page.getByRole("region", { name: "Start here", exact: true });
  const TOP_ACTION = 'Add "habit tracker" to your metadata';
  const NEXT_ACTION = 'Defend "streak counter": 2 new apps in the top 10';

  for (const [control, item] of [
    ["Done", null],
    ["Snooze", "7 days"],
  ] as const) {
    test(`${control} in Start here hands focus to the next action it shows`, async ({
      page,
    }) => {
      await page.goto("/actions");
      const start = startHere(page);
      const next = start.getByText(NEXT_ACTION, { exact: true });
      const held = await holdActionUpdate(page, "act-uncovered");

      await expect(start.getByText(TOP_ACTION, { exact: true })).toBeVisible();
      await pressFromKeyboard(
        start.getByRole("button", { name: control, exact: true }),
      );
      if (item) await page.getByRole("menuitem", { name: item }).press("Enter");

      await expect(next).toBeFocused();
      held.release();
      await page.waitForLoadState("networkidle");
      await expect(next).toBeFocused();
      expect(await focusLeftForBody(page)).toBe(false);
    });
  }

  test("a refused snooze in Start here keeps focus on the action it brings back", async ({
    page,
  }) => {
    await page.goto("/actions");
    const start = startHere(page);
    const held = await holdRequest(
      page,
      /\/api\/backend\/actions\/act-uncovered$/,
      "PATCH",
      refuse,
    );

    await pressFromKeyboard(
      start.getByRole("button", { name: "Snooze", exact: true }),
    );
    await page.getByRole("menuitem", { name: "7 days" }).press("Enter");
    await expect(start.getByText(NEXT_ACTION, { exact: true })).toBeFocused();
    held.release();

    await expect(start.getByText(TOP_ACTION, { exact: true })).toBeFocused();
    expect(await focusLeftForBody(page)).toBe(false);
  });

  test("Done on the last open action hands focus to the search field", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      { name: CROWDED_COOKIE, value: "1", url: "http://localhost:3000" },
    ]);
    await page.goto("/apps/app-2/actions");
    const held = await holdActionUpdate(page, "act-crowd-3");

    await pressFromKeyboard(
      startHere(page).getByRole("button", { name: "Done", exact: true }),
    );

    const search = page.getByRole("textbox", { name: "Search actions" });
    await expect(search).toBeFocused();
    held.release();
    await expect(startHere(page)).toHaveCount(0);
    await expect(search).toBeFocused();
    expect(await focusLeftForBody(page)).toBe(false);
  });

  test("a busy row menu stays shut", async ({ page }) => {
    await page.goto("/actions");
    const menu = row(page, "act-uncovered").getByRole("button", {
      name: /^More actions for /,
    });
    const held = await holdActionUpdate(page, "act-uncovered");

    await pressFromKeyboard(menu);
    await page.getByRole("menuitem", { name: "Snooze 7 days" }).press("Enter");
    await expect(menu).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Enter");

    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(menu).toBeFocused();
    held.release();
  });
});

test.describe("metadata controls keep focus", () => {
  const localizations = (page: Page) =>
    page.getByRole("region", { name: "App Store localizations" });
  const spanish = "/apps/app-1/metadata?fieldLocale=es-MX";
  const LOCALIZATIONS = /\/api\/backend\/apps\/app-1\/localizations$/;

  async function openSaveReview(page: Page) {
    await page.goto(spanish);
    const editor = page.getByRole("textbox", {
      name: "Spanish (Mexico) keyword field",
    });
    await (await hydrated(editor)).fill("temporizador,enfoque,reloj");
    await localizations(page)
      .getByRole("button", { name: "Save keyword field" })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Save the Spanish (Mexico) keyword field",
    });
    await expect(dialog).toBeVisible();
    return dialog;
  }

  const holdSave = (page: Page) =>
    holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/keyword-fields\/es-MX$/,
      "PUT",
      refuse,
    );

  test("Save keyword field keeps focus while the field is checked", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/keyword-fields\/es-MX\/preview$/,
      "POST",
      refuse,
    );
    await page.goto(spanish);
    await (
      await hydrated(
        page.getByRole("textbox", { name: "Spanish (Mexico) keyword field" }),
      )
    ).fill("temporizador,enfoque,reloj");
    const save = localizations(page).getByRole("button", {
      name: /^(Save keyword field|Saving…)$/,
    });

    await pressFromKeyboard(save);

    await expectFocusKeptWhileHeld(save, held);
    await expect(localizations(page).getByRole("alert")).toHaveText("down");
  });

  test("the save review confirm keeps focus while the save runs", async ({
    page,
  }) => {
    const dialog = await openSaveReview(page);
    const held = await holdSave(page);
    const confirm = dialog.getByRole("button", {
      name: /^(Save and track|Saving…)$/,
    });

    await pressFromKeyboard(confirm);
    await expect(confirm).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();

    await expectFocusKeptWhileHeld(confirm, held);
    await expect(dialog.getByRole("alert")).toHaveText("down");
  });

  test("the save review Cancel stays focusable and keeps the dialog while the save runs", async ({
    page,
  }) => {
    const dialog = await openSaveReview(page);
    const held = await holdSave(page);
    const cancel = dialog.getByRole("button", { name: "Cancel" });

    await pressFromKeyboard(
      dialog.getByRole("button", { name: "Save and track" }),
    );
    await expect(cancel).toHaveAttribute("aria-disabled", "true");
    await cancel.focus();
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    held.release();

    await expect(dialog.getByRole("alert")).toHaveText("down");
    await expect(cancel).not.toHaveAttribute("aria-disabled", "true");
    await cancel.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(
      localizations(page).getByRole("button", { name: "Save keyword field" }),
    ).toBeFocused();
  });

  test("Find localizations keeps focus while it queues", async ({ page }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/localizations\/detect$/,
      "POST",
      (route) => route.fulfill(fulfillJson(202, { queued: 0 })),
    );
    await page.goto("/apps/app-1/metadata");
    const find = localizations(page).getByRole("button", {
      name: "Find localizations",
    });

    await pressFromKeyboard(find);

    await expectFocusKeptWhileHeld(find, held);
  });

  test("an unlisted Add keeps focus while it adds", async ({ page }) => {
    const held = await holdRequest(page, LOCALIZATIONS, "POST", refuse);
    await page.goto("/apps/app-1/metadata");
    const add = localizations(page).getByRole("button", {
      name: "Add Arabic",
    });

    await pressFromKeyboard(add);

    await expectFocusKeptWhileHeld(add, held);
    await expect(localizations(page).getByRole("alert")).toHaveText("down");
  });

  test("the remove confirmation keeps focus and stays open while it removes", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/localizations\/es-MX$/,
      "DELETE",
      refuse,
    );
    await page.goto(spanish);
    const opener = localizations(page).getByRole("button", {
      name: "Remove localization",
    });

    await pressFromKeyboard(opener);
    const dialog = page.getByRole("alertdialog", {
      name: "Remove Spanish (Mexico)?",
    });
    const confirm = dialog.getByRole("button", {
      name: /^(Remove|Removing…)$/,
    });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    await confirm.press("Enter");
    await expect(confirm).toHaveAttribute("aria-disabled", "true");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Escape");
    await cancel.focus();
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    held.release();

    await expect(confirm).not.toHaveAttribute("aria-disabled", "true");
    await cancel.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  async function serveLocalizations(
    page: Page,
    change: (listed: AppLocalizationsResult) => AppLocalizationsResult,
  ) {
    const listed: AppLocalizationsResult = await (
      await page.request.get("/api/backend/apps/app-1/localizations")
    ).json();
    let changed = false;
    await page.route(LOCALIZATIONS, (route) =>
      changed && route.request().method() === "GET"
        ? route.fulfill({ json: change(listed) })
        : route.fallback(),
    );
    return () => {
      changed = true;
    };
  }

  test("a confirmed removal hands focus to the localization before it", async ({
    page,
  }) => {
    const remove = await serveLocalizations(page, (listed) => ({
      ...listed,
      localizations: listed.localizations.filter(
        (item) => item.localization !== "es-MX",
      ),
    }));
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/localizations\/es-MX$/,
      "DELETE",
      (route) => {
        remove();
        return route.fulfill({ status: 204 });
      },
    );
    await page.goto(spanish);

    await pressFromKeyboard(
      localizations(page).getByRole("button", { name: "Remove localization" }),
    );
    await confirmIn(page, "Remove");
    held.release();

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(
      localizations(page).getByRole("button", { name: /^Polish/ }),
    ).toBeFocused();
  });

  test("an unlisted Add hands focus to the localization it adds", async ({
    page,
  }) => {
    const arabic: AppLocalizationItem = {
      localization: "ar",
      origin: "manual",
      phrases: [],
      charactersUsed: 0,
      charactersLimit: 100,
      readBy: [{ country: "us", role: "additional", home: true }],
      updatedAt: null,
    };
    const add = await serveLocalizations(page, (listed) => ({
      ...listed,
      localizations: [...listed.localizations, arabic],
    }));
    const held = await holdRequest(page, LOCALIZATIONS, "POST", (route) => {
      add();
      return route.fulfill(fulfillJson(201, arabic));
    });
    await page.goto("/apps/app-1/metadata");

    await pressFromKeyboard(
      localizations(page).getByRole("button", { name: "Add Arabic" }),
    );
    held.release();

    await expect(page.getByText("Added Arabic")).toBeVisible();
    await expect(
      localizations(page).getByRole("button", { name: /^Arabic/ }),
    ).toBeFocused();
  });

  test("an unlisted Add leaves focus where the user moved it while adding", async ({
    page,
  }) => {
    const arabic: AppLocalizationItem = {
      localization: "ar",
      origin: "manual",
      phrases: [],
      charactersUsed: 0,
      charactersLimit: 100,
      readBy: [{ country: "us", role: "additional", home: true }],
      updatedAt: null,
    };
    const add = await serveLocalizations(page, (listed) => ({
      ...listed,
      localizations: [...listed.localizations, arabic],
    }));
    const held = await holdRequest(page, LOCALIZATIONS, "POST", (route) => {
      add();
      return route.fulfill(fulfillJson(201, arabic));
    });
    await page.goto("/apps/app-1/metadata");
    const find = localizations(page).getByRole("button", {
      name: "Find localizations",
    });

    await pressFromKeyboard(
      localizations(page).getByRole("button", { name: "Add Arabic" }),
    );
    await find.focus();
    held.release();

    await expect(page.getByText("Added Arabic")).toBeVisible();
    await expect(
      localizations(page).getByRole("button", { name: /^Arabic/ }),
    ).toBeVisible();
    await expect(find).toBeFocused();
  });

  test.describe("Generate drafts", () => {
    test.beforeEach(({ context }) => seedCookie(context, "e2e_metadata_ai"));

    test("keeps focus while the drafts are written", async ({ page }) => {
      const held = await holdRequest(
        page,
        /\/api\/backend\/apps\/app-1\/metadata\/assistant$/,
        "POST",
      );
      await page.goto("/apps/app-1/metadata");
      const generate = page.getByRole("button", { name: "Generate drafts" });

      await pressFromKeyboard(generate);

      await expect(generate).toHaveAttribute("aria-disabled", "true");
      await expect(generate).toBeFocused();
      held.release();
      const regenerate = page.getByRole("button", { name: "Regenerate" });
      await expect(regenerate).not.toHaveAttribute("aria-disabled", "true");
      await expect(regenerate).toBeFocused();
    });
  });
});

test.describe("settings controls keep focus", () => {
  test("Flush now keeps focus while it flushes", async ({ page }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/alerts\/flush$/,
      "POST",
      (route) =>
        route.fulfill(
          fulfillJson(200, { flushed: 0, channels: 0, notifications: 0 }),
        ),
    );
    await page.goto("/settings");
    const flush = page.getByRole("button", { name: "Flush now" });

    await pressFromKeyboard(flush);

    await expectFocusKeptWhileHeld(flush, held);
    await expect(page.getByText("Nothing to flush")).toBeVisible();
  });

  test("Manage billing keeps focus while the portal opens", async ({
    page,
  }) => {
    await routePlan(page, TRIALING_PLAN);
    const held = await holdRequest(
      page,
      /\/api\/backend\/billing\/portal$/,
      "POST",
      refuse,
    );
    await page.goto("/settings");
    const manage = page.getByRole("button", { name: "Manage billing" });

    await pressFromKeyboard(manage);

    await expectFocusKeptWhileHeld(manage, held);
  });

  test("Send invitation keeps focus while it sends", async ({ page }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/workspace\/invites$/,
      "POST",
      refuse,
    );
    await page.goto("/settings");
    await pressFromKeyboard(
      page.getByRole("button", { name: "Invite member" }),
    );
    const dialog = page.getByRole("dialog", { name: "Invite a member" });
    await dialog.getByLabel("Email").fill("new@example.com");
    const send = dialog.getByRole("button", { name: "Send invitation" });

    await pressFromKeyboard(send);

    await expectFocusKeptWhileHeld(send, held);
    await expect(dialog.getByText("down")).toBeVisible();
  });

  for (const [name, id, path] of [
    ["Remove teammate@example.com", "u2", "members"],
    ["Revoke the invitation for pending@example.com", "inv1", "invites"],
  ] as const) {
    test(`${name} keeps focus while it runs, then hands it to Invite member`, async ({
      page,
    }) => {
      let removed: string | null = null;
      await page.route(/\/api\/backend\/workspace\/team$/, async (route) => {
        const team: WorkspaceTeam = await (await route.fetch()).json();
        return route.fulfill({
          json: {
            members: team.members.filter((member) => member.id !== removed),
            invites: team.invites.filter((invite) => invite.id !== removed),
          },
        });
      });
      const held = await holdRequest(
        page,
        new RegExp(`/api/backend/workspace/${path}/${id}$`),
        "DELETE",
        (route) => {
          removed = id;
          return route.fulfill({ status: 204 });
        },
      );
      await page.goto("/settings");
      const control = page.getByRole("button", { name });

      await pressFromKeyboard(control);
      await expect(control).toHaveAttribute("aria-disabled", "true");
      await expect(control).toBeFocused();
      held.release();

      await expect(control).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Invite member" }),
      ).toBeFocused();
    });
  }

  test.describe("workspace deletion", () => {
    const workspace = (page: Page) =>
      page.getByRole("region", { name: "Workspace" });

    for (const close of ["Escape", "Keep workspace"] as const) {
      test(`closing the deletion dialog with ${close} returns focus to its opener`, async ({
        page,
      }) => {
        await page.goto("/settings#workspace");
        const opener = workspace(page).getByRole("button", {
          name: "Delete workspace",
        });

        await pressFromKeyboard(opener);
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toBeVisible();
        if (close === "Escape") await page.keyboard.press("Escape");
        else await dialog.getByRole("button", { name: close }).press("Enter");

        await expect(dialog).toBeHidden();
        await expect(opener).toBeFocused();
      });
    }

    test("the confirm keeps focus while it schedules, then hands it to Cancel deletion", async ({
      page,
    }) => {
      const held = await holdRequest(
        page,
        /\/api\/backend\/account\/deletion$/,
        "POST",
      );
      await page.goto("/settings#workspace");
      await pressFromKeyboard(
        workspace(page).getByRole("button", { name: "Delete workspace" }),
      );
      const dialog = page.getByRole("alertdialog");
      await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
      const confirm = dialog.getByRole("button", {
        name: /^(Delete workspace|Scheduling…)$/,
      });

      await confirm.press("Enter");
      await expect(confirm).toHaveAttribute("aria-disabled", "true");
      await expect(confirm).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
      held.release();

      await expect(dialog).toBeHidden();
      await expect(
        workspace(page).getByRole("button", { name: "Cancel deletion" }),
      ).toBeFocused();
    });

    test("Cancel deletion leaves focus where the owner moved it while cancelling", async ({
      page,
      context,
    }) => {
      await seedCookie(
        context,
        "workspace_deletion_requested",
        new Date().toISOString(),
      );
      const held = await holdRequest(
        page,
        /\/api\/backend\/account\/deletion$/,
        "DELETE",
      );
      await page.goto("/settings#workspace");
      const flush = page.getByRole("button", { name: "Flush now" });

      await pressFromKeyboard(
        workspace(page).getByRole("button", { name: "Cancel deletion" }),
      );
      await flush.focus();
      held.release();

      await expect(
        workspace(page).getByRole("button", { name: "Delete workspace" }),
      ).toBeVisible();
      await expect(flush).toBeFocused();
    });

    test("Cancel deletion keeps focus while it cancels, then hands it to Delete workspace", async ({
      page,
      context,
    }) => {
      await seedCookie(
        context,
        "workspace_deletion_requested",
        new Date().toISOString(),
      );
      const held = await holdRequest(
        page,
        /\/api\/backend\/account\/deletion$/,
        "DELETE",
      );
      await page.goto("/settings#workspace");
      const cancel = workspace(page).getByRole("button", {
        name: /^(Cancel deletion|Cancelling…)$/,
      });

      await pressFromKeyboard(cancel);
      await expect(cancel).toHaveAttribute("aria-disabled", "true");
      await expect(cancel).toBeFocused();
      held.release();

      await expect(
        workspace(page).getByRole("button", { name: "Delete workspace" }),
      ).toBeFocused();
      expect(await focusLeftForBody(page)).toBe(false);
    });
  });
});

test.describe("token controls keep focus", () => {
  test("Create token keeps focus while it creates", async ({ page }) => {
    await serveTokens(page, []);
    const held = await holdRequest(
      page,
      /\/api\/backend\/auth\/tokens$/,
      "POST",
      refuse,
    );
    await page.goto("/integrations");
    await pressFromKeyboard(page.getByRole("button", { name: "New token" }));
    const dialog = page.getByRole("dialog", { name: "New API token" });
    await dialog.getByLabel("Name").fill("ci");
    const create = dialog.getByRole("button", { name: "Create token" });

    await pressFromKeyboard(create);

    await expectFocusKeptWhileHeld(create, held);
    await expect(dialog.getByText("down")).toBeVisible();
  });

  test("Mint token keeps focus while it mints", async ({ page }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/auth\/tokens$/,
      "POST",
      refuse,
    );
    await page.goto("/integrations");
    await pressFromKeyboard(
      page.getByRole("button", { name: "Connect an agent" }),
    );
    const dialog = page.getByRole("dialog", { name: "Connect an agent" });
    await dialog.getByLabel("Token name").fill("desktop");
    const mint = dialog.getByRole("button", { name: "Mint token" });

    await pressFromKeyboard(mint);

    await expectFocusKeptWhileHeld(mint, held);
    await expect(dialog.getByText("down")).toBeVisible();
  });
});

const focusDroppedWhileClosing = (page: Page) =>
  page.evaluate(async () => {
    const dialog = () => document.querySelector('[role="dialog"]');
    (document.activeElement as HTMLElement).click();
    let dropped = false;
    while (dialog()) {
      dropped ||= document.activeElement === document.body;
      await new Promise(requestAnimationFrame);
    }
    return dropped;
  });

test.describe("a created token hands focus to Done", () => {
  const created: ApiTokenCreated = { ...token("t9", "ci"), token: "asob_t9" };

  test.beforeEach(async ({ page }) => {
    await serveTokens(page, []);
    await page.route(/\/api\/backend\/auth\/tokens$/, (route) =>
      route.request().method() === "POST"
        ? route.fulfill(fulfillJson(201, created))
        : route.fallback(),
    );
    await page.goto("/integrations");
  });

  for (const [opener, title, field, submit] of [
    ["New token", "New API token", "Name", "Create token"],
    ["Connect an agent", "Connect an agent", "Token name", "Mint token"],
  ] as const) {
    test(`from ${submit}`, async ({ page }) => {
      await pressFromKeyboard(page.getByRole("button", { name: opener }));
      await page
        .getByRole("dialog", { name: title })
        .getByLabel(field)
        .fill("ci");

      await pressFromKeyboard(page.getByRole("button", { name: submit }));

      await expect(
        page.getByRole("dialog").getByRole("button", { name: "Done" }),
      ).toBeFocused();
    });

    test(`and hands it back to ${opener} after Done`, async ({ page }) => {
      const trigger = page.getByRole("button", { name: opener });
      await pressFromKeyboard(trigger);
      await page
        .getByRole("dialog", { name: title })
        .getByLabel(field)
        .fill("ci");
      await pressFromKeyboard(page.getByRole("button", { name: submit }));
      const done = page
        .getByRole("dialog")
        .getByRole("button", { name: "Done" });
      await expect(done).toBeFocused();

      expect(await focusDroppedWhileClosing(page)).toBe(false);
      await expect(trigger).toBeFocused();

      await pressFromKeyboard(trigger);
      await expect(page.getByRole("dialog", { name: title })).toBeVisible();
      await expect(page.getByLabel(field)).toHaveValue("");
    });
  }
});

test.describe("setup controls keep focus", () => {
  const step = (page: Page, title: string) =>
    page
      .locator('[data-slot="card"]')
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

  test.beforeEach(({ context }) => startedSetup(context, "app-1"));

  test("Track selected keeps focus while it tracks and after the ticks clear", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/keywords$/,
      "POST",
      (route) => route.fulfill(fulfillJson(201, [])),
    );
    await page.goto("/apps/app-1/setup");
    const keywords = step(page, "Track keywords");
    await keywords.getByLabel("deep focus").check();
    const track = keywords.getByRole("button", {
      name: /^Track (1 )?selected$/,
    });

    await pressFromKeyboard(track);
    await expect(track).toHaveAttribute("aria-disabled", "true");
    await expect(track).toBeFocused();
    held.release();

    await expect(
      page.getByText("Tracking 1 keyword. Positions arrive within minutes."),
    ).toBeVisible();
    await expect(track).toHaveAccessibleName("Track selected");
    await expect(track).toBeFocused();
    expect(await focusLeftForBody(page)).toBe(false);
  });

  test("Add selected keeps focus while it adds and after the ticks clear", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/competitors$/,
      "POST",
      (route) => route.fulfill(fulfillJson(201, {})),
    );
    await page.goto("/apps/app-1/setup");
    const competitors = step(page, "Pick competitors");
    await competitors
      .getByRole("listitem")
      .filter({ hasText: "Deep Work Sessions" })
      .getByRole("checkbox")
      .check();
    const add = competitors.getByRole("button", {
      name: /^Add (1 )?selected$/,
    });

    await pressFromKeyboard(add);
    await expect(add).toHaveAttribute("aria-disabled", "true");
    await expect(add).toBeFocused();
    held.release();

    await expect(
      competitors
        .getByRole("listitem")
        .filter({ hasText: "Deep Work Sessions" })
        .getByRole("status"),
    ).toHaveText("Added");
    await expect(add).toHaveAccessibleName("Add selected");
    await expect(add).toBeFocused();
    expect(await focusLeftForBody(page)).toBe(false);
  });

  test("adding a suggested country keeps focus while it seeds", async ({
    page,
  }) => {
    const held = await holdRequest(
      page,
      /\/api\/backend\/apps\/app-1\/market-seed$/,
      "POST",
      refuse,
    );
    await page.goto("/apps/app-1/setup");
    await page.getByLabel("Austria (AT)").check();
    const add = page.getByRole("button", {
      name: /^Add (countries|1 country and seed 1)$/,
    });

    await pressFromKeyboard(add);
    await expect(add).toHaveAttribute("aria-disabled", "true");
    await expect(add).toBeFocused();
    held.release();

    await expect(page.getByText("down")).toBeVisible();
    await expect(add).toBeFocused();
    expect(await focusLeftForBody(page)).toBe(false);
  });
});

test("Analyze creative keeps focus while it queues, then hands it to the panel heading", async ({
  page,
}) => {
  const held = await holdRequest(
    page,
    /\/api\/backend\/apps\/app-gp\/audit\/ai\/runs$/,
    "POST",
  );
  await page.goto("/apps/app-gp/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });
  const control = panel.getByRole("button", { name: "Analyze creative" });

  await pressFromKeyboard(control);

  const queuing = panel.getByRole("button", { name: "Queuing" });
  await expect(queuing).toHaveAttribute("aria-disabled", "true");
  await expect(queuing).not.toHaveAttribute("disabled");
  await expect(queuing).toBeFocused();
  held.release();
  await expect(
    panel.getByRole("heading", { name: "AI creative analysis" }),
  ).toBeFocused();
});

test("Retry keeps focus in the alerts card when the read recovers", async ({
  page,
  context,
}) => {
  await seedCookie(context, ALERT_EVENTS_COOKIE, "error");
  await page.goto("/");
  const card = page
    .getByRole("heading", { name: "Alerts", level: 2 })
    .locator("xpath=ancestor::*[@data-slot='card'][1]");
  const retry = card.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  await context.clearCookies({ name: ALERT_EVENTS_COOKIE });

  await pressFromKeyboard(retry);

  await expect(card.getByRole("alert")).toHaveCount(0);
  await expect(card.locator(":focus")).toHaveCount(1);
  expect(await focusLeftForBody(page)).toBe(false);
});

test("Retry keeps the chart range when keyword dynamics recover", async ({
  page,
  context,
}) => {
  await seedCookie(context, RANKINGS_FAIL_COOKIE);
  await page.goto("/apps/app-1/keywords?keywords=kw-1,kw-2,kw-3");
  const panel = page.getByRole("region", { name: "Keyword dynamics" });
  const retry = panel.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await context.clearCookies({ name: RANKINGS_FAIL_COOKIE });

  await pressFromKeyboard(retry);

  await expect(
    panel.getByRole("region", { name: "Keyword rank positions" }),
  ).toBeVisible();
  const thirtyDays = panel.getByRole("tab", { name: "30d" });
  await expect(thirtyDays).toHaveAttribute("aria-selected", "true");
  await expect(thirtyDays).toBeFocused();
  expect(new URL(page.url()).searchParams.get("range")).toBeNull();
});

const answerServerError = (route: Route) =>
  route.fulfill(
    fulfillJson(500, {
      statusCode: 500,
      error: "Internal Server Error",
      message: "The server encountered an unexpected error.",
      path: new URL(route.request().url()).pathname,
      timestamp: new Date().toISOString(),
    }),
  );

const SIGNED_OUT_PASSWORD = "supersecret1";

const SIGNED_OUT_CONTROLS: ReadonlyArray<{
  name: string;
  path: string;
  request: RegExp;
  cookie?: string;
  fill: Record<string, string>;
}> = [
  {
    name: "Sign in",
    path: "/login",
    request: /\/api\/backend\/auth\/login$/,
    fill: { Email: "owner@example.com", Password: SIGNED_OUT_PASSWORD },
  },
  {
    name: "Create account",
    path: "/register",
    request: /\/api\/backend\/auth\/register$/,
    cookie: "e2e_setup_required",
    fill: { Email: "owner@example.com", Password: SIGNED_OUT_PASSWORD },
  },
  {
    name: "Email me a link",
    path: "/forgot-password",
    request: /\/api\/backend\/auth\/password\/forgot$/,
    fill: { Email: "owner@example.com" },
  },
  {
    name: "Set new password",
    path: "/reset-password?token=recovery-token",
    request: /\/api\/backend\/auth\/password\/reset$/,
    fill: { "New password": SIGNED_OUT_PASSWORD },
  },
  {
    name: "Accept invitation",
    path: "/invite?token=invite-token",
    request: /\/api\/backend\/workspace\/invites\/accept$/,
    fill: { Password: SIGNED_OUT_PASSWORD },
  },
  {
    name: "Confirm email address",
    path: "/confirm-alert?alert=ea_focus&token=confirm-token",
    request: /\/api\/backend\/email-alerts\/ea_focus\/confirm/,
    fill: {},
  },
  {
    name: "Unsubscribe",
    path: "/unsubscribe?alert=ea_focus&token=unsubscribe-token",
    request: /\/api\/backend\/email-alerts\/ea_focus\/unsubscribe/,
    fill: {},
  },
];

for (const control of SIGNED_OUT_CONTROLS) {
  signedOut(
    `${control.name} keeps focus while its signed out request runs`,
    async ({ page, context }) => {
      if (control.cookie) await seedCookie(context, control.cookie);
      const held = await holdRequest(
        page,
        control.request,
        "POST",
        answerServerError,
      );
      await page.goto(control.path);
      for (const [label, value] of Object.entries(control.fill)) {
        await page.getByLabel(label, { exact: true }).fill(value);
      }
      const button = page.getByRole("button", {
        name: control.name,
        exact: true,
      });

      await pressFromKeyboard(button);

      await expectFocusKeptWhileHeld(button, held);
    },
  );
}

test.describe("support action confirmations keep focus", () => {
  const SUSPENDED_AT = "2026-11-19T10:00:00.000Z";
  const SUPPORT_ACTIONS_UNDER_TEST = [
    {
      action: "suspend",
      workspaceId: "ws_ana",
      sheet: "Ana Apps",
      opener: "Suspend",
      confirm: "Suspend workspace",
      pending: "Suspending…",
      survivor: "Restore",
      suspendedAfter: SUSPENDED_AT,
      billing: false,
    },
    {
      action: "restore",
      workspaceId: "ws_lapsed",
      sheet: "Lapsed Studio",
      opener: "Restore",
      confirm: "Restore workspace",
      pending: "Restoring…",
      survivor: "Suspend",
      suspendedAfter: null,
      billing: false,
    },
    {
      action: "run-daily",
      workspaceId: "ws_ana",
      sheet: "Ana Apps",
      opener: "Run daily",
      confirm: "Start daily run",
      pending: "Starting…",
      survivor: "Run daily",
      suspendedAfter: null,
      billing: false,
    },
    {
      action: "reconcile",
      workspaceId: "ws_ana",
      sheet: "Ana Apps",
      opener: "Reconcile billing",
      confirm: "Reconcile billing",
      pending: "Reconciling…",
      survivor: "Reconcile billing",
      suspendedAfter: null,
      billing: true,
    },
  ] as const;

  for (const row of SUPPORT_ACTIONS_UNDER_TEST) {
    const sheetOf = (page: Page) =>
      page.getByRole("dialog", { name: row.sheet });
    const opener = (page: Page) =>
      sheetOf(page).getByRole("button", { name: row.opener, exact: true });
    const openSheet = async (page: Page) => {
      if (row.billing) await seedCookie(page.context(), "e2e_billing");
      await page.goto(`/admin/workspaces?workspace=${row.workspaceId}`);
    };

    for (const close of ["Escape", "Cancel"] as const) {
      test(`closing the ${row.opener} confirmation with ${close} returns focus to ${row.opener}`, async ({
        page,
      }) => {
        await openSheet(page);
        await pressFromKeyboard(opener(page));
        const confirm = page.getByRole("alertdialog");
        await settleAnimations(confirm);

        if (close === "Escape") await page.keyboard.press("Escape");
        else await confirm.getByRole("button", { name: "Cancel" }).click();

        await expect(confirm).toHaveCount(0);
        await expect(opener(page)).toBeFocused();
      });
    }

    test(`${row.confirm} keeps focus while it runs and then hands it to ${row.survivor}`, async ({
      page,
    }) => {
      let acted = false;
      await page.route(
        new RegExp(`/api/backend/admin/support/workspaces/${row.workspaceId}$`),
        async (route) => {
          if (
            !acted ||
            row.action === "run-daily" ||
            row.action === "reconcile"
          ) {
            return route.fallback();
          }
          const response = await route.fetch();
          const detail = (await response.json()) as SupportWorkspaceDetail;
          return route.fulfill({
            response,
            json: {
              ...detail,
              suspendedAt: row.suspendedAfter,
              suspendedReason: row.suspendedAfter ? "Chargeback opened" : null,
            },
          });
        },
      );
      let posts = 0;
      page.on("request", (request) => {
        if (
          request.method() === "POST" &&
          request.url().endsWith(`/${row.workspaceId}/${row.action}`)
        ) {
          posts += 1;
        }
      });
      const held = await holdRequest(
        page,
        new RegExp(
          `/api/backend/admin/support/workspaces/${row.workspaceId}/${row.action}$`,
        ),
        "POST",
        (route) => {
          acted = true;
          return route.fallback();
        },
      );
      await openSheet(page);
      await pressFromKeyboard(opener(page));
      const confirm = page.getByRole("alertdialog");
      await confirm.getByLabel("Reason").fill("Chargeback opened");
      const send = confirm.getByRole("button", {
        name: new RegExp(`^(${row.confirm}|${row.pending})$`),
      });

      await send.focus();
      await page.keyboard.press("Enter");
      await becameInert(send);
      await expect(send).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
      await expect(confirm).toBeVisible();
      held.release();

      await expect(confirm).toHaveCount(0);
      await expect(
        sheetOf(page).getByRole("button", { name: row.survivor, exact: true }),
      ).toBeFocused();
      expect(posts).toBe(1);
    });
  }
});

test("keeps focus on Save targets while the targets save, then on Edit targets", async ({
  page,
}) => {
  await page.request.post(
    `${MOCK_API_URL}/__reset/listing-targets/${APP_TARGETS_FOCUS_ID}`,
    { failOnStatusCode: true },
  );
  await page.goto(`/apps/${APP_TARGETS_FOCUS_ID}/metadata?mode=draft`);
  const block = page.getByRole("region", {
    name: "Targets for English (U.S.)",
  });
  await (
    await hydrated(
      block.getByRole("button", { name: "Choose a keyword for Title" }),
    )
  ).click();
  await page
    .getByRole("dialog")
    .getByRole("option", { name: /study timer/ })
    .click();
  const save = block.getByRole("button", { name: "Save targets" });
  const held = await holdRequest(
    page,
    new RegExp(
      `/api/backend/apps/${APP_TARGETS_FOCUS_ID}/localizations/en-US/targets$`,
    ),
    "PUT",
  );

  await pressFromKeyboard(save);

  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toBeFocused();
  held.release();
  await expect(page.getByText(/^Targets saved/)).toBeVisible();
  await expect(save).toHaveCount(0);
  await expect(
    block.getByRole("button", { name: "Edit targets" }),
  ).toBeFocused();
});

const PREFERENCES_PATH = /\/api\/backend\/auth\/me\/preferences$/;

const timeCard = (page: Page) =>
  page.getByRole("region", { name: "Time zone and clock" });

test.describe("the time settings keep focus", () => {
  test("the zone picker keeps focus while a save runs", async ({ page }) => {
    const held = await holdRequest(page, PREFERENCES_PATH, "PATCH");
    await page.goto("/settings");
    const zone = timeCard(page).getByRole("combobox", { name: /^Time zone/ });

    await pressFromKeyboard(zone);
    await page.keyboard.type("warsaw");
    await expect(
      page
        .getByRole("dialog", { name: "Choose a time zone" })
        .getByRole("option", { name: /^Europe\/Warsaw/ }),
    ).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");

    await expectFocusKeptWhileHeld(zone, held);
  });

  test("the clock select keeps focus while a save runs", async ({ page }) => {
    const held = await holdRequest(page, PREFERENCES_PATH, "PATCH");
    await page.goto("/settings");
    const clock = timeCard(page).getByRole("combobox", { name: /^Clock/ });

    await pressFromKeyboard(clock);
    const option = page.getByRole("option", { name: "24 hour", exact: true });
    await expect(option).toBeVisible();
    await option.focus();
    await page.keyboard.press("Enter");

    await expectFocusKeptWhileHeld(clock, held);
  });
});

test.describe("admin AI settings keep focus", () => {
  test.beforeEach(({ context }) =>
    seedCookie(context, "e2e_ai_session", randomUUID()),
  );

  for (const [label, name, path, method] of [
    [
      "Save settings",
      /^(Save settings|Saving\.\.\.)$/,
      /\/api\/backend\/admin\/ai$/,
      "PUT",
    ],
    [
      "Test connection",
      /^(Test connection|Testing\.\.\.)$/,
      /\/api\/backend\/admin\/ai\/test$/,
      "POST",
    ],
  ] as const) {
    test(`${label} keeps focus while its request runs`, async ({ page }) => {
      const held = await holdRequest(page, path, method);
      await page.goto("/admin/ai");
      const control = page.getByRole("button", { name });

      await pressFromKeyboard(control);

      await expectFocusKeptWhileHeld(control, held);
    });
  }

  test("Clear key returns focus on Escape and hands it to API key on confirm", async ({
    page,
  }) => {
    await page.request.put("/api/backend/admin/ai", {
      data: { apiKey: "sk-focus-test" },
    });
    await page.goto("/admin/ai");
    const opener = page.getByRole("button", { name: "Clear key" });

    await pressFromKeyboard(opener);
    const dialog = page.getByRole("alertdialog", {
      name: "Clear stored API key?",
    });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();

    const held = await holdRequest(page, /\/api\/backend\/admin\/ai$/, "PUT");
    await pressFromKeyboard(opener);
    const confirm = dialog.getByRole("button", {
      name: /^(Clear key|Clearing…)$/,
    });
    await pressFromKeyboard(confirm);

    await expect(confirm).toHaveAttribute("aria-disabled", "true");
    await expect(confirm).toBeFocused();
    held.release();

    await expect(dialog).toBeHidden();
    await expect(page.getByLabel("API key")).toBeFocused();
  });
});
