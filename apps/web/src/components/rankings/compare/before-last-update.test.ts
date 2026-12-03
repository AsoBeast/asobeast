import { describe, expect, it } from "vitest";
import type { ChangeEventItem } from "@asobeast/shared";
import { beforeLastUpdate } from "./before-last-update";

const event = (capturedAt: string, isCompetitor = false): ChangeEventItem => ({
  id: capturedAt,
  appId: isCompetitor ? "rival" : "app-1",
  appName: isCompetitor ? "Rival" : "Focus Timer",
  isCompetitor,
  field: "title",
  before: "Old",
  after: "New",
  capturedAt,
});

describe("beforeLastUpdate", () => {
  it("answers the day before the newest own change", () => {
    expect(
      beforeLastUpdate([
        event("2026-11-12T08:00:00.000Z"),
        event("2026-11-20T08:00:00.000Z"),
      ]),
    ).toBe("2026-11-19");
  });

  it("ignores competitor changes", () => {
    expect(
      beforeLastUpdate([
        event("2026-11-28T08:00:00.000Z", true),
        event("2026-11-20T08:00:00.000Z"),
      ]),
    ).toBe("2026-11-19");
  });

  it("answers nothing without an own change", () => {
    expect(beforeLastUpdate([event("2026-11-28T08:00:00.000Z", true)])).toBe(
      null,
    );
    expect(beforeLastUpdate([])).toBeNull();
  });

  it("reads the utc day of a capture late in the day", () => {
    expect(beforeLastUpdate([event("2026-11-20T23:30:00Z")])).toBe(
      "2026-11-19",
    );
  });

  it("steps back over a month boundary", () => {
    expect(beforeLastUpdate([event("2026-12-01T00:10:00.000Z")])).toBe(
      "2026-11-30",
    );
  });
});
