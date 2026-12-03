import { afterEach, describe, expect, it, vi } from "vitest";
import { getApp, getMarketSuggestions } from "./apps";
import { getChanges } from "./changes";
import { refreshApp } from "./jobs";
import { getMetadataAudit } from "./metadata";
import { getAppScreenshots } from "./screenshots";

function stubFetch(): string[] {
  const requested: string[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    requested.push(String(input));
    return Promise.resolve(
      new Response("{}", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  });
  return requested;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("market aware calls", () => {
  it("asks for a market listing only when a market is named", async () => {
    const requested = stubFetch();

    await getApp("app-1");
    await getApp("app-1", "de");

    expect(requested[0]).toMatch(/\/apps\/app-1$/);
    expect(requested[1]).toMatch(/\/apps\/app-1\?country=de$/);
  });

  it("audits the market it is given", async () => {
    const requested = stubFetch();

    await getMetadataAudit("app-1", "de");

    expect(requested[0]).toMatch(/\/apps\/app-1\/metadata\/audit\?country=de$/);
  });

  it("reads the screenshots of the market it is given", async () => {
    const requested = stubFetch();

    await getAppScreenshots("app-1", "de");
    await getAppScreenshots("app-1");

    expect(requested[0]).toMatch(/\/apps\/app-1\/screenshots\?country=de$/);
    expect(requested[1]).toMatch(/\/apps\/app-1\/screenshots$/);
  });

  it("lists the changes of a market next to the window", async () => {
    const requested = stubFetch();

    await getChanges("app-1", 30, "de");
    await getChanges("app-1", 30);

    expect(requested[0]).toMatch(/\/apps\/app-1\/changes\?days=30&country=de$/);
    expect(requested[1]).toMatch(/\/apps\/app-1\/changes\?days=30$/);
  });

  it("asks for the changes of one owner and the fields named", async () => {
    const requested = stubFetch();

    await getChanges("app-1", 30, undefined, {
      owner: "competitors",
      fields: ["version", "whatsNew"],
    });
    await getChanges("app-1", 30, undefined, { owner: "yours", fields: [] });

    expect(requested[0]).toMatch(
      /\/changes\?days=30&owner=competitors&fields=version%2CwhatsNew$/,
    );
    expect(requested[1]).toMatch(/\/changes\?days=30&owner=yours$/);
  });

  it("refreshes the market it is given", async () => {
    const requested = stubFetch();

    await refreshApp("app-1", "de");
    await refreshApp("app-1");

    expect(requested[0]).toMatch(/\/apps\/app-1\/refresh\?country=de$/);
    expect(requested[1]).toMatch(/\/apps\/app-1\/refresh$/);
  });

  it("asks for the market suggestions of an app", async () => {
    const requested = stubFetch();

    await getMarketSuggestions("app-1");

    expect(requested[0]).toMatch(/\/apps\/app-1\/market-suggestions$/);
  });
});
