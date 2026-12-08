import type { Locator, Page } from "@playwright/test";

export const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (box === null) throw new Error("The element has no layout box");
  return {
    left: box.x,
    right: box.x + box.width,
    top: box.y,
    bottom: box.y + box.height,
  };
};

export const hoverDaysAgo = async (
  page: Page,
  chart: Locator,
  daysAgo: number,
  days = 30,
) => {
  const plot = await boxOf(chart.locator(".recharts-cartesian-grid"));
  const dayWidth = (plot.right - plot.left) / (days - 1);
  await page.mouse.move(
    plot.right - daysAgo * dayWidth,
    (plot.top + plot.bottom) / 2,
  );
};
