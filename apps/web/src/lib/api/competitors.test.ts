import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getCompetitorAnalysis,
  getCompetitorsSinceYesterday,
} from "./competitors";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getCompetitorAnalysis", () => {
  it("asks for the analysis of the app", async () => {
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

    await getCompetitorAnalysis("app-1");

    expect(new URL(urls[0]).pathname).toMatch(
      /\/apps\/app-1\/competitors\/analysis$/,
    );
  });
});

describe("getCompetitorsSinceYesterday", () => {
  it("asks what the app's competitors did since yesterday, with no market", async () => {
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

    await getCompetitorsSinceYesterday("app-1");

    const url = new URL(urls[0]);
    expect(url.pathname).toMatch(
      /\/apps\/app-1\/competitors\/since-yesterday$/,
    );
    expect(url.search).toBe("");
  });
});
