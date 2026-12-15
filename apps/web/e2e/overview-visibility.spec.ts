import type { Page } from "@playwright/test";
import type { AppAnnotationItem, AppAnnotationList } from "@asobeast/shared";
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

const tooltipOn = async (page: Page, daysAgo: number, ...notes: string[]) => {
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
    for (const note of notes) {
      await expect(tooltip).toContainText(note, { timeout: 500 });
    }
  }).toPass();
  return tooltip;
};

test("a visibility day without a daily run says so", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });

  const tooltip = await tooltipOn(
    page,
    MISSED_DAYS_AGO,
    "No daily run that day",
  );

  await expect(tooltip).toContainText("Not checked");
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

  const tooltip = await tooltipOn(
    page,
    LATE_RUN_DAYS_AGO,
    "The daily run finished after midnight UTC",
  );

  await expect(tooltip).toContainText(/Visibility\s*\d+/);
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

const routeAnnotations = (page: Page, annotations: AppAnnotationItem[]) =>
  page.route("**/api/backend/apps/app-1/annotations", (route) =>
    route.fulfill({ json: { annotations } satisfies AppAnnotationList }),
  );

test("a note on a day without a daily run draws its line", async ({
  page,
  context,
}) => {
  await seedCookies(context, { [DAILY_RUNS_COOKIE]: "1" });
  await routeAnnotations(page, []);
  await tooltipOn(page, 2);
  const before = await annotationLines(page).count();

  await page.unrouteAll();
  await routeAnnotations(page, [
    {
      id: "note-missed-day",
      appId: "app-1",
      date: utcDaysAgo(MISSED_DAYS_AGO),
      label: "Note on a missed day",
      market: null,
      tag: null,
      createdAt: new Date().toISOString(),
    },
  ]);
  await tooltipOn(page, MISSED_DAYS_AGO, "Note on a missed day");

  await expect(annotationLines(page)).toHaveCount(before + 1);
});
