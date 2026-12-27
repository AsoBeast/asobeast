import type { BrowserContext, Locator, Page } from "@playwright/test";
import { holdRequest } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { revealAfterLoad } from "./late-reveal.mts";
import { expect, test } from "./session.mts";
import {
  API_TOKENS_COOKIE,
  LONG_ALERT_COOKIE,
  SOLO_TEAM_COOKIE,
} from "./settings-fixtures.mts";
import {
  PLAY_CONNECTION_COOKIE,
  STORE_CONNECTION_COOKIE,
} from "./store-connections.mts";

const seed = (context: BrowserContext, cookies: Record<string, string>) =>
  context.addCookies(
    Object.entries(cookies).map(([name, value]) => ({
      name,
      value,
      domain: "localhost",
      path: "/",
    })),
  );

const index = (page: Page) =>
  page.getByRole("navigation", { name: "On this page" });

async function sameRow(title: Locator, action: Locator) {
  const [heading, control] = await Promise.all([
    title.boundingBox(),
    action.boundingBox(),
  ]);
  if (!heading || !control) throw new Error("the header is not drawn");
  expect(control.x).toBeGreaterThan(heading.x + 96);
  expect(
    Math.abs(control.y + control.height / 2 - (heading.y + heading.height / 2)),
  ).toBeLessThan(12);
}

const currentSection = (page: Page) =>
  index(page).locator('[aria-current="location"]');

const scrolled = (page: Page) => page.evaluate(() => window.scrollY);

const settledScroll = (page: Page) =>
  page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1)
      await new Promise(requestAnimationFrame);
    return window.scrollY;
  });

const dragScrollbar = (page: Page) =>
  page.evaluate(async () => {
    for (let top = 1500; top >= 700; top -= 100) {
      window.scrollTo(0, top);
      await new Promise(requestAnimationFrame);
    }
  });

const fitsTheViewport = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("every settings panel puts its action at the right of its title", async ({
  page,
}) => {
  await page.goto("/settings");

  for (const [title, action] of [
    ["Delivery", "Flush now"],
    ["Webhooks", "Add webhook"],
    ["Email", "Add email alert"],
    ["Reply templates", "Add template"],
    ["Team", "Invite member"],
    ["Delete workspace", "Delete workspace"],
  ]) {
    await sameRow(
      page.getByRole("heading", { name: title, exact: true }),
      page.getByRole("button", { name: action, exact: true }),
    );
  }
});

test("the settings index lists the sections shown and marks the one in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings");

  const links = index(page).getByRole("link");
  await expect(links).toHaveText([
    "Capacity",
    "Getting started",
    "Alerts",
    "Reply templates",
    "Time zone and clock",
    "Team",
    "Workspace",
  ]);
  await expect(index(page).locator('[aria-current="location"]')).toHaveText(
    "Capacity",
  );

  await index(page).getByRole("link", { name: "Team" }).click();
  await expect(page).toHaveURL(/#team$/);
  await expect(page.getByRole("region", { name: "Team" })).toBeInViewport();
  await expect(index(page).locator('[aria-current="location"]')).toHaveText(
    "Team",
  );
});

test("the settings index leaves when the column has no room beside it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/settings");

  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(index(page)).toBeHidden();
});

test("a channel says what it sends in one line, long address and every rule included", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await seed(page.context(), {
    [LONG_ALERT_COOKIE]: "1",
    [SOLO_TEAM_COOKIE]: "solo",
  });
  await page.goto("/settings");

  const row = page
    .getByRole("listitem")
    .filter({ hasText: "release-notifications-for-the-whole-mobile-team" });
  await expect(row.locator('[data-slot="alert-rule"]')).toHaveCount(22);
  await expect(row).toContainText("Confirmed drops · Sends Metadata changed");
  await expect(row).toContainText("Rank dropped · 10+");
  await expect(
    page.getByRole("region", { name: "Team" }).getByText("1 member"),
  ).toBeVisible();
  expect(await fitsTheViewport(page)).toBe(true);
});

