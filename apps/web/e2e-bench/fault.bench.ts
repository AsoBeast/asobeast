import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { formatCountry } from "../src/lib/format";
import { composeBenchDatabase } from "./compose-database.mts";
import {
  backendsWaiting,
  FAULT_EXPECTED_MAX_REQUESTS,
  holdTable,
} from "./database-hold.mts";
import { PAST_PROXY_DEADLINE_MS } from "./deadlines.mts";
import {
  PAGE_IDS_FILE,
  type PageIds,
  personaState,
  readApiCounter,
  resetApiCounter,
} from "./personas.mts";

const WATCH_MS = 75_000;
const RESULTS_DIRECTORY = join(__dirname, "..", "bench-results");

test.use({ storageState: personaState("operator") });

test("sends at most the expected upstream reads while the database holds the keywords", async ({
  page,
}) => {
  test.setTimeout(150_000);
  composeBenchDatabase(process.env.DATABASE_URL);
  const { secondMarket } = JSON.parse(
    await readFile(PAGE_IDS_FILE, "utf8"),
  ) as PageIds;
  const listPath = `/apps/${secondMarket.app}/keywords`;
  await page.goto(`${listPath}?country=${secondMarket.opened}`);
  await expect(page.locator("[data-keyword-sheet]").first()).toBeVisible({
    timeout: 60_000,
  });
  await resetApiCounter();
  let upstreamRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === `/api/backend${listPath}`) {
      upstreamRequests += 1;
    }
  });
  const hold = await holdTable("KeywordRanking");
  let waitingAfterProxyGaveUp = 0;
  try {
    const switched = Date.now();
    await page.getByRole("combobox", { name: "Keyword markets" }).click();
    await page
      .getByRole("option", { name: formatCountry(secondMarket.next) })
      .click();
    await page.waitForTimeout(PAST_PROXY_DEADLINE_MS);
    waitingAfterProxyGaveUp = await backendsWaiting();
    await page.waitForTimeout(Math.max(0, WATCH_MS - (Date.now() - switched)));
  } finally {
    await hold.release();
  }
  const apiArrivals = (await readApiCounter()).paths[listPath] ?? 0;
  const result = { upstreamRequests, apiArrivals, waitingAfterProxyGaveUp };
  await mkdir(RESULTS_DIRECTORY, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(":", "-");
  await writeFile(
    join(RESULTS_DIRECTORY, `fault-${stamp}.json`),
    JSON.stringify(result, null, 2),
  );
  process.stdout.write(`fault ${JSON.stringify(result)}\n`);
  expect(upstreamRequests).toBeGreaterThanOrEqual(1);
  expect(upstreamRequests).toBeLessThanOrEqual(FAULT_EXPECTED_MAX_REQUESTS);
  await expect(
    page.getByRole("alert").filter({ hasText: "Keywords could not be loaded" }),
  ).toBeVisible();
});
