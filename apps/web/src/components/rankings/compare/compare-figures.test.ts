import { describe, expect, it } from "vitest";
import type {
  RankingsComparison,
  RankingsComparisonSide,
} from "@asobeast/shared";
import { compareFigures } from "./compare-figures";

const side = (
  overrides: Partial<RankingsComparisonSide>,
): RankingsComparisonSide => ({
  requested: "2026-11-01",
  day: "2026-11-01",
  distribution: {
    top1: 0,
    top3: 1,
    top10: 4,
    top50: 10,
    beyond: 2,
    unranked: 1,
  },
  ranked: 12,
  visibility: 18.4,
  averagePosition: 14.2,
  keywords: 13,
  unchecked: 0,
  ...overrides,
});

const comparison = (
  from: Partial<RankingsComparisonSide>,
  to: Partial<RankingsComparisonSide>,
): RankingsComparison => ({
  from: side(from),
  to: side({ requested: "2026-12-01", day: "2026-12-01", ...to }),
  newKeywords: 0,
  enteredTopTen: [],
  leftTopTen: [],
  newlyRanked: [],
  noLongerRanked: [],
  changes: [],
  annotations: [],
  checkDays: [],
});

const AFTER = {
  ranked: 15,
  distribution: {
    top1: 1,
    top3: 2,
    top10: 6,
    top50: 13,
    beyond: 2,
    unranked: 0,
  },
  visibility: 21.9,
  averagePosition: 11.8,
};

describe("compareFigures", () => {
  it("reads the four figures of both sides", () => {
    const figures = compareFigures(comparison({}, AFTER));

    expect(
      figures.map(({ key, label, from, to, change, polarity, digits }) => [
        key,
        label,
        from,
        to,
        change,
        polarity,
        digits,
      ]),
    ).toEqual([
      ["ranked", "Ranked", 12, 15, 3, "higher-is-better", 0],
      ["top10", "Top 10", 4, 6, 2, "higher-is-better", 0],
      ["visibility", "Visibility", 18.4, 21.9, 3.5, "higher-is-better", 1],
      [
        "averagePosition",
        "Average position",
        14.2,
        11.8,
        -2.4,
        "lower-is-better",
        1,
      ],
    ]);
  });

  it("answers no change when a side has no average", () => {
    const average = compareFigures(
      comparison({ averagePosition: null }, AFTER),
    ).find((figure) => figure.key === "averagePosition");

    expect(average).toMatchObject({ from: null, to: 11.8, change: null });
  });

  it("leaves every from figure empty without a from day", () => {
    const figures = compareFigures(comparison({ day: null }, AFTER));

    expect(figures.map((figure) => [figure.from, figure.change])).toEqual([
      [null, null],
      [null, null],
      [null, null],
      [null, null],
    ]);
  });

  it("rounds the change to the figure digits", () => {
    const visibility = compareFigures(
      comparison({ visibility: 18.44 }, { visibility: 21.96 }),
    ).find((figure) => figure.key === "visibility");

    expect(visibility?.change).toBe(3.5);
  });
});
