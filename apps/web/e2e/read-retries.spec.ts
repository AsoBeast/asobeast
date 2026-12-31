import { randomUUID } from "node:crypto";
import type { Page, Route } from "@playwright/test";
import { STATUS_CODES } from "node:http";
import type { ApiErrorEnvelope } from "@asobeast/shared";
import {
  BUSY_ACTIONS_COOKIE,
  PL_HISTORY_COOKIE,
  SLOW_PORTFOLIO_COOKIE,
} from "./fixtures.mts";
import { chooseKeywordMarket } from "./keyword-controls.mts";
import { fulfillJson } from "./plan-helpers.mts";
import { MOCK_API_URL } from "./localizations.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const LIST_PATH = "/api/backend/apps/app-1/keywords";
const NAMED_WAIT_SECONDS = 1;
const PAST_NAMED_WAIT_MS = 4_000;
const PAST_BACKOFF_MS = 8_000;

type Answer = (route: Route, attempt: number) => Promise<void>;

function refusal(
  statusCode: number,
  retryAfterSeconds?: number,
): ApiErrorEnvelope {
  return {
    statusCode,
    error: STATUS_CODES[statusCode] ?? "Error",
    message: "The keywords could not be read.",
    path: "/apps/app-1/keywords",
    timestamp: "2026-12-16T12:00:00.000Z",
    retryAfterSeconds,
  };
}

const refuseWith =
  (statusCode: number, retryAfterSeconds?: number): Answer =>
  (route) =>
    route.fulfill(
      fulfillJson(statusCode, refusal(statusCode, retryAfterSeconds)),
    );

const keywordRow = (page: Page, text: string) =>
  page.getByRole("checkbox", { name: `Select ${text}` });

const readError = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "Keywords could not be loaded" });

async function switchToPoland(page: Page, answer: Answer): Promise<number[]> {
  await seedCookies(page.context(), { [PL_HISTORY_COOKIE]: "1" });
  await page.goto("/apps/app-1/keywords");
  await expect(keywordRow(page, "focus timer")).toBeVisible();

  const sentAt: number[] = [];
  await page.route(
    (url) =>
      url.pathname === LIST_PATH && url.searchParams.get("country") === "pl",
    (route) => {
      sentAt.push(Date.now());
      return answer(route, sentAt.length);
    },
  );
  await chooseKeywordMarket(page, /^Poland/);
  return sentAt;
}

test("a read that timed out is not sent again", async ({ page }) => {
  const sentAt = await switchToPoland(
    page,
    refuseWith(504, NAMED_WAIT_SECONDS),
  );

  await page.waitForTimeout(PAST_NAMED_WAIT_MS);
  expect(sentAt).toHaveLength(1);
  await expect(readError(page)).toContainText(
    "AsoBeast did not answer in time",
  );
});

test("a read the server failed is not sent again", async ({ page }) => {
  const sentAt = await switchToPoland(page, refuseWith(500));

  await page.waitForTimeout(PAST_BACKOFF_MS);
  expect(sentAt).toHaveLength(1);
  await expect(readError(page)).toBeVisible();
});

test("a refused read is not sent again", async ({ page }) => {
  const sentAt = await switchToPoland(page, refuseWith(404));

  await page.waitForTimeout(PAST_BACKOFF_MS);
  expect(sentAt).toHaveLength(1);
  await expect(readError(page)).toBeVisible();
});

test("a read the proxy could not deliver is sent once more and recovers", async ({
  page,
}) => {
  const sentAt = await switchToPoland(page, (route, attempt) =>
    attempt === 1 ? refuseWith(502)(route, attempt) : route.fallback(),
  );

  await expect(keywordRow(page, "minutnik skupienia")).toBeVisible();
  expect(sentAt).toHaveLength(2);
  const [first = Number.NaN, second = Number.NaN] = sentAt;
  expect(second - first).toBeGreaterThanOrEqual(900);
});

for (const { failure, answer } of [
  { failure: "the proxy could not deliver", answer: refuseWith(502) },
  {
    failure: "a busy server put off",
    answer: refuseWith(503, NAMED_WAIT_SECONDS),
  },
  {
    failure: "lost on the way",
    answer: (route: Route) => route.abort("failed"),
  },
] satisfies { failure: string; answer: Answer }[]) {
  test(`a read ${failure} is sent once more and no further`, async ({
    page,
  }) => {
    const sentAt = await switchToPoland(page, answer);

    await expect.poll(() => sentAt.length).toBe(2);
    await page.waitForTimeout(PAST_BACKOFF_MS);
    expect(sentAt).toHaveLength(2);
    await expect(readError(page)).toBeVisible();
  });
}

test("a read whose turn did not come is sent again until it is served", async ({
  page,
}) => {
  const missedTurn = {
    ...refusal(503, NAMED_WAIT_SECONDS),
    notStarted: true,
  } satisfies ApiErrorEnvelope;
  const sentAt = await switchToPoland(page, (route, attempt) =>
    attempt <= 4
      ? route.fulfill(fulfillJson(503, missedTurn))
      : route.fallback(),
  );

  await expect(keywordRow(page, "minutnik skupienia")).toBeVisible({
    timeout: 15_000,
  });
  expect(sentAt).toHaveLength(5);
});

for (const path of ["/actions", "/apps/app-1/actions"]) {
  test(`${path} reads its list once on the server and once more in the browser while the database is busy`, async ({
    page,
    request,
  }) => {
    const token = randomUUID();
    await seedCookies(page.context(), {
      e2e_request_log: token,
      [BUSY_ACTIONS_COOKIE]: String(NAMED_WAIT_SECONDS),
    });
    const reads = async () => {
      const log = await request.get(
        `${MOCK_API_URL}/__log/actions-requests/${token}`,
      );
      return ((await log.json()) as { count: number }).count;
    };

    await page.goto(path);

    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Actions could not be loaded" }),
    ).toBeVisible();
    await page.waitForTimeout(PAST_NAMED_WAIT_MS);
    expect(await reads()).toBe(2);
  });
}

for (const path of ["/actions", "/apps/app-1/actions"]) {
  test(`${path} names a busy server and shows the list once it answers`, async ({
    page,
    context,
  }) => {
    await seedCookies(context, { [BUSY_ACTIONS_COOKIE]: "3" });
    await page.goto(path);

    await expect(
      page.getByRole("status").filter({ hasText: "The server is busy." }),
    ).toBeVisible();
    await context.clearCookies({ name: BUSY_ACTIONS_COOKIE });

    await expect(page.locator("[id^='action-act-']").first()).toBeVisible();
  });
}

test("the action center never waits for slow app icons", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    [SLOW_PORTFOLIO_COOKIE]: String(PAST_BACKOFF_MS),
  });
  await page.goto("/actions", { waitUntil: "commit" });

  await expect(page.locator("[id^='action-act-']").first()).toBeVisible();
});
