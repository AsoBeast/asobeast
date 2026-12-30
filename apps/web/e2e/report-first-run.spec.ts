import type { Locator, Page } from "@playwright/test";
import { RANK_DEPTH, type FirstRunStatus } from "@asobeast/shared";
import {
  APP_1_DETAIL,
  APP_1_VISIBILITY,
  APP_2_SUMMARY,
  APP_AUDIT,
  APP_NEW_KEYWORDS,
  FIRST_RUN_MID,
} from "./fixtures.mts";
import { holdRequest } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { AUDIT_ACTIONS } from "./report-fixtures.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const APP = FIRST_RUN_MID.appId;
const NEXT_POLL_MS = 16_000;
const LONG_AWAY_MS = 5 * 60_000;
const TRACKED = APP_NEW_KEYWORDS.length;

const COLLECTING = /^Positions are being collected now\./;
const SCORING = /^Every tracked keyword was queued for scoring at import\./;
const NO_VISIBILITY = "No visibility recorded yet";
const NO_STEPS = "No action of high or critical priority to list here.";
const NOT_CHECKED = "Not checked yet";

const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

const withReady = (ready: Record<string, number>): FirstRunStatus => ({
  ...FIRST_RUN_MID,
  stages: FIRST_RUN_MID.stages.map((row) => {
    const count = ready[row.stage] ?? row.ready;
    return { ...row, ready: count, complete: count >= row.total };
  }),
});

const RANKED = APP_NEW_KEYWORDS.map((row, index) => ({
  ...row,
  latestPosition: index + 1,
  latestDepth: RANK_DEPTH,
}));

const RANKED_ANSWERS = {
  audit: { ...APP_AUDIT, appId: APP, overall: 91 },
  "first-run": withReady({ rankings: TRACKED }),
  keywords: RANKED,
  summary: {
    ...APP_2_SUMMARY,
    rankDistribution: {
      top1: 1,
      top3: 3,
      top10: 8,
      top50: 8,
      beyond: 0,
      unranked: 0,
    },
  },
  "visibility-history": { points: APP_1_VISIBILITY.points.slice(-1) },
};

const LATER_ACTIONS = {
  items: AUDIT_ACTIONS.slice(0, 1),
  total: 1,
  generatedAt: new Date().toISOString(),
};

const readOf = (path: string, app = APP) =>
  new RegExp(`/api/backend/apps/${app}/${path}(\\?.*)?$`);

async function answerWith(
  page: Page,
  answers: Record<string, unknown>,
  app = APP,
): Promise<void> {
  for (const [path, json] of Object.entries(answers)) {
    await page.route(readOf(path, app), (route) => route.fulfill({ json }));
  }
}

function countReads(page: Page, url: RegExp): () => number {
  let reads = 0;
  page.on("request", (request) => {
    if (url.test(request.url())) reads += 1;
  });
  return () => reads;
}

async function openReport(page: Page, app = APP): Promise<void> {
  await page.clock.install();
  await page.goto(`/apps/${app}/report`);
  await expect(
    page.getByRole("button", { name: "Print report" }),
  ).not.toHaveAttribute("aria-disabled", "true");
  await page.waitForLoadState("networkidle");
}

const keywordTable = (page: Page): Locator =>
  section(page, "Keywords").getByRole("table", {
    name: "Most popular keywords",
  });

const score = (page: Page, value: number): Locator =>
  section(page, "Summary").getByRole("img", {
    name: new RegExp(`^ASO score ${value}`),
  });

const rankCounts = (page: Page): Locator =>
  section(page, "Keywords").getByRole("list", {
    name: "Where your keywords rank",
  });

async function expectCollecting(page: Page): Promise<void> {
  const keywords = section(page, "Keywords");
  await expect(keywords.getByText(COLLECTING)).toBeVisible();
  await expect(keywords.getByText(NO_VISIBILITY)).toBeVisible();
  await expect(rankCounts(page)).toHaveCount(0);
  await expect(score(page, 74)).toBeVisible();
  await expect(keywordTable(page).getByText(NOT_CHECKED)).not.toHaveCount(0);
}

