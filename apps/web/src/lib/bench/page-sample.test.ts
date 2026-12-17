import { describe, expect, it } from "vitest";
import { medianSample, type PageSample, repeatedPaths } from "./page-sample";

function s(overrides: Partial<PageSample>): PageSample {
  return {
    ttfbMs: 0,
    readyMs: 0,
    apiRequests: 0,
    apiBytes: 0,
    browserApiRequests: 0,
    repeatedPaths: [],
    documentBytes: 0,
    longTasks: 0,
    longTaskMs: 0,
    domNodes: 0,
    ...overrides,
  };
}

describe("medianSample", () => {
  it("takes the median of each numeric field", () => {
    expect(
      medianSample([
        s({ readyMs: 900 }),
        s({ readyMs: 300 }),
        s({ readyMs: 500 }),
      ]).readyMs,
    ).toBe(500);
  });

  it("takes each field's median on its own", () => {
    const median = medianSample([
      s({ readyMs: 1, apiRequests: 9 }),
      s({ readyMs: 2, apiRequests: 3 }),
      s({ readyMs: 3, apiRequests: 5 }),
    ]);
    expect(median.apiRequests).toBe(5);
  });

  it("keeps the repeated paths of the median sample", () => {
    expect(
      medianSample([
        s({ readyMs: 1, repeatedPaths: [] }),
        s({ readyMs: 2, repeatedPaths: ["/apps/x/keywords"] }),
        s({ readyMs: 3, repeatedPaths: [] }),
      ]).repeatedPaths,
    ).toEqual(["/apps/x/keywords"]);
  });

  it("refuses an empty list", () => {
    expect(() => medianSample([])).toThrow();
  });
});

describe("repeatedPaths", () => {
  it("lists every path requested more than once", () => {
    expect(
      repeatedPaths({ "/apps": 1, "/apps/x/keywords": 2, "/auth/me": 3 }),
    ).toEqual(["/apps/x/keywords", "/auth/me"]);
  });
});
