import { describe, expect, it } from "vitest";
import {
  previousRange,
  withMissedDays,
  withPrevious,
  type VisibilityRow,
} from "./visibility-rows";

describe("previousRange", () => {
  it("moves both ends back by the length of the range", () => {
    expect(previousRange({ from: "2026-10-12", to: "2026-11-11" }, 30)).toEqual(
      { from: "2026-09-12", to: "2026-10-12" },
    );
  });
});

describe("withPrevious", () => {
  it("pairs each day with the same day of the range before", () => {
    const rows = withPrevious(
      [
        { date: "2026-11-10", visibility: 60 },
        { date: "2026-11-11", visibility: 62 },
      ],
      [
        { date: "2026-10-11", visibility: 50 },
        { date: "2026-10-12", visibility: 51 },
      ],
      30,
    );

    expect(rows).toEqual([
      { date: "2026-11-10", visibility: 60, previous: 50 },
      { date: "2026-11-11", visibility: 62, previous: 51 },
    ]);
  });

  it("leaves a day without an earlier point empty", () => {
    const rows = withPrevious(
      [
        { date: "2026-11-10", visibility: 60 },
        { date: "2026-11-11", visibility: 62 },
      ],
      [{ date: "2026-10-12", visibility: 0 }],
      30,
    );

    expect(rows.map((row) => row.previous)).toEqual([null, 0]);
  });

  it("keeps the rows when there is no earlier range", () => {
    expect(
      withPrevious([{ date: "2026-11-11", visibility: 62 }], [], 30),
    ).toEqual([{ date: "2026-11-11", visibility: 62, previous: null }]);
  });
});

describe("withMissedDays", () => {
  const row = (date: string, visibility = 40): VisibilityRow => ({
    date,
    visibility,
    previous: null,
  });
  const dates = (rows: readonly VisibilityRow[]) =>
    rows.map((each) => each.date);

  it("gives a missed day between two points a row without a value", () => {
    const rows = withMissedDays(
      [row("2026-12-01"), row("2026-12-03")],
      new Set(["2026-12-02"]),
      "2026-12-03",
    );

    expect(dates(rows)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(rows[1]).toEqual({
      date: "2026-12-02",
      visibility: null,
      previous: null,
    });
  });

  it("ignores a missed day before the first point", () => {
    const checked = [row("2026-12-01"), row("2026-12-03")];

    expect(
      withMissedDays(checked, new Set(["2026-11-30"]), "2026-12-03"),
    ).toEqual(checked);
  });

  it("ignores a missed day after the end of the range", () => {
    const checked = [row("2026-12-01"), row("2026-12-03")];

    expect(
      withMissedDays(checked, new Set(["2026-12-04"]), "2026-12-03"),
    ).toEqual(checked);
  });

  it("gives a missed day after the last point within the range a row", () => {
    const rows = withMissedDays(
      [row("2026-12-01"), row("2026-12-02")],
      new Set(["2026-12-03"]),
      "2026-12-03",
    );

    expect(dates(rows)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(rows[2].visibility).toBeNull();
  });

  it("keeps the point of a missed day that has one", () => {
    const checked = [row("2026-12-01"), row("2026-12-02"), row("2026-12-03")];

    expect(
      withMissedDays(checked, new Set(["2026-12-02"]), "2026-12-03"),
    ).toEqual(checked);
  });

  it("marks nothing without a point", () => {
    expect(withMissedDays([], new Set(["2026-12-02"]), "2026-12-03")).toEqual(
      [],
    );
  });
});
