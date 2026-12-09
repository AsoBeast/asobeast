import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getFunnel,
  getFunnelSpikes,
  getPeerComparison,
  getRankingsComparison,
  getVisibilityHistory,
} from "./analytics";

function stubFetch(): string[] {
  const urls: string[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    urls.push(String(input));
    return Promise.resolve(
      new Response("{}", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  });
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getFunnel", () => {
  it("asks for the days and leaves the market out for every market", async () => {
    const urls = stubFetch();

    await getFunnel("app-1", 90);

    const url = new URL(urls[0]);
    expect(url.pathname).toMatch(/\/apps\/app-1\/funnel$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({ days: "90" });
  });

  it("names the market when one is picked", async () => {
    const urls = stubFetch();

    await getFunnel("app-1", 90, "pl");

    expect(new URL(urls[0]).searchParams.get("country")).toBe("pl");
  });
});

describe("getFunnelSpikes", () => {
  it("asks for the days and the market", async () => {
    const urls = stubFetch();

    await getFunnelSpikes("app-1", 30);
    await getFunnelSpikes("app-1", 30, "pl");

    const url = new URL(urls[0]);
    expect(url.pathname).toMatch(/\/apps\/app-1\/funnel\/spikes$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({ days: "30" });
    expect(new URL(urls[1]).searchParams.get("country")).toBe("pl");
  });
});

describe("getVisibilityHistory", () => {
  it("asks for a comparison only when one is given", async () => {
    const urls = stubFetch();

    await getVisibilityHistory("app-1", { from: "2026-10-01" }, "de");
    await getVisibilityHistory("app-1", {}, undefined, "competitors");

    expect(Object.fromEntries(new URL(urls[0]).searchParams)).toEqual({
      from: "2026-10-01",
      country: "de",
    });
    expect(Object.fromEntries(new URL(urls[1]).searchParams)).toEqual({
      compare: "competitors",
    });
  });
});

describe("getPeerComparison", () => {
  it("requests the peer comparison of one market", async () => {
    const urls = stubFetch();

    await getPeerComparison(
      "app-1",
      { from: "2026-11-01", to: "2026-11-30" },
      "us",
    );

    const url = new URL(urls[0]);
    expect(url.pathname).toMatch(/\/apps\/app-1\/peer-comparison$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      country: "us",
    });
  });

  it("names the market even without a range", async () => {
    const urls = stubFetch();

    await getPeerComparison("app-1", {}, "de");

    expect(Object.fromEntries(new URL(urls[0]).searchParams)).toEqual({
      country: "de",
    });
  });
});

describe("getRankingsComparison", () => {
  it("asks for a rankings comparison with both days and the market", async () => {
    const urls = stubFetch();

    await getRankingsComparison(
      "app-1",
      { from: "2026-11-01", to: "2026-12-01" },
      "de",
    );

    const url = new URL(urls[0]);
    expect(url.pathname).toMatch(/\/apps\/app-1\/rankings\/compare$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: "2026-11-01",
      to: "2026-12-01",
      country: "de",
    });
  });

  it("leaves the days out when the view uses the defaults", async () => {
    const urls = stubFetch();

    await getRankingsComparison("app-1", {});

    expect(new URL(urls[0]).search).toBe("");
  });
});
