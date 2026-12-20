import type { Page } from "@playwright/test";
import {
  APP_GP_DETAIL,
  APP_REPLY_STATS_ID,
  APP_REPLY_STATS_MARK_ID,
  APP_REPLY_STATS_RIVAL_ID,
} from "./fixtures.mts";
import { holdRequest, pressFromKeyboard } from "./held-request.mts";
import { hydrated } from "./hydrated.mts";
import { collectPageErrors } from "./page-errors.mts";
import {
  replyRate,
  replyTime,
  seedStats,
  STATS_REQUEST,
  statsRequests,
} from "./reply-figures.mts";
import { REPLY_STATS_COOKIE } from "./review-replies.mts";
import { expect, test } from "./session.mts";

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const reviewsOf = (appId: string) => `/apps/${appId}/reviews`;

const stars = (page: Page) =>
  page.getByRole("list", { name: "Reply rate by stars" });

const rows = (page: Page) => page.getByRole("main").getByRole("article");

const composer = (page: Page) =>
  page.getByRole("region", { name: "Reply to review" });

const replyField = (page: Page) =>
  composer(page).getByRole("textbox", { name: "Reply text" });

const fitsWidth = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test.describe("the reviews of an app", () => {
  test("say how many reviews have a reply and how long one takes", async ({
    context,
    page,
  }) => {
    await seedStats(context, "time");
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));

    await expect(replyRate(page)).toContainText("33%");
    await expect(replyRate(page)).toContainText(
      "2 of 6 reviews · 4 without a reply",
    );
    await expect(replyTime(page)).toContainText("14 hours");
    await expect(replyTime(page)).toContainText(
      "Half of 24 replies were faster",
    );
    await expect(stars(page).getByRole("listitem")).toHaveText([
      /^5 stars: 1 of 2 reviews have a reply/,
      /^4 stars: 1 of 2 reviews have a reply/,
      /^3 stars: no reviews/,
      /^2 stars: 0 of 1 review has a reply/,
      /^1 star: 0 of 1 review has a reply/,
    ]);
  });

  test("say there are not enough replies yet, and never zero", async ({
    context,
    page,
  }) => {
    await seedStats(context, "few");
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));

    await expect(replyTime(page)).toContainText("Not enough replies yet");
    await expect(replyTime(page)).toContainText("4 of the 5 replies it needs");
    await expect(replyTime(page)).not.toContainText("0");
  });

  test("follow the period", async ({ page }) => {
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));
    await expect(replyRate(page)).toContainText("2 of 6 reviews");
    const request = page.waitForRequest(STATS_REQUEST);

    await (
      await hydrated(page.getByRole("combobox", { name: "Filter by date" }))
    ).click();
    await page.getByRole("option", { name: "Last 30 days" }).click();

    expect(new URL((await request).url()).searchParams.get("from")).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    await expect(replyRate(page)).toContainText(
      "1 of 5 reviews · 4 without a reply",
    );
    await expect(replyRate(page)).toContainText("20%");
  });

  test("keep the numbers when the list is filtered by stars, version or a search", async ({
    page,
  }) => {
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));
    await expect(replyRate(page)).toContainText("2 of 6 reviews");
    const sent = statsRequests(page);

    await (
      await hydrated(page.getByRole("button", { name: "1", exact: true }))
    ).click();
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole("combobox", { name: "Filter by version" }).click();
    await page.getByRole("option", { name: "v3.4.0" }).click();
    await expect(page).toHaveURL(/version=3\.4\.0/);
    await page.getByRole("textbox", { name: "Search reviews" }).fill("dark");
    await expect(page.getByText("1 of 1 match the search")).toBeVisible();

    await expect(replyRate(page)).toContainText("2 of 6 reviews");
    expect(sent).toEqual([]);
  });

  test("count a reply at once and keep what is written", async ({
    page,
    request,
  }) => {
    await request.post(
      `${MOCK_API_URL}/__reset/review-replies/${APP_REPLY_STATS_MARK_ID}`,
      { failOnStatusCode: true },
    );
    await page.goto(`${reviewsOf(APP_REPLY_STATS_MARK_ID)}?reply=rep-3`);
    await expect(replyRate(page)).toContainText("2 of 6 reviews");
    await (await hydrated(replyField(page))).fill("Dark mode is on our list.");

    await composer(page)
      .getByRole("button", { name: "Mark as replied" })
      .click();

    await expect(replyRate(page)).toContainText(
      "3 of 6 reviews · 3 without a reply",
    );
    await expect(replyField(page)).toHaveValue("Dark mode is on our list.");

    await composer(page).getByRole("button", { name: "Undo" }).click();
    await expect(replyRate(page)).toContainText(
      "2 of 6 reviews · 4 without a reply",
    );
  });

  test("explain both numbers", async ({ page }) => {
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));
    for (const [label, title, words] of [
      [
        "About the reply rate",
        "Reply rate",
        "The share of reviews written in this period that have a reply. A reply in the store counts, and so does a review you marked as replied. A saved draft does not. Reviews from the last day or two lower it until you get to them. The star, version and search filters of the list do not change it.",
      ],
      [
        "About the usual time to reply",
        "Usual time to reply",
        "The time between a review and its first reply, in the middle: half were faster, half slower. Reviews you only marked as replied are left out. The stores tell when a reply was last changed, so a reply edited before AsoBeast first saw it counts from that change.",
      ],
    ] as const) {
      const about = page.getByRole("button", { name: label });
      await pressFromKeyboard(about);

      const tip = page.getByRole("dialog", { name: title });
      await expect(tip).toHaveAccessibleDescription(words);

      await page.keyboard.press("Escape");
      await expect(tip).toHaveCount(0);
      await expect(about).toBeFocused();
    }
  });

  test("keep the list when the numbers cannot be read", async ({
    context,
    page,
  }) => {
    await seedStats(context, "failing");
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));

    await expect(
      page.getByText("Could not load the reply rate."),
    ).toBeVisible();
    await expect(rows(page)).toHaveCount(6);
    await rows(page)
      .filter({ hasText: "Please add dark mode." })
      .getByRole("button", { name: /^Reply to/ })
      .click();
    await expect(composer(page)).toBeVisible();

    await context.clearCookies({ name: REPLY_STATS_COOKIE });
    await pressFromKeyboard(page.getByRole("button", { name: "Retry" }));

    await expect(replyRate(page)).toContainText("2 of 6 reviews");
    await expect(page.locator("body")).not.toBeFocused();
  });

  test("keep the list where it is when the numbers arrive late", async ({
    page,
  }) => {
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));
    const stats = await holdRequest(page, STATS_REQUEST, "GET");
    await (
      await hydrated(page.getByRole("combobox", { name: "Filter by date" }))
    ).click();
    await page.getByRole("option", { name: "Last 30 days" }).click();
    await expect(rows(page)).toHaveCount(5);
    await expect(replyRate(page)).toHaveCount(0);
    const waiting = await rows(page).first().boundingBox();

    stats.release();

    await expect(replyRate(page)).toContainText("1 of 5 reviews");
    expect((await rows(page).first().boundingBox())?.y).toBe(waiting?.y);
  });

  test("say what is not counted for an App Store app without a connection", async ({
    page,
  }) => {
    const note = page.getByText(
      "Only replies posted or marked here are counted until App Store Connect reads the reviews of this app.",
    );
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));
    await expect(note).toBeVisible();

    await page.goto(reviewsOf(APP_GP_DETAIL.id));
    await expect(replyRate(page)).toContainText("reviews");
    await expect(note).toHaveCount(0);
  });

  test("come with the store connections, so an open composer hydrates cleanly", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    const asked: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/store-connections")) {
        asked.push(request.url());
      }
    });

    await page.goto(`${reviewsOf(APP_REPLY_STATS_ID)}?reply=rep-2`);
    await hydrated(replyField(page));
    await page.waitForLoadState("networkidle");

    expect(asked).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("leave the numbers out for a competitor and an app without reviews", async ({
    page,
  }) => {
    await page.goto(reviewsOf(APP_REPLY_STATS_RIVAL_ID));
    await expect(rows(page)).toHaveCount(6);
    await expect(replyRate(page)).toHaveCount(0);

    await page.goto(reviewsOf("app-2"));
    await expect(page.getByText("No reviews stored yet")).toBeVisible();
    await expect(replyRate(page)).toHaveCount(0);
  });

  test("fit a phone", async ({ context, page }) => {
    await seedStats(context, "few");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(reviewsOf(APP_REPLY_STATS_ID));

    await expect(replyTime(page)).toContainText("Not enough replies yet");
    expect(await fitsWidth(page)).toBe(true);
  });
});
