import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MOVER_WINDOWS,
  RANGE_PRESETS,
  RATINGS_RANGES,
  VISIBILITY_RANGES,
  presetDays,
  presetToRange,
  rangeLabel,
  rangeStart,
  WIDEST_RANGE,
} from "./ranges";

const ALL_PRESETS = [
  ...new Set([...RANGE_PRESETS, ...VISIBILITY_RANGES, ...RATINGS_RANGES]),
];

describe("WIDEST_RANGE", () => {
  it("is the longest ranking preset", () => {
    expect(presetDays(WIDEST_RANGE)).toBe(
      Math.max(...RANGE_PRESETS.map(presetDays)),
    );
  });
});

describe("presetDays", () => {
  it.each([
    ["7d", 7],
    ["30d", 30],
    ["90d", 90],
  ] as const)("reads %s as %i days", (preset, days) => {
    expect(presetDays(preset)).toBe(days);
  });
});

describe("presetToRange", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("at a mid day utc instant", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-03-31T12:00:00.000Z"));
    });

    it.each([
      ["7d", "2026-03-24"],
      ["30d", "2026-03-01"],
      ["90d", "2025-12-31"],
      ["180d", "2025-10-02"],
    ] as const)("starts %s at %s", (preset, from) => {
      expect(presetToRange(preset).from).toBe(from);
    });

    it("starts nowhere without a period", () => {
      expect(rangeStart("30d")).toBe("2026-03-01");
      expect(rangeStart(null)).toBeUndefined();
      expect(rangeStart(undefined)).toBeUndefined();
    });

    it.each(ALL_PRESETS)("ends %s on the current utc date", (preset) => {
      expect(presetToRange(preset).to).toBe("2026-03-31");
    });

    it.each(ALL_PRESETS)("spans exactly the %s window", (preset) => {
      const days = Number(preset.replace("d", ""));
      const { from, to } = presetToRange(preset);
      const span =
        (Date.parse(`${to}T00:00:00.000Z`) -
          Date.parse(`${from}T00:00:00.000Z`)) /
        86_400_000;
      expect(span).toBe(days);
    });
  });

  it("uses the utc date when the local date is already tomorrow", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-31T23:59:59.000Z"));
    expect(presetToRange("30d")).toEqual({
      from: "2026-03-01",
      to: "2026-03-31",
    });
  });

  it("uses the utc date when the local date is still yesterday", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-31T00:00:00.000Z"));
    expect(presetToRange("30d")).toEqual({
      from: "2026-03-01",
      to: "2026-03-31",
    });
  });

  it("crosses a leap day without drifting", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2028-03-01T06:00:00.000Z"));
    expect(presetToRange("7d").from).toBe("2028-02-23");
  });
});

describe("range presets", () => {
  it.each(ALL_PRESETS)("declares %s as a whole number of days", (preset) => {
    expect(preset).toMatch(/^\d+d$/);
  });

  it("offers visibility and ratings ranges that the chart presets also cover", () => {
    expect(RANGE_PRESETS).toContain(VISIBILITY_RANGES[0]);
    expect(RATINGS_RANGES.slice(0, 2)).toEqual([...VISIBILITY_RANGES]);
  });
});

describe("rangeLabel", () => {
  it.each(ALL_PRESETS)("labels %s as the last whole days", (preset) => {
    expect(rangeLabel(preset)).toBe(`Last ${preset.replace("d", "")} days`);
  });

  it("labels a mover window the same way", () => {
    expect(rangeLabel(`${MOVER_WINDOWS[0]}d`)).toBe("Last 7 days");
  });
});
