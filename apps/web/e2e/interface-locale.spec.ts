import {
  DEVELOPMENT_LOCALES,
  LOCALE_COOKIE,
  pseudoMessage,
} from "@asobeast/shared";
import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./session.mts";

const [PSEUDO_LOCALE] = DEVELOPMENT_LOCALES;

async function choose(context: BrowserContext, locale: string): Promise<void> {
  await context.addCookies([
    { name: LOCALE_COOKIE, value: locale, domain: "localhost", path: "/" },
  ]);
}

async function signOutItem(page: Page, name: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Account menu" }).click();
  return page.getByRole("menuitem", { name });
}

test("the account menu speaks english to a person who chose no language", async ({
  page,
}) => {
  await expect(await signOutItem(page, "Sign out")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("a production build told to speaks the development language", async ({
  context,
  page,
}) => {
  await choose(context, PSEUDO_LOCALE);

  await expect(
    await signOutItem(page, pseudoMessage("Sign out")),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", PSEUDO_LOCALE);
});

test("a language nobody speaks falls back to english", async ({
  context,
  page,
}) => {
  await choose(context, "xx");

  await expect(await signOutItem(page, "Sign out")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
