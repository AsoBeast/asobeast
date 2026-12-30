import type { APIRequestContext } from "@playwright/test";
import { startsAtChosenHour } from "./run-clock.mts";
import { expect, test } from "./session.mts";

const MOCK_API_URL = `http://localhost:${process.env.MOCK_API_PORT ?? 4100}`;
const MINUTE_MS = 60_000;

const sinceNow = (moment: number) => Math.abs(moment - Date.now());

async function refusedAt(request: APIRequestContext, url: string) {
  const refused = await request.get(url);
  const { timestamp } = (await refused.json()) as { timestamp: string };
  return Date.parse(timestamp);
}

test("a run in CI starts at noon UTC", () => {
  test.skip(!process.env.CI, "a local run keeps the clock of the machine");
  test.skip(startsAtChosenHour(), "the run was given another hour");

  expect(new Date().getUTCHours()).toBe(12);
});

test("the page, the web server, the mock api and the specs read one clock", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const read = await page.evaluate(() => [
    Date.now(),
    new Date().getTime(),
    Date.parse(Date()),
  ]);
  for (const moment of read) expect(sinceNow(moment)).toBeLessThan(MINUTE_MS);

  for (const url of [
    `${MOCK_API_URL}/no-such-route`,
    "/api/backend/%E0%A4%A",
  ]) {
    expect(sinceNow(await refusedAt(request, url))).toBeLessThan(MINUTE_MS);
  }
});
