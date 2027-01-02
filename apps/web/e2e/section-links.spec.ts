import type { Locator, Page } from "@playwright/test";
import { holdRequest } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { revealAfterLoad } from "./late-reveal.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import { seedChecklist } from "./workspace-checklist.mts";

const SECTIONS: { path: string; id: string }[] = [
  { path: "/integrations", id: "store-connections" },
  { path: "/integrations", id: "api-and-mcp" },
  { path: "/apps/app-2/competitors", id: "competitor-search" },
  { path: "/apps/app-1/metadata", id: "app-localizations" },
  { path: "/apps/app-1/audit", id: "action-plan" },
  { path: "/apps/app-1/audit", id: "factors-conversion" },
  { path: "/apps/app-1/audit", id: "ai-analysis" },
  { path: "/settings", id: "workspace" },
  { path: "/whats-new", id: "release-1-0-0" },
];

const SCROLLED_TO = "__asobeastScrolledTo";

const recordScrolledTo = (page: Page) =>
  page.addInitScript((record) => {
    const ids: string[] = [];
    const scrollIntoView = Element.prototype.scrollIntoView;
    Object.assign(window, { [record]: ids });
    Element.prototype.scrollIntoView = function (options) {
      ids.push(this.id);
      scrollIntoView.call(this, options);
    };
  }, SCROLLED_TO);

const scrolledTo = (page: Page) =>
  page.evaluate(
    (record) => (window as unknown as Record<string, string[]>)[record],
    SCROLLED_TO,
  );

const scrolled = (page: Page) => page.evaluate(() => window.scrollY);

const hideScrollToTop = (page: Page) =>
  page.addInitScript(() => {
    window.addEventListener(
      "scroll",
      (event) => {
        if (window.scrollY <= 0) event.stopImmediatePropagation();
      },
      { capture: true },
    );
  });

const STILL_FRAMES = 30;

const settledScroll = (page: Page) =>
  page.evaluate(async (frames) => {
    let height = 0;
    for (let still = 0; still < frames; still += 1) {
      await new Promise(requestAnimationFrame);
      if (document.body.offsetHeight === height) continue;
      height = document.body.offsetHeight;
      still = 0;
    }
    return Math.round(window.scrollY);
  }, STILL_FRAMES);

const placeOf = (page: Page, id: string) =>
  page.evaluate((section) => {
    const target = document.getElementById(section);
    const header = document.querySelector("header");
    if (!target || !header) return "missing";
    const { top } = target.getBoundingClientRect();
    const { bottom } = header.getBoundingClientRect();
    const end = document.documentElement.scrollHeight - window.innerHeight;
    if (window.scrollY === 0) return "never scrolled to";
    if (top < bottom) return "behind the header";
    if (top < bottom + 64) return "below the header";
    return window.scrollY >= end - 1 && top < window.innerHeight
      ? "below the header"
      : "further down";
  }, id);

async function expectOpenedAt(page: Page, id: string) {
  await expect(page.locator(`#${id}`)).toBeVisible();
  await expect.poll(() => placeOf(page, id)).toBe("below the header");
  await settledScroll(page);
  await expect.poll(() => placeOf(page, id)).toBe("below the header");
}

async function followPastSkeleton(page: Page, link: Locator, id: string) {
  const href = await (await hydrated(link)).getAttribute("href");
  await seedCookies(page.context(), { e2e_api_latency: "800" });
  await link.evaluate((anchor) => (anchor as HTMLElement).click());
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator(`#${id}`)).toHaveCount(0);
}

const historyLength = (page: Page) => page.evaluate(() => history.length);

const planLink = (page: Page) =>
  page.getByRole("link", { name: "View the full plan" });

const sidebarLink = (page: Page, href: string) =>
  page.locator(`[data-sidebar="sidebar"] a[href="${href}"]`);

