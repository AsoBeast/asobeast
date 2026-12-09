import { describe, expect, it } from "vitest";
import type {
  ChartCaptureSummary,
  ChartEntryItem,
  ChartPage,
} from "@asobeast/shared";
import {
  capturableToday,
  capturedLine,
  categoryDates,
  CHART_COLUMN_ROWS,
  columnCount,
  columnRows,
  listsNoApps,
} from "./chart-column-rows";
import { phraseText } from "@/lib/moment-phrase";

const entry = (position: number): ChartEntryItem => ({
  position,
  storeAppId: String(position),
  title: `App ${position}`,
  developer: null,
  iconUrl: null,
  genreId: null,
  genreName: null,
  free: true,
  previous: null,
  delta: null,
  movement: "new",
});

const entries = (count: number) =>
  Array.from({ length: count }, (_, index) => entry(index + 1));

type Captioned = Pick<ChartPage, "capture" | "dates" | "entries" | "today">;

const CAPTURED: Captioned = {
  capture: {
    date: "2026-10-14",
    depth: 100,
    capturedAt: "2026-10-14T03:00:00.000Z",
  },
  dates: ["2026-10-14", "2026-10-13"],
  entries: entries(100),
  today: "2026-10-15",
};

describe("columnRows", () => {
  it("keeps the first rows by position", () => {
    const rows = columnRows({ entries: entries(100).reverse() });

    expect(rows).toHaveLength(CHART_COLUMN_ROWS);
    expect(rows[0].position).toBe(1);
    expect(rows.at(-1)?.position).toBe(CHART_COLUMN_ROWS);
  });

  it("keeps every row of a short chart", () => {
    expect(columnRows({ entries: entries(10) })).toHaveLength(10);
  });
});

describe("columnCount", () => {
  it("names how many rows show and the capture day", () => {
    expect(columnCount(CAPTURED, null)).toBe("Top 25 of 100");
  });

  it("counts a chart shorter than a column", () => {
    expect(columnCount({ ...CAPTURED, entries: entries(10) }, null)).toBe(
      "10 apps",
    );
    expect(columnCount({ ...CAPTURED, entries: entries(1) }, null)).toBe(
      "1 app",
    );
  });

  it("names the day asked for that has no capture", () => {
    expect(columnCount({ ...CAPTURED, capture: null }, "2026-10-12")).toBe(
      "Not captured on Oct 12",
    );
  });

  it("names today when no day was asked for", () => {
    expect(columnCount({ ...CAPTURED, capture: null }, null)).toBe(
      "Not captured on Oct 15",
    );
  });

  it("says a chart was never captured", () => {
    expect(columnCount({ ...CAPTURED, capture: null, dates: [] }, null)).toBe(
      "Not captured yet",
    );
  });
});

describe("capturableToday", () => {
  it("offers a capture until today is captured", () => {
    expect(capturableToday(CAPTURED)).toBe(true);
    expect(
      capturableToday({ ...CAPTURED, dates: ["2026-10-15", "2026-10-14"] }),
    ).toBe(false);
    expect(capturableToday({ ...CAPTURED, dates: [] })).toBe(true);
  });
});

describe("categoryDates", () => {
  it("joins the captured days of every kind newest first", () => {
    expect(
      categoryDates([
        { dates: ["2026-10-14", "2026-10-12"] },
        { dates: ["2026-10-13"] },
        { dates: ["2026-10-14"] },
      ]),
    ).toEqual(["2026-10-14", "2026-10-13", "2026-10-12"]);
  });

  it("answers no day for charts never captured", () => {
    expect(categoryDates([{ dates: [] }, { dates: [] }])).toEqual([]);
  });
});

describe("listsNoApps", () => {
  it("is true only for a capture without rows", () => {
    expect(listsNoApps({ ...CAPTURED, entries: [] })).toBe(true);
    expect(listsNoApps(CAPTURED)).toBe(false);
    expect(listsNoApps({ ...CAPTURED, capture: null, entries: [] })).toBe(
      false,
    );
  });

  it("captions a capture without rows as no apps", () => {
    expect(columnCount({ ...CAPTURED, entries: [] }, null)).toBe(
      "No apps · Oct 14",
    );
  });
});

describe("capturedLine", () => {
  const capture: ChartCaptureSummary = {
    date: "2026-07-31",
    depth: 100,
    capturedAt: "2026-07-31T03:00:00.000Z",
  };

  it("names the capture in the viewer's zone", () => {
    expect(phraseText(capturedLine(capture), "Europe/Warsaw", "12h")).toBe(
      "Captured Jul 31, 2026, 5:00 AM UTC+2",
    );
    expect(phraseText(capturedLine(capture), "UTC", "12h")).toBe(
      "Captured Jul 31, 2026, 3:00 AM UTC",
    );
  });
});
