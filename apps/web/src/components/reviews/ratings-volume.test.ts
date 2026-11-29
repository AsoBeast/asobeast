import { describe, expect, it } from "vitest";
import type { RatingsPoint } from "@asobeast/shared";
import {
  latestAverage,
  latestRatingCount,
  newRatings,
  ratingsAdded,
  ratingsGrowth,
} from "./ratings-volume";

const point = (date: string, ratingCount: number | null): RatingsPoint => ({
  date,
  ratingAvg: 4.5,
  ratingCount,
});

const HISTORY = [
  point("2026-11-01", 100),
  point("2026-11-02", 130),
  point("2026-11-03", null),
  point("2026-11-04", 125),
  point("2026-11-09", 200),
  point("2026-11-11", 260),
];

describe("newRatings", () => {
  it("draws each read as the ratings gained since the read before", () => {
    expect(newRatings(HISTORY)).toEqual([
      { date: "2026-11-02", added: 30 },
      { date: "2026-11-04", added: 0 },
      { date: "2026-11-09", added: 75 },
      { date: "2026-11-11", added: 60 },
    ]);
  });

  it("draws nothing from fewer than two counted reads", () => {
    expect(newRatings([point("2026-11-01", 100)])).toEqual([]);
    expect(newRatings([point("2026-11-01", null)])).toEqual([]);
  });
});

describe("ratingsAdded", () => {
  it("counts from the read at the start of the window, or just before it", () => {
    expect(ratingsAdded(HISTORY, 7)).toBe(135);
    expect(ratingsAdded(HISTORY, 2)).toBe(60);
  });

  it("answers null without a read near the start of the window", () => {
    expect(ratingsAdded(HISTORY, 30)).toBeNull();
    expect(ratingsAdded([], 7)).toBeNull();
  });
});

describe("ratingsGrowth", () => {
  it("counts the ratings gained since the first counted read", () => {
    expect(ratingsGrowth(HISTORY)).toEqual({ added: 160, since: "2026-11-01" });
  });

  it("answers null from fewer than two counted reads", () => {
    expect(ratingsGrowth([point("2026-11-01", 100)])).toBeNull();
  });
});

describe("a count the store lowered", () => {
  const RESET = [point("2026-11-01", 5000), point("2026-11-02", 1000)];

  it("draws no bar below zero and reports the net change as it is", () => {
    expect(newRatings(RESET)).toEqual([{ date: "2026-11-02", added: 0 }]);
    expect(ratingsGrowth(RESET)).toEqual({ added: -4000, since: "2026-11-01" });
    expect(ratingsAdded(RESET, 1)).toBe(-4000);
  });
});

describe("latestRatingCount", () => {
  it("reads the newest counted point", () => {
    expect(latestRatingCount([...HISTORY, point("2026-11-12", null)])).toBe(
      260,
    );
    expect(latestRatingCount([])).toBeNull();
  });
});

describe("latestAverage", () => {
  const rated = (date: string, ratingAvg: number | null, ratingCount: number) =>
    ({ date, ratingAvg, ratingCount }) satisfies RatingsPoint;

  it("reads the newest rated point", () => {
    expect(latestAverage([...HISTORY, point("2026-11-12", null)])).toBe(4.5);
    expect(latestAverage([])).toBeNull();
  });

  it("keeps a newer average whose day read no count", () => {
    expect(
      latestAverage([
        { date: "2026-11-10", ratingAvg: null, ratingCount: 0 },
        { date: "2026-11-11", ratingAvg: 4.5, ratingCount: null },
      ]),
    ).toBe(4.5);
  });

  it("reads no average once the newest count is zero", () => {
    expect(
      latestAverage([
        rated("2026-11-10", 4.2, 3),
        rated("2026-11-11", null, 0),
      ]),
    ).toBeNull();
  });
});