async function openAlertsFromSettings(page: Page) {
  await page.goto("/settings#email-alerts");
  await expectOpenedAt(page, "email-alerts");
  await (await hydrated(sidebarLink(page, "/alerts"))).click();
  await expect(page).toHaveURL("/alerts");
}

test.beforeEach(({ page }) =>
  page.setViewportSize({ width: 1440, height: 700 }),
);

for (const { path, id } of SECTIONS) {
  test(`${path}#${id} opens at its section, below the header`, async ({
    page,
  }) => {
    await page.goto(`${path}#${id}`);

    await expectOpenedAt(page, id);
  });

  test(`${path}#${id} opens at its section when the page streams in after the load`, async ({
    page,
  }) => {
    const heldReveals = await revealAfterLoad(page);
    await page.goto(`${path}#${id}`);

    await expectOpenedAt(page, id);
    await expect(page.locator("body")).toBeFocused();
    expect(await heldReveals()).toBeGreaterThan(0);
  });

  test(`${path}#${id} leaves a person who scrolled while the page loaded`, async ({
    page,
  }) => {
    const heldReveals = await revealAfterLoad(page);
    await page.goto(`${path}#${id}`);
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 60);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
    await page.keyboard.press("Home");
    await expect.poll(() => scrolled(page)).toBe(0);

    await expect(page.locator(`#${id}`)).toBeVisible();

    expect(await settledScroll(page)).toBe(0);
    expect(await heldReveals()).toBeGreaterThan(0);
  });

  test(`${path}#${id} leaves a reload to the browser`, async ({ page }) => {
    await recordScrolledTo(page);
    await page.goto(`${path}#${id}`);
    await expectOpenedAt(page, id);

    await page.reload();
    await expect(page.locator(`#${id}`)).toBeVisible();
    await settledScroll(page);

    expect(await scrolledTo(page)).toEqual([]);
  });
}

for (const { from, link, id } of [
  {
    from: "/apps/app-2",
    link: "/integrations#store-connections",
    id: "store-connections",
  },
  {
    from: "/apps/app-2",
    link: "/apps/app-2/competitors#competitor-search",
    id: "competitor-search",
  },
  {
    from: "/apps/app-1/audit",
    link: "/apps/app-1/metadata#app-localizations",
    id: "app-localizations",
  },
]) {
  test(`a link to ${link} followed from a scrolled page opens at its section`, async ({
    page,
  }) => {
    await page.goto(from);
    const anchor = page.locator(`a[href="${link}"]`).first();
    await expect(anchor).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect.poll(() => scrolled(page)).toBe(400);

    await followPastSkeleton(page, anchor, id);

    await expectOpenedAt(page, id);
  });
}

test("the checklist opens integrations at API and MCP", async ({
  page,
  context,
}) => {
  await seedChecklist(context, "partial");
  await page.goto("/apps/app-1");
  const pill = page.getByRole("button", {
    name: /done in the setup checklist$/,
  });
  await (await hydrated(pill)).click();
  await followPastSkeleton(
    page,
    page.getByRole("link", { name: "Create a token" }),
    "api-and-mcp",
  );

  await expectOpenedAt(page, "api-and-mcp");
});

test("going back to a page opened by a section link is left to the browser", async ({
  page,
}) => {
  await recordScrolledTo(page);
  await page.goto("/integrations#store-connections");
  await expectOpenedAt(page, "store-connections");
  await page.locator('a[href="/settings"]').first().click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator("#workspace")).toBeVisible();
  const before = await scrolledTo(page);

  await page.goBack();
  await expect(page.locator("#store-connections")).toBeVisible();
  await settledScroll(page);

  expect(before).toContain("store-connections");
  expect(await scrolledTo(page)).toEqual(before);
});