test("recent deliveries count what was delivered and show when", async ({
  page,
}) => {
  await page.goto("/settings");

  const row = page.getByRole("listitem").filter({ hasText: "ops@example.com" });
  await row.getByRole("button", { name: "Recent deliveries" }).click();

  await expect(row.getByText("1 of 2 delivered")).toBeVisible();
  await expect(row.getByText("Failed", { exact: true })).toBeVisible();
  await expect(row.getByText(/smtp timeout/)).toBeVisible();
  await expect(row.locator("time")).toHaveCount(2);
});

test("integrations opens with what is connected and how much data each app has", async ({
  page,
}) => {
  await seed(page.context(), {
    [STORE_CONNECTION_COOKIE]: "active",
    [PLAY_CONNECTION_COOKIE]: "active",
    [API_TOKENS_COOKIE]: "many",
  });
  await page.goto("/integrations");

  await expect(
    page.getByText(
      "2 of 2 stores connected · 2 of 3 apps reporting · store data through Oct 12, 2026",
    ),
  ).toBeVisible();

  const stores = page.getByRole("region", { name: "Store connections" });
  await expect(
    stores
      .locator('[data-slot="card-action"]')
      .getByText("Connected", { exact: true }),
  ).toHaveCount(2);
  const focus = stores.getByRole("listitem").filter({ hasText: "Focus Timer" });
  await expect(focus).toContainText("1,016 days");
  await expect(focus).toContainText("through Oct 12, 2026");
  await expect(
    page.getByRole("region", { name: "Store connections" }).getByRole("status"),
  ).toHaveText([/^Last synced/, /^Last synced/]);
  await expect(
    focus.getByRole("img", {
      name: "Data from Jan 1, 2024 to Oct 12, 2026",
    }),
  ).toBeVisible();
  await expect(
    stores.getByRole("listitem").filter({ hasText: "Habit Tracker" }),
  ).toContainText("No data yet");
  await expect(
    stores.getByText("Verified Oct 1, 2026", { exact: false }),
  ).toBeVisible();
});

test("integrations names the store that needs attention", async ({ page }) => {
  await seed(page.context(), { [STORE_CONNECTION_COOKIE]: "readOnly" });
  await page.goto("/integrations");

  await expect(
    page.getByText("App Store Connect: needs an admin key"),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Store connections" })
      .getByText("Needs an Admin key", { exact: true })
      .first(),
  ).toBeVisible();
});

test("the token table shows scope as text, the expired state and each token's requests", async ({
  page,
}) => {
  await seed(page.context(), { [API_TOKENS_COOKIE]: "many" });
  await page.goto("/integrations");

  const tokens = page.getByRole("table", {
    name: "Personal API tokens for automation.",
  });
  const old = tokens.getByRole("row").filter({ hasText: "old laptop" });
  await expect(old.getByText("Expired", { exact: true })).toBeVisible();
  await expect(old.locator('[data-slot="badge"]')).toHaveCount(1);
  await expect(
    tokens.getByRole("row").filter({ hasText: "Desktop agent" }),
  ).toContainText("Read and write");
  await expect(
    tokens.getByRole("row").filter({ hasText: "staging script" }),
  ).toContainText("created Oct 10, 2026");
  await expect(
    page.getByText("4 tokens, 1 expired", { exact: false }),
  ).toBeVisible();
  await sameRow(
    page.getByRole("heading", { name: "API tokens" }),
    page.getByRole("button", { name: "New token" }),
  );
});

test("the mcp endpoint copies from its own button", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/integrations");

  await page.getByRole("button", { name: "Copy endpoint" }).click();

  await expect(page.getByText("Endpoint copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /\/api\/backend\/mcp$/,
  );
});

