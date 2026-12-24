import { type Page } from "@playwright/test";
import {
  CONFIRM_POLL_ANSWERS,
  CONFIRM_POLL_MS,
} from "../src/lib/confirm-email-polling";
import { holdRequest } from "./held-request.mts";
import { fulfillJson, seedSession } from "./plan-helpers.mts";
import { openEmbedded } from "./embedded-checkout.mts";
import { layoutBox } from "./layout-box.mts";
import { expect, test } from "./reporting.mts";
import { openBilling, openRegistration } from "./trial-plans.mts";
import { seedViewer, type Viewer } from "./viewer.mts";

const CONFIRM_SENTENCE =
  "Thank you for registering. We sent a link to owner@example.com. Open it to continue to your free trial.";

async function register(page: Page) {
  await page.goto("/register");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password", { exact: true }).fill("supersecret1");
  await page.getByRole("button", { name: "Create account" }).click();
}

async function openAs(page: Page, viewer: Viewer) {
  await seedViewer(page.context(), viewer);
  await seedSession(page);
  await openBilling(page);
}

test.describe("the confirmation page", () => {
  test("registration lands on a page that asks for the link and nothing else", async ({
    page,
  }) => {
    await seedViewer(page.context(), "checkout-pending-unconfirmed");
    await openRegistration(page);
    await openBilling(page);
    let stripeRequests = 0;
    await page.route("https://js.stripe.com/**", async (route) => {
      stripeRequests += 1;
      await route.abort();
    });

    await register(page);

    await expect(page).toHaveURL(/\/confirm-email$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Confirm your email" }),
    ).toBeVisible();
    await expect(page.getByText(CONFIRM_SENTENCE)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Send a new link" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Indie/ })).toHaveCount(0);
    expect(stripeRequests).toBe(0);
  });

  test("a long address stays inside the page and is never translated", async ({
    page,
  }) => {
    const email = `${"long.address.".repeat(5)}@${"department.".repeat(6)}example.com`;
    await openAs(page, "checkout-pending-unconfirmed");
    await page.route("**/api/backend/auth/me", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), email },
      });
    });

    await page.goto("/confirm-email");

    const header = page.getByRole("banner").getByText(email);
    await expect(header).toHaveAttribute("translate", "no");
    await expect(page.getByRole("main").locator("strong")).toHaveAttribute(
      "translate",
      "no",
    );
    for (const width of [660, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
    }
  });

  test("shows the email step as the current one above the card", async ({
    page,
  }) => {
    await openAs(page, "checkout-pending-unconfirmed");

    await page.goto("/confirm-email");

    const steps = page.getByRole("list", { name: "Sign up steps" });
    await expect(steps.locator("[aria-current='step']")).toHaveText(
      /Email confirmed/,
    );
    await expect(steps.getByRole("listitem").last()).toHaveText(
      /Choose a plan/,
    );
    const [stepsBox, headingBox] = await Promise.all([
      layoutBox(steps),
      layoutBox(page.getByRole("heading", { level: 1 })),
    ]);
    expect(stepsBox.y).toBeLessThan(headingBox.y);
  });

  test("sends one new link and says so", async ({ page }) => {
    await openAs(page, "checkout-pending-unconfirmed");
    let resends = 0;
    await page.route("**/api/backend/auth/verify/resend", async (route) => {
      resends += 1;
      await route.fulfill({ status: 204, body: "" });
    });

    await page.goto("/confirm-email");
    await page.getByRole("button", { name: "Send a new link" }).click();

    await expect(
      page.getByRole("button", { name: "New link sent" }),
    ).toBeVisible();
    expect(resends).toBe(1);
  });

  for (const [viewer, destination] of [
    ["checkout-pending", /\/upgrade$/],
    ["customer", /localhost:3000\/$/],
    ["member", /localhost:3000\/$/],
  ] as const) {
    test(`sends ${viewer} away from the confirmation page`, async ({
      page,
    }) => {
      await openAs(page, viewer);

      await page.goto("/confirm-email");

      await expect(page).toHaveURL(destination);
    });
  }

  test("the wall sends an unconfirmed owner to the confirmation page", async ({
    page,
  }) => {
    await openAs(page, "checkout-pending-unconfirmed");

    await page.goto("/upgrade");

    await expect(page).toHaveURL(/\/confirm-email$/);
  });

  test("signs out from the confirmation page", async ({ page }) => {
    await openAs(page, "checkout-pending-unconfirmed");
    let signOuts = 0;
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().endsWith("/api/backend/auth/logout")
      ) {
        signOuts += 1;
      }
    });

    await page.goto("/confirm-email");
    await page.getByRole("button", { name: "Sign out" }).first().click();

    await expect(page).toHaveURL(/\/login$/);
    expect(signOuts).toBe(1);
  });

  test("the link lands an unconfirmed owner back on the confirmation page", async ({
    page,
  }) => {
    await seedViewer(page.context(), "checkout-pending-unconfirmed");
    await openBilling(page);

    await page.goto("/verify?token=abc");
    await page.getByRole("button", { name: "Confirm my email" }).click();

    await expect(page).toHaveURL(/\/confirm-email$/);
  });

  test("leaves for the wall once the address is confirmed in another tab", async ({
    page,
  }) => {
    await openAs(page, "checkout-pending-unconfirmed");
    const hydrated = page.waitForResponse("**/api/backend/auth/me");
    await page.goto("/confirm-email");
    await (await hydrated).finished();
    await seedViewer(page.context(), "checkout-pending");

    await page.evaluate(() =>
      window.dispatchEvent(new Event("visibilitychange")),
    );

    await expect(page).toHaveURL(/\/upgrade$/);
  });
});

