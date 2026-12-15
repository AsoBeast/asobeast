import { expect, type Locator, type Page } from "@playwright/test";
import { type PageSample, repeatedPaths } from "../src/lib/bench/page-sample";
import { readApiCounter, resetApiCounter } from "./personas.mts";

export interface PageMeasure {
  key: string;
  samples: PageSample[];
  median: PageSample;
}

const READY_TIMEOUT_MS = 60_000;
const SETTLE_MS = 1_000;
const BROWSER_API_PREFIX = "/api/backend/";

interface DocumentFacts {
  ttfbMs: number;
  documentBytes: number;
  domNodes: number;
  longTasks: number[];
}

function observeLongTasks(): void {
  const tasks: number[] = [];
  Object.assign(window, { __benchLongTasks: tasks });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) tasks.push(entry.duration);
  }).observe({ type: "longtask", buffered: true });
}

function readDocumentFacts(): DocumentFacts {
  const [navigation] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];
  const tasks = (window as unknown as { __benchLongTasks?: number[] })
    .__benchLongTasks;
  return {
    ttfbMs: navigation ? navigation.responseStart - navigation.startTime : 0,
    documentBytes: navigation
      ? navigation.transferSize || navigation.encodedBodySize
      : 0,
    domNodes: document.getElementsByTagName("*").length,
    longTasks: tasks ?? [],
  };
}

export async function samplePage(
  page: Page,
  url: string,
  ready: Locator,
): Promise<PageSample> {
  await resetApiCounter();
  await page.addInitScript(observeLongTasks);
  let browserApiRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith(BROWSER_API_PREFIX)) {
      browserApiRequests += 1;
    }
  });
  const started = Date.now();
  await page.goto(url, { waitUntil: "commit" });
  await expect(ready).toBeVisible({ timeout: READY_TIMEOUT_MS });
  const readyMs = Date.now() - started;
  await page.waitForTimeout(SETTLE_MS);
  const facts = await page.evaluate(readDocumentFacts);
  const counter = await readApiCounter();
  return {
    ttfbMs: Math.round(facts.ttfbMs),
    readyMs,
    apiRequests: counter.requests,
    apiBytes: counter.bytes,
    browserApiRequests,
    repeatedPaths: repeatedPaths(counter.paths),
    documentBytes: facts.documentBytes,
    longTasks: facts.longTasks.length,
    longTaskMs: Math.round(facts.longTasks.reduce((sum, ms) => sum + ms, 0)),
    domNodes: facts.domNodes,
  };
}
