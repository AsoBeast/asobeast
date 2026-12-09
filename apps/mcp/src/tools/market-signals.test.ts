import { MARKET_SIGNAL_TOOLS } from "@asobeast/mcp-tools";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerCatalogTools } from "./define.js";
import { createHarness, stubFetch } from "./harness.js";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

describe("market signal tools", () => {
  it("passes the market and the window to the peer comparison route", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, MARKET_SIGNAL_TOOLS);

    await tools.get("peer_comparison")!.handler({
      appId: "app-1",
      country: "us",
      from: "2026-11-01",
      to: "2026-11-30",
    });

    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/apps/app-1/peer-comparison");
    expect(url.searchParams.get("country")).toBe("us");
    expect(url.searchParams.get("from")).toBe("2026-11-01");
    expect(url.searchParams.get("to")).toBe("2026-11-30");
  });

  it("leaves an omitted market to the api", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, MARKET_SIGNAL_TOOLS);

    await tools.get("peer_comparison")!.handler({ appId: "app-1" });

    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/apps/app-1/peer-comparison");
    expect(url.searchParams.has("country")).toBe(false);
  });
});
