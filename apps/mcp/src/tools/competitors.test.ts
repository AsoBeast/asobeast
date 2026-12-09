import { COMPETITOR_TOOLS } from "@asobeast/mcp-tools";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerCatalogTools } from "./define.js";
import { createHarness, stubFetch } from "./harness.js";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

describe("competitor tools", () => {
  it("registers the competitor list, analysis, suggestions, shelf presence and moves since yesterday as read only tools", () => {
    const { server, tools } = createHarness();
    const { client } = stubFetch(() => ({ status: 200, body: [] }));
    registerCatalogTools(server, client, COMPETITOR_TOOLS);

    for (const name of [
      "list_competitors",
      "competitor_analysis",
      "competitor_suggestions",
      "shelf_presence",
      "competitors_since_yesterday",
    ]) {
      expect(tools.get(name)?.config.annotations?.readOnlyHint).toBe(true);
    }
  });

  it("requests the competitors of the app named", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: [] }));
    registerCatalogTools(server, client, COMPETITOR_TOOLS);

    await tools.get("list_competitors")!.handler({ appId: "app-1" });
    await tools.get("competitor_analysis")!.handler({ appId: "app-1" });
    await tools.get("competitor_suggestions")!.handler({ appId: "app-1" });
    await tools.get("shelf_presence")!.handler({ appId: "app-1" });
    await tools.get("competitors_since_yesterday")!.handler({ appId: "app-1" });

    expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
      "/apps/app-1/competitors",
      "/apps/app-1/competitors/analysis",
      "/apps/app-1/competitors/suggestions",
      "/apps/app-1/competitors/shelf-presence",
      "/apps/app-1/competitors/since-yesterday",
    ]);
  });
});
