import { describe, expect, it } from "vitest";
import {
  MCP_TOOLS,
  MCP_WRITE_TOOLS,
  annotationsOf,
  requestOf,
  toolByName,
  toolOutput,
  toolsFor,
  withOutcomeNote,
} from "./index";

const track = MCP_WRITE_TOOLS[0]!;
const list = toolByName("list_apps")!;

describe("annotationsOf", () => {
  it("advertises every read tool as read only and nothing else", () => {
    for (const tool of MCP_TOOLS) {
      expect(annotationsOf(tool)).toEqual({ readOnlyHint: true });
    }
  });

  it.each([
    [
      "track_keywords",
      { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    ],
    [
      "untrack_keyword",
      { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    ],
    [
      "add_competitor",
      { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    ],
    [
      "remove_competitor",
      { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    ],
    [
      "set_action_status",
      { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    ],
  ])("advertises %s with its hints", (name, hints) => {
    const tool = MCP_WRITE_TOOLS.find((candidate) => candidate.name === name)!;

    expect(annotationsOf(tool)).toEqual({ readOnlyHint: false, ...hints });
  });
});

describe("toolsFor", () => {
  it("lists the read tools and nothing else for a read scope", () => {
    expect(toolsFor("read")).toEqual(MCP_TOOLS);
  });

  it("lists the read tools then the write tools for a write scope", () => {
    expect(toolsFor("write").map((tool) => tool.name)).toEqual([
      ...MCP_TOOLS.map((tool) => tool.name),
      ...MCP_WRITE_TOOLS.map((tool) => tool.name),
    ]);
  });

  it("hands out a fresh array so a caller cannot grow the catalog", () => {
    toolsFor("read").push(track);

    expect(toolsFor("read")).toHaveLength(MCP_TOOLS.length);
  });
});

describe("requestOf", () => {
  it("resolves a read tool as a GET with its query", () => {
    expect(
      requestOf(toolByName("list_keywords")!, {
        appId: "app-1",
        country: "de",
      }),
    ).toEqual({
      method: "GET",
      path: "/apps/app-1/keywords",
      params: { sort: undefined, country: "de" },
    });
  });

  it("reads the saved keyword fields of an app", () => {
    expect(
      requestOf(toolByName("keyword_fields")!, { appId: "app_1" }),
    ).toEqual({ method: "GET", path: "/apps/app_1/keyword-fields" });
  });

  it("lists the localizations an app ships", () => {
    expect(
      requestOf(toolByName("app_localizations")!, { appId: "app_1" }),
    ).toEqual({ method: "GET", path: "/apps/app_1/localizations" });
  });

  it("reads the target keywords of a localization", () => {
    const tool = toolByName("listing_targets")!;

    expect(requestOf(tool, { appId: "app_1", localization: "en-US" })).toEqual({
      method: "GET",
      path: "/apps/app_1/localizations/en-US/targets",
    });
    expect(annotationsOf(tool)).toMatchObject({ readOnlyHint: true });
    expect(
      tool.inputSchema.safeParse({ appId: "app_1", localization: "xx-YY" })
        .success,
    ).toBe(false);
  });

  it("reads the pages that recommend an app as a read only call", () => {
    const tool = toolByName("shelf_presence")!;

    expect(requestOf(tool, { appId: "app_1" })).toEqual({
      method: "GET",
      path: "/apps/app_1/competitors/shelf-presence",
    });
    expect(annotationsOf(tool)).toMatchObject({ readOnlyHint: true });
    expect(tool.inputSchema.safeParse({ appId: 42 }).success).toBe(false);
    expect(tool.inputSchema.safeParse({}).success).toBe(false);
  });

  it("reads what competitors did since yesterday as a read only call", () => {
    const tool = toolByName("competitors_since_yesterday")!;

    expect(requestOf(tool, { appId: "app_1" })).toEqual({
      method: "GET",
      path: "/apps/app_1/competitors/since-yesterday",
    });
    expect(annotationsOf(tool)).toMatchObject({ readOnlyHint: true });
    expect(tool.inputSchema.safeParse({ appId: 42 }).success).toBe(false);
    expect(tool.inputSchema.safeParse({}).success).toBe(false);
  });

  it("suggests markets as a read only call", () => {
    const tool = toolByName("market_suggestions")!;

    expect(requestOf(tool, { appId: "app_1" })).toEqual({
      method: "GET",
      path: "/apps/app_1/market-suggestions",
    });
    expect(annotationsOf(tool)).toMatchObject({ readOnlyHint: true });
  });

  it("reads today's run of an app as a read only call", () => {
    const tool = toolByName("app_run_status")!;

    expect(requestOf(tool, { appId: "app_1" })).toEqual({
      method: "GET",
      path: "/apps/app_1/run-status",
    });
    expect(requestOf(tool, { appId: "a/b" })).toMatchObject({
      path: "/apps/a%2Fb/run-status",
    });
    expect(annotationsOf(tool)).toMatchObject({ readOnlyHint: true });
  });

  it("reads the days the daily run ran or missed as a read only call", () => {
    const tool = toolByName("daily_runs")!;

    expect(requestOf(tool, {})).toEqual({
      method: "GET",
      path: "/jobs/daily-runs",
      params: { from: undefined, to: undefined },
    });
    expect(requestOf(tool, { from: "2026-12-01", to: "2026-12-06" })).toEqual({
      method: "GET",
      path: "/jobs/daily-runs",
      params: { from: "2026-12-01", to: "2026-12-06" },
    });
    expect(annotationsOf(tool)).toMatchObject({ readOnlyHint: true });
  });

  it("reads one market's keyword fields", () => {
    expect(
      requestOf(toolByName("market_keyword_fields")!, {
        appId: "app_1",
        country: "pl",
      }),
    ).toEqual({
      method: "GET",
      path: "/apps/app_1/keyword-fields/market",
      params: { country: "pl" },
    });
  });

  it("leaves the market to the home storefront when no country is given", () => {
    expect(
      requestOf(toolByName("market_keyword_fields")!, { appId: "app_1" }),
    ).toEqual({
      method: "GET",
      path: "/apps/app_1/keyword-fields/market",
      params: { country: undefined },
    });
  });

  it.each(["PL", "pol", "p", ""])(
    "refuses %s as the country of market_keyword_fields",
    (country) => {
      const tool = toolByName("market_keyword_fields")!;

      expect(
        tool.inputSchema.safeParse({ appId: "app_1", country }).success,
      ).toBe(false);
    },
  );

  it("audits one localization of a market", () => {
    expect(
      requestOf(toolByName("metadata_audit")!, {
        appId: "app_1",
        country: "pl",
        localization: "pl",
      }),
    ).toMatchObject({
      method: "GET",
      path: "/apps/app_1/metadata/audit",
      params: { country: "pl", localization: "pl" },
    });
  });

  it("resolves a write tool with its own method and body", () => {
    expect(
      requestOf(track, { appId: "app-1", keywords: ["habit"] }),
    ).toMatchObject({ method: "POST", path: "/apps/app-1/keywords" });
  });
});

describe("toolOutput", () => {
  it("writes a read tool's body unchanged", () => {
    expect(toolOutput(list, {}, [{ id: "app-1" }])).toBe('[{"id":"app-1"}]');
  });

  it("writes what a write tool says about its own outcome", () => {
    expect(
      toolOutput(
        MCP_WRITE_TOOLS[1]!,
        { appId: "app-1", keywordId: "kw-1" },
        undefined,
      ),
    ).toBe('{"removed":true,"appId":"app-1","keywordId":"kw-1"}');
  });
});

describe("withOutcomeNote", () => {
  const NOTE = "The change may or may not have been applied.";

  it.each([0, 500, 502, 504])(
    "says a write that failed with %s may have been applied",
    (status) => {
      expect(withOutcomeNote(track, status, "down")).toContain(NOTE);
    },
  );

  it.each([200, 201])(
    "says a write that answered %s in a form it could not read may have been applied",
    (status) => {
      expect(withOutcomeNote(track, status, "unreadable")).toContain(NOTE);
    },
  );

  it.each([400, 402, 403, 404, 409, 429])(
    "leaves a refusal with %s as the api worded it",
    (status) => {
      expect(withOutcomeNote(track, status, "refused")).toBe("refused");
    },
  );

  it("never adds the note to a read, which is always safe to repeat", () => {
    expect(withOutcomeNote(list, 504, "slow")).toBe("slow");
    expect(withOutcomeNote(list, 200, "unreadable")).toBe("unreadable");
  });
});
