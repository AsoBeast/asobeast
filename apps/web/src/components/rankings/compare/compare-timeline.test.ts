import { describe, expect, it } from "vitest";
import type { AppAnnotationItem, ChangeEventItem } from "@asobeast/shared";
import { timelineOf } from "./compare-timeline";

const change = (id: string, capturedAt: string): ChangeEventItem => ({
  id,
  appId: "app-1",
  appName: "Focus Timer",
  isCompetitor: false,
  field: "title",
  before: "Old",
  after: "New",
  capturedAt,
});

const annotation = (id: string, date: string): AppAnnotationItem => ({
  id,
  appId: "app-1",
  date,
  label: id,
  market: null,
  tag: "release",
  createdAt: "2026-11-01T00:00:00.000Z",
});

const ids = (entries: ReturnType<typeof timelineOf>) =>
  entries.map((entry) =>
    entry.kind === "change" ? entry.change.id : entry.annotation.id,
  );

describe("timelineOf", () => {
  it("merges changes and annotations by day", () => {
    const entries = timelineOf(
      [
        change("c1", "2026-11-20T08:00:00.000Z"),
        change("c2", "2026-11-12T08:00:00.000Z"),
      ],
      [annotation("a1", "2026-11-17")],
    );

    expect(ids(entries)).toEqual(["c1", "a1", "c2"]);
  });

  it("orders a day's changes before its annotations", () => {
    const entries = timelineOf(
      [change("c1", "2026-11-17T23:00:00.000Z")],
      [annotation("a1", "2026-11-17")],
    );

    expect(ids(entries)).toEqual(["c1", "a1"]);
    expect(entries.map((entry) => entry.day)).toEqual([
      "2026-11-17",
      "2026-11-17",
    ]);
  });

  it("answers nothing for an empty span", () => {
    expect(timelineOf([], [])).toEqual([]);
  });
});