async function expectCollected(page: Page): Promise<void> {
  const keywords = section(page, "Keywords");
  await expect(keywords.getByText(COLLECTING)).toHaveCount(0);
  await expect(keywordTable(page).getByText(NOT_CHECKED)).toHaveCount(0);
  await expect(rankCounts(page)).toHaveText("#11#2–32#4–105");
  await expect(keywords.getByText("Latest visibility")).toBeVisible();
  await expect(score(page, 91)).toBeVisible();
}

test("every figure follows the first run without a reload", async ({
  page,
}) => {
  await openReport(page);
  await expectCollecting(page);
  await answerWith(page, RANKED_ANSWERS);

  await page.clock.fastForward(NEXT_POLL_MS);

  await expectCollected(page);
});

test("the next steps arrive after the positions are complete", async ({
  page,
}) => {
  await openReport(page);
  await answerWith(page, RANKED_ANSWERS);
  await page.clock.fastForward(NEXT_POLL_MS);
  await expectCollected(page);
  const steps = section(page, "Next steps");
  await expect(steps.getByText(NO_STEPS)).toBeVisible();

  await answerWith(page, { actions: LATER_ACTIONS });
  await page.clock.fastForward(NEXT_POLL_MS);

  await expect(steps.getByRole("listitem")).toHaveCount(1);
  await expect(steps.getByText(NO_STEPS)).toHaveCount(0);
});

test("popularity fills in after the positions are complete", async ({
  page,
}) => {
  await openReport(page);
  await answerWith(page, RANKED_ANSWERS);
  await page.clock.fastForward(NEXT_POLL_MS);
  await expectCollected(page);
  const scoring = section(page, "Keywords").getByText(SCORING);
  await expect(scoring).toBeVisible();
  await expect(keywordTable(page).getByText("No Popularity yet")).toHaveCount(
    TRACKED,
  );

  await answerWith(page, {
    "first-run": withReady({ rankings: TRACKED, scores: TRACKED }),
    keywords: RANKED.map((row) => ({ ...row, volume: 47 })),
  });
  await page.clock.fastForward(NEXT_POLL_MS);

  await expect(scoring).toHaveCount(0);
  await expect(keywordTable(page).getByText("No Popularity yet")).toHaveCount(
    0,
  );
});

test("nothing changes on screen or on paper until every figure is read", async ({
  page,
}) => {
  await openReport(page);
  await answerWith(page, RANKED_ANSWERS);
  const held = await holdRequest(page, readOf("summary"), "GET");
  const keywordsRead = page.waitForResponse(readOf("keywords"));
  await page.clock.fastForward(NEXT_POLL_MS);
  await keywordsRead;

  await expectCollecting(page);
  await page.emulateMedia({ media: "print" });
  await expectCollecting(page);
  await expect(page.getByText("had not finished loading")).toHaveCount(0);
  await page.emulateMedia({ media: "screen" });

  held.release();
  await expectCollected(page);
});

test("a figure that fails keeps the page and its note until the next read", async ({
  page,
}) => {
  await openReport(page);
  await answerWith(page, RANKED_ANSWERS);
  await page.route(
    readOf("summary"),
    (route) => route.fulfill({ status: 500, json: { statusCode: 500 } }),
    { times: 1 },
  );
  const failed = page.waitForResponse(readOf("summary"));
  await page.clock.fastForward(NEXT_POLL_MS);
  await failed;

  await expectCollecting(page);
  await expect(page.getByText("could not be loaded")).toHaveCount(0);

  await expect(async () => {
    await page.clock.fastForward(NEXT_POLL_MS);
    await expect(rankCounts(page)).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expectCollected(page);
});

test("the daily run moves the report as one page", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_app_run_advance: crypto.randomUUID() });
  await openReport(page);
  await answerWith(page, RANKED_ANSWERS);
  const held = await holdRequest(page, readOf("summary"), "GET");
  const keywordsRead = page.waitForResponse(readOf("keywords"));
  await page.clock.fastForward(11_000);
  await keywordsRead;

  await expectCollecting(page);

  held.release();
  await expectCollected(page);
});

