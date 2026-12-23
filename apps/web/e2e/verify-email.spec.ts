import type { Page } from "@playwright/test";
import type { ApiErrorEnvelope, AuthUser } from "@asobeast/shared";
import { holdRequest } from "./held-request.mts";
import { activateTwiceInOneTask, hydrated } from "./hydrated.mts";
import { fulfillJson, seedSession } from "./plan-helpers.mts";
import { expect, test } from "./session.mts";
import { openBilling } from "./trial-plans.mts";
import { seedViewer } from "./viewer.mts";

const CONFIRM = "Confirm my email";
const RESEND = "Send me a new link";
const SPENT = "That verification link is no longer valid";

const CONFIRMED_USER: AuthUser = {
  id: "u1",
  email: "owner@example.com",
  emailVerified: true,
  name: "Owner",
  role: "owner",
  plan: "free",
  trialEndsAt: null,
  planExpiresAt: null,
  entitled: true,
  platformOperator: false,
};

const spentLink = () =>
  fulfillJson(404, {
    statusCode: 404,
    error: "Not Found",
    message: SPENT,
    path: "/auth/verify",
    timestamp: new Date().toISOString(),
  });

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function routeVerify(
  page: Page,
  answers: ReadonlyArray<200 | 404>,
  delayMs = 0,
) {
  const posts: string[] = [];
  await page.route("**/api/backend/auth/verify", async (route) => {
    const answer = answers[Math.min(posts.length, answers.length - 1)];
    posts.push(route.request().url());
    await pause(delayMs);
    await route.fulfill(
      answer === 200 ? fulfillJson(200, CONFIRMED_USER) : spentLink(),
    );
  });
  return posts;
}

const seedUnconfirmed = (page: Page) =>
  seedViewer(page.context(), "checkout-pending-unconfirmed");

async function routeResend(page: Page, refusal?: ApiErrorEnvelope) {
  const posts: string[] = [];
  await page.route("**/api/backend/auth/verify/resend", async (route) => {
    posts.push(route.request().url());
    await route.fulfill(
      refusal
        ? fulfillJson(refusal.statusCode, refusal)
        : { status: 204, body: "" },
    );
  });
  return posts;
}

const confirmButton = (page: Page) =>
  page.getByRole("button", { name: CONFIRM });

