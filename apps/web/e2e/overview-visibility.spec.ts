import type { Page } from "@playwright/test";
import { expect, test } from "./session.mts";
import { hoverDaysAgo } from "./chart-hover.mts";
import { LATE_RUN_DAYS_AGO, MISSED_DAYS_AGO } from "./daily-runs.mts";
import {
  APP_1_VISIBILITY,
  DAILY_RUNS_COOKIE,
  utcDaysAgo,
} from "./fixtures.mts";
import { seedCookies } from "./routes.mts";

const PLOTTED_DAYS = APP_1_VISIBILITY.points.length;

const dayTitle = (daysAgo: number) =>
  new Date(`${utcDaysAgo(daysAgo)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const tooltipOn = async (page: Page, daysAgo: number) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/apps/app-1");
  const chart = page.getByRole("region", {
    name: "Search visibility over time",
  });
  const tooltip = chart.getByRole("tooltip");
  await expect(async () => {
    await page.mouse.move(0, 0);
    await hoverDaysAgo(page, chart, daysAgo, PLOTTED_DAYS);
    await expect(tooltip).toContainText(dayTitle(daysAgo), { timeout: 500 });
  }).toPass();
  return tooltip;
};

test("a visibility day without a daily run says so", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });

  const tooltip = await tooltipOn(page, MISSED_DAYS_AGO);

  await expect(tooltip).toContainText("Not checked");
  await expect(tooltip).toContainText("No daily run that day");
  await expect(tooltip).not.toContainText("Visibility");
});

test("a visibility day that ran keeps its value", async ({ page, context }) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });

  const tooltip = await tooltipOn(page, 2);

  await expect(tooltip).toContainText(/Visibility\s*\d+/);
  await expect(tooltip).not.toContainText("No daily run that day");
});

test("a visibility day whose run finished after midnight UTC says so", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });

  const tooltip = await tooltipOn(page, LATE_RUN_DAYS_AGO);

  await expect(tooltip).toContainText(/Visibility\s*\d+/);
  await expect(tooltip).toContainText(
    "The daily run finished after midnight UTC",
  );
});

test("the visibility chart without the cookie is unchanged", async ({
  page,
}) => {
  const tooltip = await tooltipOn(page, MISSED_DAYS_AGO);

  await expect(tooltip).toContainText(/Visibility\s*\d+/);
  await expect(tooltip).not.toContainText("No daily run that day");
});

const annotationLines = (page: Page) =>
  page
    .getByRole("region", { name: "Search visibility over time" })
    .locator('.recharts-reference-line line[stroke="var(--info)"]');

test("a note on a day without a daily run draws its line", async ({
  page,
  context,
  request,
}) => {
  await request.post("http://localhost:4100/__reset/app-annotations");
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });
  await tooltipOn(page, 2);
  const before = await annotationLines(page).count();

  await request.post("http://localhost:4100/apps/app-1/annotations", {
    data: { date: utcDaysAgo(MISSED_DAYS_AGO), label: "Note on a missed day" },
  });
  const tooltip = await tooltipOn(page, MISSED_DAYS_AGO);

  await expect(tooltip).toContainText("Note on a missed day");
  await expect(annotationLines(page)).toHaveCount(before + 1);
  await request.post("http://localhost:4100/__reset/app-annotations");
});