test("integrations fits a phone with a long app name and four tokens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await seed(page.context(), {
    [STORE_CONNECTION_COOKIE]: "longName",
    [API_TOKENS_COOKIE]: "many",
  });
  await page.goto("/integrations");

  await expect(
    page.getByRole("listitem").filter({ hasText: "Sleep Sounds" }),
  ).toContainText("Stopped by Apple");
  await expect(
    page.getByRole("row").filter({ hasText: "old laptop" }),
  ).toContainText("Expired Sep 1, 2026 · last used Aug 30, 2026");
  expect(await fitsTheViewport(page)).toBe(true);
});

test("a deep link marks its section in the index, and a part of one marks the section around it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings#workspace");

  const current = index(page).locator('[aria-current="location"]');
  await expect(current).toHaveText("Workspace");

  await page.goto("/settings#email-alerts");
  await expect(
    page.getByRole("heading", { name: "Email", exact: true }),
  ).toBeInViewport();
  await expect(current).toHaveText("Alerts");
});

for (const [fragment, heading, section] of [
  ["workspace", "Delete workspace", "Workspace"],
  ["email-alerts", "Email", "Alerts"],
]) {
  test(`a link to #${fragment} opens there when settings streams in after the page loaded`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const heldReveals = await revealAfterLoad(page);
    await page.goto(`/settings#${fragment}`);

    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeInViewport();
    await expect(currentSection(page)).toHaveText(section);
    await expect(page.locator("body")).toBeFocused();
    expect(await heldReveals()).toBeGreaterThan(0);
  });
}

test("a link to a settings section opens there on a phone, below the header", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await revealAfterLoad(page);
  await page.goto("/settings#webhooks");

  await expect(index(page)).toBeHidden();
  await expect
    .poll(() =>
      page
        .getByRole("region", { name: "Alerts", exact: true })
        .locator("#webhooks")
        .evaluate((section) => Math.round(section.getBoundingClientRect().top)),
    )
    .toBe(80);
});

test("a settings link followed from a scrolled page opens at its section", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await page.goto("/alerts");
  const link = await hydrated(
    page.getByRole("main").locator('a[href="/settings#alerts"]').first(),
  );
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(() => scrolled(page)).toBe(300);
  await link.evaluate((anchor) => (anchor as HTMLElement).click());

  await expect(
    page.getByRole("heading", { name: "Delivery", exact: true }),
  ).toBeInViewport();
  await expect(currentSection(page)).toHaveText("Alerts");
});

test("a settings link leaves a person who already scrolled where they are", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const heldReveals = await revealAfterLoad(page);
  await page.goto("/settings#workspace");
  await page.evaluate(() => window.scrollTo(0, 200));

  await hydrated(index(page).getByRole("link", { name: "Workspace" }));
  expect(await heldReveals()).toBeGreaterThan(0);
  expect(await scrolled(page)).toBe(200);
});

const TEAM_READ = /\/api\/backend\/workspace\/team$/;

