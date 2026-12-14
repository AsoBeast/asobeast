import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "@playwright/test";
import { medianSample, type PageSample } from "../src/lib/bench/page-sample";
import { type PageMeasure, samplePage } from "./page-metrics.mts";
import { PAGE_CASES } from "./pages.mts";
import {
  benchSize,
  PAGE_IDS_FILE,
  type PageIds,
  personaState,
} from "./personas.mts";

const SAMPLES = 3;
const RESULTS_DIRECTORY = join(__dirname, "..", "bench-results");
const measures: PageMeasure[] = [];

async function pageIds(): Promise<PageIds> {
  return JSON.parse(await readFile(PAGE_IDS_FILE, "utf8")) as PageIds;
}

function pageTable(rows: PageMeasure[]): string {
  const header = [
    `${benchSize()} pages`,
    "",
    "| Page | Ready ms | TTFB ms | API requests | API KB | Browser API | Long tasks ms | DOM nodes | Repeated paths |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  const lines = [...rows]
    .sort((a, b) => b.median.readyMs - a.median.readyMs)
    .map(({ key, median }) =>
      [
        key,
        median.readyMs,
        median.ttfbMs,
        median.apiRequests,
        Math.round(median.apiBytes / 1024),
        median.browserApiRequests,
        median.longTaskMs,
        median.domNodes,
        median.repeatedPaths.join(", ") || "none",
      ].join(" | "),
    )
    .map((line) => `| ${line} |`);
  return [...header, ...lines].join("\n");
}

for (const pageCase of PAGE_CASES) {
  test.describe(pageCase.key, () => {
    test.use({ storageState: personaState(pageCase.persona) });

    test(`renders ${pageCase.key} with its data`, async ({ context }) => {
      const url = pageCase.path(await pageIds());
      const samples: PageSample[] = [];
      for (let index = 0; index < SAMPLES; index += 1) {
        const page = await context.newPage();
        samples.push(await samplePage(page, url, pageCase.ready(page)));
        await page.close();
      }
      measures.push({
        key: pageCase.key,
        samples,
        median: medianSample(samples),
      });
    });
  });
}

test.afterAll(async () => {
  if (measures.length === 0) return;
  await mkdir(RESULTS_DIRECTORY, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(":", "-");
  await writeFile(
    join(RESULTS_DIRECTORY, `pages-${benchSize()}-${stamp}.json`),
    JSON.stringify({ size: benchSize(), pages: measures }, null, 2),
  );
  process.stdout.write(`${pageTable(measures)}\n`);
});
