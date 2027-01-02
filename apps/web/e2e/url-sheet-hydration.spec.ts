import type { Page } from "@playwright/test";
import { expect, test } from "./session.mts";

const ADDRESS_SHEETS = [
  ["the Action Center action", "/actions?action=act-uncovered"],
  ["an app's action", "/apps/app-1/actions?action=act-uncovered"],
  ["the keyword sheet", "/apps/app-1/keywords?keyword=kw-2"],
  ["the search results sheet", "/apps/app-1/keywords?serp=kw-3"],
  ["the keyword breakdown", "/apps/app-1/competitors?keyword=kw-2"],
  ["the change text sheet", "/apps/app-1/changes?changeText=app-chg-2"],
  ["the admin workspace sheet", "/admin/workspaces?workspace=ws_ana"],
] as const;

const HIDDEN_BEFORE_HYDRATION = "hiddenBeforeHydration";

async function watchHiddenBeforeHydration(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    const hidden: string[] = [];
    Object.assign(window, { [key]: hidden });
    const hydrated = (element: Element) =>
      Object.keys(element).some((name) => name.startsWith("__reactFiber$"));
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (
          target instanceof Element &&
          target.parentElement !== document.body &&
          target.getAttribute("data-aria-hidden") === "true" &&
          !hydrated(target)
        ) {
          hidden.push(target.outerHTML.slice(0, 160));
        }
      }
    }).observe(document, {
      subtree: true,
      attributeFilter: ["data-aria-hidden"],
    });
  }, HIDDEN_BEFORE_HYDRATION);
}

function collectHydrationErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat/i.test(message.text())) {
      errors.push(message.text().slice(0, 300));
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

for (const [name, path] of ADDRESS_SHEETS) {
  test(`${name} opened from the address hydrates the page untouched`, async ({
    page,
  }) => {
    await watchHiddenBeforeHydration(page);
    const errors = collectHydrationErrors(page);

    await page.goto(path);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.waitForLoadState("networkidle");

    const { pathname, search } = new URL(page.url());
    expect(`${pathname}${search}`).toBe(path);
    expect(errors).toEqual([]);
    expect(
      await page.evaluate(
        (key) => (window as unknown as Record<string, string[]>)[key],
        HIDDEN_BEFORE_HYDRATION,
      ),
    ).toEqual([]);
  });
}