test.describe("the confirmation page sends one request per press", () => {
  test("a double click on Confirm my email sends one request and shows no refusal", async ({
    page,
  }) => {
    const posts = await routeVerify(page, [200, 404], 300);
    await page.goto("/verify?token=link");

    await (await hydrated(confirmButton(page))).dblclick();

    await expect(page.getByText(SPENT)).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/verify/);
    expect(posts).toHaveLength(1);
  });

  test("two activations of Confirm my email in one task send one request", async ({
    page,
  }) => {
    const posts = await routeVerify(page, [200, 404], 300);
    await page.goto("/verify?token=link");

    await activateTwiceInOneTask(confirmButton(page));

    await expect(page).not.toHaveURL(/\/verify/);
    expect(posts).toHaveLength(1);
    await expect(page.getByText(SPENT)).toHaveCount(0);
  });

  test("Confirm my email keeps focus and says it is busy while the request runs", async ({
    page,
  }) => {
    await routeVerify(page, [200], 1500);
    await page.goto("/verify?token=link");
    const button = await hydrated(confirmButton(page));

    await button.focus();
    await button.press("Enter");

    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).toBeFocused();
    await expect(page).not.toHaveURL(/\/verify/);
  });

  test("a refused link can be pressed again and sends a new request", async ({
    page,
  }) => {
    const posts = await routeVerify(page, [404, 200]);
    await page.goto("/verify?token=link");
    const button = await hydrated(confirmButton(page));

    await button.click();
    await expect(page.getByText(SPENT)).toBeVisible();
    await expect(button).not.toHaveAttribute("aria-disabled", "true");
    await button.click();

    await expect(page).not.toHaveURL(/\/verify/);
    expect(posts).toHaveLength(2);
  });

  test("two activations of Send me a new link in one task send one request", async ({
    page,
  }) => {
    await seedUnconfirmed(page);
    await routeVerify(page, [404]);
    const resends = await routeResend(page);
    await page.goto("/verify?token=spent");
    await (await hydrated(confirmButton(page))).click();
    await expect(page.getByText(SPENT)).toBeVisible();

    await activateTwiceInOneTask(page.getByRole("button", { name: RESEND }));

    await expect(
      page.getByRole("button", { name: "New link sent" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(resends).toHaveLength(1);
  });
});

test.describe("a new link that was refused", () => {
  const WAIT = "Too many confirmation emails. Try again in 12 minutes.";
  const FAILED = "Could not send a new link. Try again shortly.";
  const refusals: Array<[string, number, string, string]> = [
    ["too many links", 429, WAIT, WAIT],
    ["a mail server that is down", 500, "Internal server error", FAILED],
    [
      "a viewer without a session",
      401,
      "Unauthorized",
      "Sign in first, then ask for a new link.",
    ],
  ];

  for (const [name, statusCode, message, shown] of refusals) {
    test(`says why after ${name}`, async ({ page }) => {
      await seedUnconfirmed(page);
      await routeVerify(page, [404]);
      await routeResend(page, {
        statusCode,
        error: "Refused",
        message,
        path: "/auth/verify/resend",
        timestamp: new Date().toISOString(),
      });
      await page.goto("/verify?token=spent");
      await (await hydrated(confirmButton(page))).click();

      await page.getByRole("button", { name: RESEND }).click();

      await expect(page.getByText(shown)).toBeVisible();
      if (message !== shown) {
        await expect(page.getByText(message)).toHaveCount(0);
      }
    });
  }
});

test("offers a new link only once it knows who is signed in", async ({
  page,
}) => {
  await seedUnconfirmed(page);
  await routeVerify(page, [404]);
  await page.goto("/verify?token=spent");
  const button = await hydrated(confirmButton(page));
  const held = await holdRequest(page, /\/auth\/me$/, "GET");
  const asked = page.waitForRequest(/\/auth\/me$/);
  await button.click();
  await asked;
  await expect(page.getByText(SPENT)).toBeVisible();
  await expect(page.getByRole("button", { name: RESEND })).toHaveCount(0);

  held.release();

  await expect(page.getByRole("button", { name: RESEND })).toBeVisible();
});

test("asks again when it could not learn who is signed in", async ({
  page,
}) => {
  await routeVerify(page, [404]);
  await page.goto("/verify?token=spent");
  const button = await hydrated(confirmButton(page));
  await page.route(/\/auth\/me$/, (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await button.click();

  await expect(page.getByText("Could not check your account.")).toBeVisible();
  await expect(page.getByRole("button", { name: RESEND })).toHaveCount(0);

  await page.unroute(/\/auth\/me$/);
  await page.getByRole("button", { name: "Retry" }).click();

  await expect(
    page.getByText("Your email is already confirmed."),
  ).toBeVisible();
});

test("a used link of a confirmed account offers no new link", async ({
  page,
}) => {
  await routeVerify(page, [404]);
  await page.goto("/verify?token=spent");
  await (await hydrated(confirmButton(page))).click();

  await expect(
    page.getByText("Your email is already confirmed."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue" })).toHaveAttribute(
    "href",
    "/",
  );
  await expect(page.getByRole("button", { name: RESEND })).toHaveCount(0);
});

test.describe("confirming on a device that is not signed in", () => {
  const CARD_TEXT =
    "Go back to the tab where you signed up and it continues by itself. To continue on this device, sign in.";

  const cardTitle = (page: Page) =>
    page.getByRole("heading", { level: 1, name: "Your email is confirmed" });

  async function routeSignedOut(page: Page, signedIn: () => boolean) {
    await page.route("**/api/backend/auth/status", (route) =>
      route.fulfill(
        fulfillJson(200, {
          billing: true,
          registrationOpen: true,
          setupRequired: false,
          authenticated: signedIn(),
        }),
      ),
    );
  }

  test("says where to continue, moves focus to the title and sends one request", async ({
    page,
  }) => {
    const posts = await routeVerify(page, [200, 404], 300);
    await routeSignedOut(page, () => false);
    await page.goto("/verify?token=link");

    await (await hydrated(confirmButton(page))).dblclick();

    await expect(cardTitle(page)).toBeFocused();
    await expect(page.getByText(CARD_TEXT)).toBeVisible();
    await expect(confirmButton(page)).toHaveCount(0);
    await expect(page.getByText("did not keep the session cookie")).toHaveCount(
      0,
    );
    await expect(page).toHaveURL(/\/verify\?/);
    expect(posts).toHaveLength(1);
  });

  test("leaves focus alone when it moved on during the request", async ({
    page,
  }) => {
    await routeVerify(page, [200], 600);
    await routeSignedOut(page, () => false);
    await page.goto("/verify?token=link");
    await (await hydrated(confirmButton(page))).click();
    const home = page.getByRole("link", { name: "AsoBeast" });
    await home.focus();

    await expect(cardTitle(page)).toBeVisible();
    await expect(home).toBeFocused();
  });

  test("still says the email is confirmed when the session check gets no answer", async ({
    page,
  }) => {
    const posts = await routeVerify(page, [200]);
    await page.context().clearCookies();
    await page.route("**/api/backend/auth/status", (route) => route.abort());
    await page.goto("/verify?token=link");

    await (await hydrated(confirmButton(page))).click();

    await expect(cardTitle(page)).toBeFocused();
    await expect(page).toHaveURL(/\/verify\?/);
    expect(posts).toHaveLength(1);
  });

  test("a refused link still offers a new one", async ({ page }) => {
    await routeVerify(page, [404]);
    await routeSignedOut(page, () => false);
    await page.goto("/verify?token=spent");

    await (await hydrated(confirmButton(page))).click();

    await expect(page.getByText(SPENT)).toBeVisible();
    await expect(page.getByRole("button", { name: RESEND })).toBeVisible();
    await expect(cardTitle(page)).toHaveCount(0);
  });

  test("a mail app's own browser signs in from the card and reaches the plans", async ({
    page,
  }) => {
    let signedIn = false;
    await page.context().clearCookies();
    await openBilling(page);
    await routeVerify(page, [200]);
    await routeSignedOut(page, () => signedIn);
    await page.route("**/api/backend/auth/login", async (route) => {
      signedIn = true;
      await seedSession(page);
      await seedViewer(page.context(), "checkout-pending");
      await route.fulfill(
        fulfillJson(200, { ...CONFIRMED_USER, entryStep: "choose-plan" }),
      );
    });
    await page.goto("/verify?token=link");
    await (await hydrated(confirmButton(page))).click();

    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("Email").fill("owner@example.com");
    await page.getByLabel("Password", { exact: true }).fill("supersecret1");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/upgrade$/);
  });

  test("a signed in owner goes on to the plans", async ({ page }) => {
    await openBilling(page);
    await seedViewer(page.context(), "checkout-pending");
    await page.route("**/api/backend/auth/verify", (route) =>
      route.fulfill(
        fulfillJson(200, { ...CONFIRMED_USER, entryStep: "choose-plan" }),
      ),
    );
    await page.goto("/verify?token=link");

    await (await hydrated(confirmButton(page))).click();

    await expect(page).toHaveURL(/\/upgrade$/);
  });
});
