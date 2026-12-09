import { describe, expect, it } from "vitest";
import { feedDayLabel, momentDayLabel } from "./feed-row";

describe("feedDayLabel", () => {
  it("words today and yesterday and dates every earlier day", () => {
    expect(feedDayLabel("2026-11-06", "2026-11-06")).toBe("Today");
    expect(feedDayLabel("2026-11-05", "2026-11-06")).toBe("Yesterday");
    expect(feedDayLabel("2026-11-04", "2026-11-06")).toBe("Nov 4");
  });

  it("crosses a month boundary for yesterday", () => {
    expect(feedDayLabel("2026-10-31", "2026-11-01")).toBe("Yesterday");
  });
});

describe("momentDayLabel", () => {
  const LA = "America/Los_Angeles";
  const now = Date.parse("2026-07-04T04:30:00.000Z");

  it("labels an alert by the viewer's day", () => {
    expect(momentDayLabel("2026-07-04T04:00:00.000Z", now, LA)).toBe("Today");
    expect(momentDayLabel("2026-07-03T06:00:00.000Z", now, LA)).toBe(
      "Yesterday",
    );
    expect(
      momentDayLabel(
        "2026-07-04T04:00:00.000Z",
        Date.parse("2026-07-10T12:00:00.000Z"),
        LA,
      ),
    ).toBe("Jul 3");
  });

  it("keeps the UTC day for a viewer in UTC", () => {
    expect(momentDayLabel("2026-07-04T04:00:00.000Z", now, "UTC")).toBe(
      "Today",
    );
  });
});
