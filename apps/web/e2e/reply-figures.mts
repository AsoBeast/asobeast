import type { BrowserContext, Page } from "@playwright/test";
import { REPLY_STATS_COOKIE } from "./review-replies.mts";
import { seedCookies } from "./routes.mts";

export const STATS_REQUEST = /\/reviews\/reply-stats(\?|$)/;

export const seedStats = (context: BrowserContext, times: string) =>
  seedCookies(context, { [REPLY_STATS_COOKIE]: times });

const figure = (page: Page, label: string) =>
  page
    .getByRole("main")
    .locator("dl > div")
    .filter({ has: page.getByText(label, { exact: true }) });

export const replyRate = (page: Page) => figure(page, "Reply rate");

export const replyTime = (page: Page) => figure(page, "Usual time to reply");

export function statsRequests(page: Page): URL[] {
  const sent: URL[] = [];
  page.on("request", (request) => {
    if (STATS_REQUEST.test(request.url())) sent.push(new URL(request.url()));
  });
  return sent;
}