for (const [arrival, prepare] of [
  ["the browser jumps to", async () => {}],
  ["streams in after the page loaded", revealAfterLoad],
] as [string, (page: Page) => Promise<unknown>][]) {
  test(`a linked section that ${arrival} stays in view while the panels above it load`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const team = await holdRequest(page, TEAM_READ, "GET");
    await prepare(page);
    await page.goto("/settings#workspace");
    await expect(
      page.getByRole("button", { name: "Delete workspace" }),
    ).toBeVisible();

    team.release();

    await expect(
      page.getByRole("button", { name: "Invite member" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete workspace" }),
    ).toBeInViewport({ ratio: 1 });
    await expect(currentSection(page)).toHaveText("Workspace");
  });
}

for (const [move, byPerson, left] of [
  ["turns the wheel", (page) => page.mouse.wheel(0, -100_000), 0],
  ["presses a key", (page) => page.keyboard.press("Home"), 0],
  ["drags the scrollbar", dragScrollbar, 700],
] as [string, (page: Page) => Promise<void>, number][]) {
  test(`a section opened from a link is let go once the person ${move}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const team = await holdRequest(page, TEAM_READ, "GET");
    await revealAfterLoad(page);
    await page.goto("/settings#workspace");
    await expect(
      page.getByRole("button", { name: "Delete workspace" }),
    ).toBeInViewport({ ratio: 1 });

    await byPerson(page);
    await expect.poll(() => scrolled(page)).toBe(left);
    team.release();

    await expect(
      page.getByRole("button", { name: "Invite member" }),
    ).toBeVisible();
    await expect(currentSection(page)).not.toHaveText("Workspace");
    expect(await settledScroll(page)).toBe(left);
  });
}

test("a section opened from a link is let go once the person clicks", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const team = await holdRequest(page, TEAM_READ, "GET");
  await revealAfterLoad(page);
  await page.goto("/settings#workspace");
  const heading = page.getByRole("heading", { name: "Delete workspace" });
  await heading.click();
  const left = await settledScroll(page);

  team.release();

  await expect(
    page.getByRole("button", { name: "Invite member" }),
  ).toBeVisible();
  expect(await settledScroll(page)).toBe(left);
});

test("a jump away from a linked section stands even as a panel grows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings#workspace");
  await expect(
    page.getByRole("button", { name: "Delete workspace" }),
  ).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const team = document.getElementById("team");
    if (team) team.style.paddingTop = "200px";
  });

  expect(await settledScroll(page)).toBe(0);
});

test("a section opened from a link is let go once the address names another", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings#workspace");
  await expect(
    page.getByRole("button", { name: "Delete workspace" }),
  ).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => {
    window.location.hash = "email-alerts";
    const team = document.getElementById("team");
    if (team) team.style.paddingTop = "200px";
  });
  await settledScroll(page);

  await expect(
    page.getByRole("heading", { name: "Email", exact: true }),
  ).toBeInViewport();
  await expect(currentSection(page)).toHaveText("Alerts");
});

test("reloading settings from the top stays there, whatever section the address names", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings#workspace");
  await expect(currentSection(page)).toHaveText("Workspace");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(currentSection(page)).toHaveText("Capacity");

  await page.reload();

  await hydrated(index(page).getByRole("link", { name: "Workspace" }));
  await expect(currentSection(page)).toHaveText("Capacity");
  expect(await scrolled(page)).toBe(0);
});

test("scrolling to the end of settings marks each last section on the way", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings");
  const current = index(page).locator('[aria-current="location"]');
  await expect(current).toHaveText("Capacity");
  await expect(
    page.getByRole("heading", { name: "Delete workspace" }),
  ).toBeVisible();

  const scrollPast = (id: string, share: number) =>
    page.evaluate(
      ([section, part]) => {
        const end = document.documentElement.scrollHeight - window.innerHeight;
        const start = document.getElementById(section);
        if (!start) throw new Error(`no ${section} section`);
        const from = start.getBoundingClientRect().top + window.scrollY - 120;
        window.scrollTo(0, from + (end - from) * part);
      },
      [id, share] as const,
    );

  await scrollPast("alerts", 0.1);
  await expect(current).toHaveText("Alerts");
  await scrollPast("time", 0);
  await expect(current).toHaveText("Time zone and clock");
  await scrollPast("time", 0.5);
  await expect(current).toHaveText("Team");
  await scrollPast("time", 1);
  await expect(current).toHaveText("Workspace");
  await scrollPast("time", 0.5);
  await expect(current).toHaveText("Team");
});

test("the days of data bars share one scale across a connection's apps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page.context(), { [STORE_CONNECTION_COOKIE]: "longName" });
  await page.goto("/integrations");

  const tracks = page
    .getByRole("list", { name: "Apps this key reports" })
    .getByRole("img");
  await expect(tracks).toHaveCount(3);
  const boxes = await tracks.evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return [Math.round(box.left), Math.round(box.width)];
    }),
  );
  expect(new Set(boxes.map(String)).size).toBe(1);
});
