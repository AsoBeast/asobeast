import { describe, expect, it } from "vitest";
import type { RankingsComparison } from "@asobeast/shared";
import { compareFacts } from "./compare-footer";

const comparison = (
  toDay: string | null,
  depths: number[],
): RankingsComparison =>
  ({
    to: { day: toDay },
    enteredTopTen: depths.map((toDepth) => ({ toDepth })),
    leftTopTen: [],
    newlyRanked: [],
    noLongerRanked: [{ toDepth: 100 }],
  }) as unknown as RankingsComparison;

describe("compareFacts", () => {
  it("names the deepest check and the day it read", () => {
    expect(compareFacts(comparison("2026-12-01", [200, 50]))).toBe(
      "Checked to depth 200 · last check Dec 1, 2026",
    );
  });

  it("names only the day when no keyword is listed", () => {
    expect(
      compareFacts({
        ...comparison("2026-12-01", []),
        noLongerRanked: [],
      }),
    ).toBe("last check Dec 1, 2026");
  });

  it("says nothing without a to day", () => {
    expect(compareFacts(comparison(null, [200]))).toBeNull();
  });
});