test("a hidden tab reads nothing and catches up once it is shown", async ({
  page,
}) => {
  await openReport(page);
  await answerWith(page, RANKED_ANSWERS);
  const reads = countReads(page, readOf("first-run"));
  const show = (visible: boolean) =>
    page.evaluate(
      (state) => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => state,
        });
        document.dispatchEvent(
          new Event("visibilitychange", { bubbles: true }),
        );
      },
      visible ? "visible" : "hidden",
    );

  await show(false);
  await page.clock.fastForward(LONG_AWAY_MS);
  await expectCollecting(page);
  expect(reads()).toBe(0);

  await show(true);
  await expectCollected(page);
});

test("an app that finished long ago is not polled", async ({ page }) => {
  await openReport(page, APP_1_DETAIL.id);
  const reads = countReads(
    page,
    readOf("first-run|summary|audit|keywords", APP_1_DETAIL.id),
  );

  await page.clock.runFor(LONG_AWAY_MS);

  await expect(rankCounts(page)).toBeVisible();
  expect(reads()).toBe(0);
});

test("a refresh of a finished app tries a failed figure again", async ({
  page,
}) => {
  await openReport(page, APP_1_DETAIL.id);
  const counts = rankCounts(page);
  await expect(counts).toBeVisible();
  const before = await counts.innerText();
  await answerWith(page, { summary: RANKED_ANSWERS.summary }, APP_1_DETAIL.id);
  const summary = readOf("summary", APP_1_DETAIL.id);
  await page.route(
    summary,
    (route) => route.fulfill({ status: 500, json: { statusCode: 500 } }),
    { times: 1 },
  );
  const failed = page.waitForResponse(summary);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await failed;
  await page.keyboard.press("Escape");
  await expect(counts).toHaveText(before, { useInnerText: true });

  await expect(async () => {
    await page.clock.fastForward(NEXT_POLL_MS);
    await expect(counts).toHaveText("#11#2–32#4–105", { timeout: 1_000 });
  }).toPass();
});

test("a finished app follows an audit that is still running", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_run: "queued" });
  await openReport(page, APP_1_DETAIL.id);
  await expect(score(page, 74)).toBeVisible();

  await page.clock.fastForward(NEXT_POLL_MS);

  await expect(score(page, 77)).toBeVisible();
});

test("a keyword added after the report was opened reaches it", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(`/apps/${APP_1_DETAIL.id}/keywords`);
  const added = await holdRequest(
    page,
    readOf("keywords", APP_1_DETAIL.id),
    "POST",
    (route) => route.fulfill({ status: 201, json: [] }),
  );
  await (
    await hydrated(page.getByRole("button", { name: "Add keywords" }))
  ).click();
  const dialog = page.getByRole("dialog", { name: "Add keywords" });
  await dialog.getByLabel("Keywords", { exact: true }).fill("night timer");
  await dialog.getByRole("button", { name: "Add keywords" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  const opened = page.waitForResponse(readOf("actions", APP_1_DETAIL.id));
  await page.getByRole("link", { name: "Full report" }).click();
  await expect(rankCounts(page)).toBeVisible();
  await opened;
  await answerWith(page, { summary: RANKED_ANSWERS.summary }, APP_1_DETAIL.id);

  added.release();

  await expect(async () => {
    await page.clock.fastForward(NEXT_POLL_MS);
    await expect(rankCounts(page)).toHaveText("#11#2–32#4–105", {
      timeout: 1_000,
    });
  }).toPass();
});

test("keeps the focus, and shows no placeholder while it reads", async ({
  page,
}) => {
  await openReport(page);
  await answerWith(page, RANKED_ANSWERS);
  const print = page.getByRole("button", { name: "Print report" });
  await print.focus();
  const held = await holdRequest(page, readOf("audit"), "GET");
  const keywordsRead = page.waitForResponse(readOf("keywords"));
  await page.clock.fastForward(NEXT_POLL_MS);
  await keywordsRead;

  await expect(page.getByText("Loading this section")).toHaveCount(0);
  await expect(print).not.toHaveAttribute("aria-disabled", "true");

  held.release();
  await expectCollected(page);
  await expect(print).toBeFocused();
});