test("a section link opens its section again after the person went back to that page", async ({
  page,
}) => {
  const overview = page.locator('a[href="/apps/app-2"]').first();
  const link = page.locator('a[href$="/competitors#competitor-search"]');
  const field = page.locator("#competitor-search");
  await page.goto("/apps/app-2");
  await link.click();
  await expectOpenedAt(page, "competitor-search");
  await overview.click();
  await expect(link).toBeVisible();
  await page.goBack();
  await expect(field).toBeVisible();
  await overview.click();
  await expect(link).toBeVisible();

  await followPastSkeleton(page, link, "competitor-search");

  await expectOpenedAt(page, "competitor-search");
});

for (const { path, id, read, loaded } of [
  {
    path: "/integrations",
    id: "api-and-mcp",
    read: /\/api\/backend\/auth\/tokens$/,
    loaded: "New token",
  },
  {
    path: "/settings",
    id: "workspace",
    read: /\/api\/backend\/workspace\/team$/,
    loaded: "Invite member",
  },
]) {
  test(`${path}#${id} stays in place while a panel loads after it opened`, async ({
    page,
  }) => {
    const panel = await holdRequest(page, read, "GET");
    await page.goto(`${path}#${id}`);
    await expect.poll(() => placeOf(page, id)).toBe("below the header");

    panel.release();

    await expect(page.getByRole("button", { name: loaded })).toBeVisible();
    await expectOpenedAt(page, id);
  });
}

test("a section that replaces a skeleton of its own height opens there", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const pageOfOneHeight = new CSSStyleSheet();
    pageOfOneHeight.replaceSync("body { height: 4000px }");
    document.adoptedStyleSheets.push(pageOfOneHeight);
  });
  const heldReveals = await revealAfterLoad(page);
  await page.goto("/apps/app-1/audit#action-plan");

  await expectOpenedAt(page, "action-plan");
  expect(await heldReveals()).toBeGreaterThan(0);
});

for (const [detail, reported] of [
  ["", true],
  [", also when the browser has not reported it yet", false],
] as const) {
  test(`a section link leaves a person who went back to the top before the scripts arrived${detail}`, async ({
    page,
  }) => {
    if (!reported) await hideScrollToTop(page);
    const scripts = await holdRequest(page, /\/_next\/static\/.*\.js/, "GET");
    await page.goto("/apps/app-1/audit#action-plan", { waitUntil: "commit" });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
    await page.mouse.move(700, 400);
    await expect(async () => {
      await page.mouse.wheel(0, -100_000);
      expect(await settledScroll(page)).toBe(0);
    }).toPass();

    scripts.release();

    await hydrated(page.getByRole("tab", { name: /^Quick wins/ }));
    expect(await settledScroll(page)).toBe(0);
  });
}

for (const [then, growsAgain] of [
  ["stayed short", false],
  ["grew again at once", true],
] as const) {
  test(`a section link opens after the page shrank to the window and ${then}`, async ({
    page,
  }) => {
    const scripts = await holdRequest(page, /\/_next\/static\/.*\.js/, "GET");
    await page.goto("/integrations#store-connections", { waitUntil: "commit" });
    await page.waitForLoadState("domcontentloaded");
    await expect(page.locator("#store-connections")).toBeVisible();
    await page.evaluate(async (growsAgain) => {
      const frame = () => new Promise(requestAnimationFrame);
      const painted = () => new Promise((resolve) => setTimeout(resolve));
      const taller = new CSSStyleSheet();
      taller.replaceSync("body { min-height: 1100px }");
      document.adoptedStyleSheets.push(taller);
      window.scrollTo(0, 200);
      await frame();
      await frame();
      document.adoptedStyleSheets.pop();
      await painted();
      if (growsAgain) document.adoptedStyleSheets.push(taller);
      await frame();
      await frame();
    }, growsAgain);
    expect(await scrolled(page)).toBe(0);

    scripts.release();

    await expectOpenedAt(page, "store-connections");
  });
}

