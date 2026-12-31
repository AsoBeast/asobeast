import type { BrowserContext, Page } from "@playwright/test";
import {
  holdRequest,
  pressFromKeyboard,
  type HeldRequest,
} from "./held-request.mts";
import { fulfillJson } from "./plan-helpers.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./reporting.mts";

const EMAIL = "owner@example.com";
const PASSWORD = "supersecret1";
const PAGE_SCRIPTS = /\/_next\/static\/.*\.js/;

interface AuthFormCase {
  form: string;
  path: string;
  cookies?: Record<string, string>;
  fill: Record<string, string>;
  button: string;
  request: RegExp;
  sent: Record<string, string>;
}

const AUTH_FORMS: readonly AuthFormCase[] = [
  {
    form: "sign in",
    path: "/login?next=%2Factions",
    fill: { Email: EMAIL, Password: PASSWORD },
    button: "Sign in",
    request: /\/api\/backend\/auth\/login$/,
    sent: { email: EMAIL, password: PASSWORD },
  },
  {
    form: "create account",
    path: "/register?plan=studio",
    cookies: { e2e_setup_required: "1" },
    fill: { "Name (optional)": "Owner", Email: EMAIL, Password: PASSWORD },
    button: "Create account",
    request: /\/api\/backend\/auth\/register$/,
    sent: { name: "Owner", email: EMAIL, password: PASSWORD },
  },
  {
    form: "invitation",
    path: "/invite?token=invite-token",
    fill: { "Name (optional)": "Owner", Password: PASSWORD },
    button: "Accept invitation",
    request: /\/api\/backend\/workspace\/invites\/accept$/,
    sent: { token: "invite-token", name: "Owner", password: PASSWORD },
  },
  {
    form: "forgot password",
    path: "/forgot-password",
    fill: { Email: EMAIL },
    button: "Email me a link",
    request: /\/api\/backend\/auth\/password\/forgot$/,
    sent: { email: EMAIL },
  },
  {
    form: "reset password",
    path: "/reset-password?token=recovery-token",
    fill: { "New password": PASSWORD },
    button: "Set new password",
    request: /\/api\/backend\/auth\/password\/reset$/,
    sent: { token: "recovery-token", password: PASSWORD },
  },
];

const submitButton = (page: Page, { button }: AuthFormCase) =>
  page.getByRole("button", { name: button, exact: true });

const fieldsOf = (page: Page, { fill }: AuthFormCase) =>
  Object.entries(fill).map(([label, value]) => ({
    field: page.getByLabel(label, { exact: true }),
    value,
  }));

async function refuseRequest(page: Page, request: RegExp): Promise<void> {
  await page.route(request, (route) =>
    route.fulfill(
      fulfillJson(400, {
        statusCode: 400,
        error: "Bad Request",
        message: "Refused",
        path: "/auth",
        timestamp: new Date().toISOString(),
      }),
    ),
  );
}

async function fillFields(page: Page, authForm: AuthFormCase): Promise<void> {
  for (const { field, value } of fieldsOf(page, authForm)) {
    await field.fill(value);
  }
}

async function fillWhileLoading(
  page: Page,
  context: BrowserContext,
  authForm: AuthFormCase,
): Promise<HeldRequest> {
  if (authForm.cookies) await seedCookies(context, authForm.cookies);
  const scripts = await holdRequest(page, PAGE_SCRIPTS, "GET");
  await page.goto(authForm.path, { waitUntil: "commit" });
  await fillFields(page, authForm);
  return scripts;
}

async function countSubmits(page: Page): Promise<() => Promise<number>> {
  const submits = await page.evaluateHandle(() => {
    const seen = { count: 0 };
    document.addEventListener("submit", () => (seen.count += 1), true);
    return seen;
  });
  return () => submits.evaluate(({ count }) => count);
}

for (const authForm of AUTH_FORMS) {
  test(`${authForm.form} waits until the page is ready`, async ({
    page,
    context,
  }) => {
    const scripts = await fillWhileLoading(page, context, authForm);
    const submits = await countSubmits(page);
    const button = submitButton(page, authForm);

    for (const { field } of fieldsOf(page, authForm)) {
      await field.press("Enter");
    }
    await button.click({ force: true });

    expect(await submits()).toBe(0);
    await expect(button).toBeDisabled();

    scripts.release();
    await expect(button).toBeEnabled();
    await expect(page).toHaveURL(authForm.path);
  });
}

for (const authForm of AUTH_FORMS) {
  test(`${authForm.form} shows the same page when the browser sends the form`, async ({
    page,
    context,
  }) => {
    await fillWhileLoading(page, context, authForm);

    const sending = page.waitForRequest((request) =>
      request.isNavigationRequest(),
    );
    await page.locator("form").evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
    });

    const { pathname, search } = new URL((await sending).url());
    expect(`${pathname}${search}`).toBe(authForm.path);
    await expect(submitButton(page, authForm)).toBeVisible();
    await expect(page).toHaveURL(authForm.path);
  });
}

for (const authForm of AUTH_FORMS) {
  test(`${authForm.form} sends what was typed while the page loaded`, async ({
    page,
    context,
  }) => {
    await refuseRequest(page, authForm.request);
    const scripts = await fillWhileLoading(page, context, authForm);

    scripts.release();
    await page.waitForLoadState("networkidle");
    const sending = page.waitForRequest(authForm.request);
    await pressFromKeyboard(submitButton(page, authForm));

    expect((await sending).postDataJSON()).toEqual(authForm.sent);
    for (const { field, value } of fieldsOf(page, authForm)) {
      await expect(field).toHaveValue(value);
    }
  });
}

test("a name of spaces is left out of a new account", async ({
  page,
  context,
}) => {
  const createAccount = AUTH_FORMS[1];
  await refuseRequest(page, createAccount.request);
  await seedCookies(context, createAccount.cookies ?? {});
  await page.goto(createAccount.path);
  await fillFields(page, createAccount);
  await page.getByLabel("Name (optional)").fill("   ");

  const sending = page.waitForRequest(createAccount.request);
  await submitButton(page, createAccount).click();

  expect((await sending).postDataJSON()).toEqual({
    email: EMAIL,
    password: PASSWORD,
  });
});
