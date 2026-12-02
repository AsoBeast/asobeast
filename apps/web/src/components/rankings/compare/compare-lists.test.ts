import { describe, expect, it } from "vitest";
import type { RankingsComparison } from "@asobeast/shared";
import { COMPARE_LISTS } from "@/lib/search-params";
import {
  COMPARE_LIST_EMPTY,
  COMPARE_LIST_LABELS,
  keywordChartHref,
  listRows,
} from "./compare-lists";

const row = (keywordId: string) => ({
  keywordId,
  text: keywordId,
  country: "us",
  from: 14,
  fromDepth: 200,
  to: 6,
  toDepth: 200,
  isNew: false,
});

describe("compare lists", () => {
  it("reads each list from its field", () => {
    const comparison = {
      enteredTopTen: [row("a")],
      leftTopTen: [row("b")],
      newlyRanked: [row("c")],
      noLongerRanked: [row("d")],
    } as unknown as RankingsComparison;

    expect(
      COMPARE_LISTS.map((list) =>
        listRows(comparison, list).map((item) => item.keywordId),
      ),
    ).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  it("labels and words every list", () => {
    for (const list of COMPARE_LISTS) {
      expect(COMPARE_LIST_LABELS[list]).not.toBe("");
      expect(COMPARE_LIST_EMPTY[list]).toMatch(/between these days\.$/);
    }
  });

  it("links a keyword to its chart in the same market", () => {
    expect(keywordChartHref("app-1", "kw-1", "de")).toBe(
      "/apps/app-1/rankings?keywords=kw-1&country=de",
    );
    expect(keywordChartHref("app-1", "kw-1", undefined)).toBe(
      "/apps/app-1/rankings?keywords=kw-1",
    );
  });
});