test("the waiting page leaves a payment form of another tab open", async ({
  page,
  context,
}) => {
  await openAs(page, "checkout-pending-unconfirmed");
  const hydrated = page.waitForResponse("**/api/backend/auth/me");
  await page.goto("/confirm-email");
  await (await hydrated).finished();
  const held = await holdRequest(page, /\/auth\/me$/, "GET");
  const paying = await context.newPage();
  await openEmbedded(paying);
  await paying.goto("/upgrade");
  await paying.getByRole("button", { name: /^Ultimate,/ }).click();
  const form = paying.locator('[data-mounted^="cs_price_ultimate_month"]');
  await expect(form).toHaveCount(1);
  held.release();

  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );

  const title = page.getByRole("heading", {
    level: 1,
    name: "Your email is confirmed",
  });
  await expect(title).toBeFocused();
  await expect(
    page.getByText("The payment form is open in another tab or window."),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/confirm-email$/);
  await expect(form).toHaveCount(1);

  await page.getByRole("button", { name: "Continue here" }).click();

  await expect(page).toHaveURL(/\/upgrade$/);
});

test("a payment form that could not start is not an open one", async ({
  page,
  context,
}) => {
  await openEmbedded(page);
  await page.route("https://js.stripe.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `window.Stripe = () => ({
        createEmbeddedCheckoutPage: () => Promise.reject(new Error("no form")),
      });
      window.Stripe.version = "endive";`,
    }),
  );
  await page.goto("/upgrade");
  await page.getByRole("button", { name: /^Ultimate,/ }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  const other = await context.newPage();
  await other.goto("/brand/mark.png");

  const answered = await other.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const channel = new BroadcastChannel("asobeast-checkout");
        channel.onmessage = () => resolve(true);
        channel.postMessage({ kind: "asked" });
        setTimeout(() => resolve(false), 500);
      }),
  );

  expect(answered).toBe(false);
});

test.describe("the confirmation page asks by itself", () => {
  const ME = "**/api/backend/auth/me";
  const STATUS = "**/api/backend/auth/status";

  const answerMe = (page: Page) => page.waitForResponse(ME);

  async function waitAnInterval(page: Page) {
    const answered = answerMe(page);
    await page.clock.runFor(CONFIRM_POLL_MS);
    await (await answered).finished();
  }

  async function openWaiting(page: Page) {
    await openAs(page, "checkout-pending-unconfirmed");
    await page.clock.install();
    const answered = answerMe(page);
    await page.goto("/confirm-email");
    await (await answered).finished();
  }

  const setVisibility = (page: Page, state: DocumentVisibilityState) =>
    page.evaluate((visibility) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => visibility,
      });
      window.dispatchEvent(new Event("visibilitychange"));
    }, state);

  function countReads(page: Page) {
    const reads = { count: 0 };
    page.on("request", (request) => {
      if (request.url().endsWith("/api/backend/auth/me")) reads.count += 1;
    });
    return reads;
  }

  test("a tab that stays visible moves on once the address is confirmed elsewhere", async ({
    page,
  }) => {
    await openWaiting(page);
    await waitAnInterval(page);
    await expect(page).toHaveURL(/\/confirm-email$/);
    await seedViewer(page.context(), "checkout-pending");

    await waitAnInterval(page);

    await expect(page).toHaveURL(/\/upgrade$/);
  });

  test("a hidden tab asks nothing and moves on when it is shown again", async ({
    page,
  }) => {
    await openWaiting(page);
    await setVisibility(page, "hidden");
    const reads = countReads(page);
    await seedViewer(page.context(), "checkout-pending");

    for (let interval = 0; interval < 3; interval += 1) {
      await page.clock.runFor(CONFIRM_POLL_MS);
    }
    expect(reads.count).toBe(0);
    await setVisibility(page, "visible");

    await expect(page).toHaveURL(/\/upgrade$/);
  });

  test("a tab whose session ended keeps the card and stops asking", async ({
    page,
  }) => {
    test.slow();
    await openWaiting(page);
    await page.route(ME, (route) =>
      route.fulfill(
        fulfillJson(401, {
          statusCode: 401,
          error: "Unauthorized",
          message: "Not authenticated",
          path: "/auth/me",
          timestamp: new Date().toISOString(),
        }),
      ),
    );
    const reads = countReads(page);

    for (let answers = 1; answers < CONFIRM_POLL_ANSWERS; answers += 1) {
      await waitAnInterval(page);
    }
    expect(reads.count).toBe(CONFIRM_POLL_ANSWERS - 1);
    await page.clock.runFor(CONFIRM_POLL_MS * 3);

    expect(reads.count).toBe(CONFIRM_POLL_ANSWERS - 1);
    await expect(
      page.getByRole("heading", { level: 1, name: "Confirm your email" }),
    ).toBeVisible();
  });

  test("a first read that fails does not leave the tab silent", async ({
    page,
  }) => {
    let failed = false;
    await page.route(ME, (route) => {
      if (failed) return route.continue();
      failed = true;
      return route.abort();
    });
    await openAs(page, "checkout-pending-unconfirmed");
    await page.clock.install();
    const lost = page.waitForEvent("requestfailed", (request) =>
      request.url().endsWith("/api/backend/auth/me"),
    );
    await page.goto("/confirm-email");
    await lost;
    await seedViewer(page.context(), "checkout-pending");

    await waitAnInterval(page);

    await expect(page).toHaveURL(/\/upgrade$/);
  });

  test("a sign in status that cannot be read does not leave the tab silent", async ({
    page,
  }) => {
    await page.route(STATUS, (route) => route.abort());

    await openWaiting(page);
    await seedViewer(page.context(), "checkout-pending");
    await waitAnInterval(page);

    await expect(page).toHaveURL(/\/upgrade$/);
  });
});
