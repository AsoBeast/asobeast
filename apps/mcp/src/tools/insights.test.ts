import { INSIGHT_TOOLS } from "@asobeast/mcp-tools";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerCatalogTools } from "./define.js";
import { createHarness, stubFetch } from "./harness.js";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

describe("insight tools", () => {
  it("joins keyword ids and passes the date window for ranking_history", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    await tools.get("ranking_history")!.handler({
      appId: "app-1",
      keywordIds: ["k1", "k2"],
      from: "2026-07-01",
      to: "2026-07-24",
    });

    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/apps/app-1/rankings");
    expect(url.searchParams.get("keywordIds")).toBe("k1,k2");
    expect(url.searchParams.get("from")).toBe("2026-07-01");
    expect(url.searchParams.get("to")).toBe("2026-07-24");
  });

  it("requests the comparison route with both days", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    await tools.get("compare_rankings")!.handler({
      appId: "app-1",
      from: "2026-11-01",
      to: "2026-12-01",
    });

    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/apps/app-1/rankings/compare");
    expect(url.searchParams.get("from")).toBe("2026-11-01");
    expect(url.searchParams.get("to")).toBe("2026-12-01");
    expect(url.searchParams.has("country")).toBe(false);
  });

  it("omits keywordIds when the list is empty", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    await tools.get("ranking_history")!.handler({
      appId: "app-1",
      keywordIds: [],
    });

    const url = new URL(calls[0]!.url);
    expect(url.searchParams.has("keywordIds")).toBe(false);
  });

  it("routes serp_snapshot by keyword id with an optional date", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    await tools.get("serp_snapshot")!.handler({ keywordId: "k9" });
    await tools
      .get("serp_snapshot")!
      .handler({ keywordId: "k9", date: "2026-07-20" });

    expect(new URL(calls[0]!.url).pathname).toBe("/keywords/k9/serp");
    expect(new URL(calls[0]!.url).searchParams.has("date")).toBe(false);
    expect(new URL(calls[1]!.url).searchParams.get("date")).toBe("2026-07-20");
  });

  it("routes alert_events with its types joined and no absent app", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({
      status: 200,
      body: { events: [], nextCursor: null },
    }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    await tools.get("alert_events")!.handler({
      type: ["rank.dropped", "chart.entered"],
      since: "2026-11-01",
    });

    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/alerts/events");
    expect(url.searchParams.get("type")).toBe("rank.dropped,chart.entered");
    expect(url.searchParams.get("since")).toBe("2026-11-01");
    expect(url.searchParams.has("appId")).toBe(false);
  });

  it("routes change_impact with its window and market", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    await tools.get("change_impact")!.handler({
      appId: "app-1",
      days: 30,
      country: "gb",
    });

    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/apps/app-1/changes/impact");
    expect(url.searchParams.get("days")).toBe("30");
    expect(url.searchParams.get("country")).toBe("gb");
  });

  it("returns a version note when change_impact 404s", async () => {
    const { server, tools } = createHarness();
    const { client } = stubFetch(() => ({
      status: 404,
      body: {
        statusCode: 404,
        error: "Not Found",
        message: "Cannot GET /apps/app-1/changes/impact",
        path: "/apps/app-1/changes/impact",
        timestamp: "2026-07-24T00:00:00.000Z",
      },
    }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    const result = await tools
      .get("change_impact")!
      .handler({ appId: "app-1" });

    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain(
      "not available on this instance",
    );
  });

  it("returns a version note when audit_history 404s", async () => {
    const { server, tools } = createHarness();
    const { client } = stubFetch(() => ({
      status: 404,
      body: {
        statusCode: 404,
        error: "Not Found",
        message: "Cannot GET /apps/app-1/audit/history",
        path: "/apps/app-1/audit/history",
        timestamp: "2026-07-24T00:00:00.000Z",
      },
    }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    const result = await tools
      .get("audit_history")!
      .handler({ appId: "app-1" });

    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain(
      "not available on this instance",
    );
  });

  it("passes the review filters and no absent ones", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({ status: 200, body: {} }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    await tools.get("list_reviews")!.handler({ appId: "app-1" });
    await tools.get("list_reviews")!.handler({
      appId: "app-1",
      score: 1,
      version: "2.0.0",
      replyState: "needs_reply",
      from: "2026-09-15",
      sort: "lowest",
    });

    const bare = new URL(calls[0]!.url);
    expect(bare.pathname).toBe("/apps/app-1/reviews");
    expect(bare.search).toBe("");

    const filtered = new URL(calls[1]!.url);
    expect(filtered.searchParams.get("score")).toBe("1");
    expect(filtered.searchParams.get("version")).toBe("2.0.0");
    expect(filtered.searchParams.get("replyState")).toBe("needs_reply");
    expect(filtered.searchParams.get("from")).toBe("2026-09-15");
    expect(filtered.searchParams.get("sort")).toBe("lowest");
  });

  it("routes review_themes with its filters and no absent ones", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({
      status: 200,
      body: { themes: [], reviews: 0, negativeScoreMax: 2 },
    }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    const tool = tools.get("review_themes");
    if (!tool) throw new Error("review_themes is not registered");
    await tool.handler({
      appId: "app-1",
      score: 2,
      from: "2026-11-01",
      replyState: "needs_reply",
      sort: "lowest",
      compare: "previous",
    });

    const [call] = calls;
    if (!call) throw new Error("review_themes sent no request");
    const url = new URL(call.url);
    expect(url.pathname).toBe("/apps/app-1/reviews/themes");
    expect(url.searchParams.get("score")).toBe("2");
    expect(url.searchParams.get("from")).toBe("2026-11-01");
    expect(url.searchParams.get("replyState")).toBe("needs_reply");
    expect(url.searchParams.get("sort")).toBe("lowest");
    expect(url.searchParams.get("compare")).toBe("previous");
    expect(url.searchParams.has("version")).toBe(false);
    expect(url.searchParams.has("limit")).toBe(false);
  });

  it("routes workspace_reviews with its lists joined and the cursor", async () => {
    const { server, tools } = createHarness();
    const { calls, client } = stubFetch(() => ({
      status: 200,
      body: { reviews: [], nextCursor: null, counts: {} },
    }));
    registerCatalogTools(server, client, INSIGHT_TOOLS);

    const tool = tools.get("workspace_reviews");
    if (!tool) throw new Error("workspace_reviews is not registered");
    await tool.handler({});
    await tool.handler({
      appId: ["app-1", "app-2"],
      store: "APP_STORE",
      folderId: "folder-1",
      score: 1,
      from: "2026-11-01",
      replyState: ["needs_reply", "updated"],
      sort: "lowest",
      cursor: "a+b/c=",
      limit: 20,
    });

    const [bareCall, filteredCall] = calls;
    if (!bareCall || !filteredCall) {
      throw new Error("workspace_reviews did not send both requests");
    }
    const bare = new URL(bareCall.url);
    expect(bare.pathname).toBe("/reviews");
    expect(bare.search).toBe("");

    const filtered = new URL(filteredCall.url);
    expect(Object.fromEntries(filtered.searchParams)).toEqual({
      appId: "app-1,app-2",
      store: "APP_STORE",
      folderId: "folder-1",
      score: "1",
      from: "2026-11-01",
      replyState: "needs_reply,updated",
      sort: "lowest",
      cursor: "a+b/c=",
      limit: "20",
    });
  });
});