test("a section stays in place after its element is drawn again", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit#ai-analysis");
  await expectOpenedAt(page, "ai-analysis");
  await hydrated(page.locator("#ai-analysis"));

  await page.evaluate(() => {
    const section = document.getElementById("ai-analysis");
    const plan = document.getElementById("action-plan");
    if (!section || !plan) throw new Error("the audit is not drawn");
    section.replaceWith(section.cloneNode(true));
    plan.style.paddingTop = "300px";
  });

  await expectOpenedAt(page, "ai-analysis");
});

test("a section link lets go once the person scrolls", async ({ page }) => {
  const tokens = await holdRequest(
    page,
    /\/api\/backend\/auth\/tokens$/,
    "GET",
  );
  await page.goto("/integrations#store-connections");
  await expect
    .poll(() => placeOf(page, "store-connections"))
    .toBe("below the header");
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, -100_000);
  await expect.poll(() => scrolled(page)).toBe(0);

  tokens.release();

  await expect(page.getByRole("button", { name: "New token" })).toBeVisible();
  expect(await settledScroll(page)).toBe(0);
});

test("a section link opens its own section after a full load at another one", async ({
  page,
}) => {
  await openAlertsFromSettings(page);

  await followPastSkeleton(
    page,
    page.getByRole("link", { name: "Alert settings" }),
    "alerts",
  );

  await expectOpenedAt(page, "alerts");
  await expect(page).toHaveURL("/settings#alerts");
  await page.goBack();
  await expect(page).toHaveURL("/alerts");
  await page.goBack();
  await expect(page).toHaveURL("/settings#email-alerts");
});

test("a link without a section opens the top after a full load at a section", async ({
  page,
}) => {
  await openAlertsFromSettings(page);

  await followPastSkeleton(
    page,
    sidebarLink(page, "/settings"),
    "email-alerts",
  );

  await expect(page.locator("#email-alerts")).toBeVisible();
  expect(await settledScroll(page)).toBe(0);
  await expect(page).toHaveURL("/settings");
});

test("a section link opens after a full load at the same section", async ({
  page,
}) => {
  const competitors = "/apps/app-2/competitors#competitor-search";
  await page.goto(competitors);
  await expectOpenedAt(page, "competitor-search");
  const overview = page.locator('a[href="/apps/app-2"]').first();
  await (await hydrated(overview)).click();

  await followPastSkeleton(
    page,
    page.locator(`a[href="${competitors}"]`),
    "competitor-search",
  );

  await expectOpenedAt(page, "competitor-search");
  await expect(page).toHaveURL(competitors);
});

test("a link to the section in the address opens it again without a history entry", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit#action-plan");
  await expectOpenedAt(page, "action-plan");
  const entries = await historyLength(page);
  const link = await hydrated(planLink(page));
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => scrolled(page)).toBe(0);

  await link.click();

  await expect
    .poll(() => placeOf(page, "action-plan"))
    .toBe("below the header");
  await settledScroll(page);
  await expect(page).toHaveURL("/apps/app-1/audit#action-plan");
  expect(await historyLength(page)).toBe(entries);
});

test("a link to another section of the loaded page keeps the query string", async ({
  page,
}) => {
  const audit = "/apps/app-1/audit?from=email";
  await page.goto(`${audit}#factors-conversion`);
  await expectOpenedAt(page, "factors-conversion");

  await (await hydrated(planLink(page))).click();

  await expect(page).toHaveURL(`${audit}#action-plan`);
  await expect
    .poll(() => placeOf(page, "action-plan"))
    .toBe("below the header");
  await page.goBack();
  await expect(page).toHaveURL(`${audit}#factors-conversion`);
});

test("a link to the loaded page without its section adds a history entry", async ({
  page,
}) => {
  await page.goto("/settings#email-alerts");
  await expectOpenedAt(page, "email-alerts");

  await (await hydrated(sidebarLink(page, "/settings"))).click();

  await expect(page).toHaveURL("/settings");
  await expect.poll(() => scrolled(page)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL("/settings#email-alerts");
});
