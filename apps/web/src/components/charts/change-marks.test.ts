import { describe, expect, it } from "vitest";
import type { ChangeEventItem, ChangeField, Store } from "@asobeast/shared";
import {
  competitorReleaseMarks,
  ownMarks,
  withSpikes,
  type ChartMark,
} from "./change-marks";

let sequence = 0;

function change(
  day: string,
  field: ChangeField,
  over: Partial<ChangeEventItem> = {},
): ChangeEventItem {
  sequence += 1;
  return {
    id: `change-${sequence}`,
    appId: "app-1",
    appName: "Focus Timer",
    isCompetitor: false,
    field,
    before: null,
    after: null,
    capturedAt: `${day}T06:00:00.000Z`,
    ...over,
  };
}

const version = (
  day: string,
  after: string | null,
  over: Partial<ChangeEventItem> = {},
) => change(day, "version", { after, ...over });

const rival = (name: string | null, appId: string) => ({
  appId,
  appName: name,
  isCompetitor: true,
});

describe("ownMarks", () => {
  it("marks a release and absorbs the other changes of its day", () => {
    const events = [
      version("2026-11-10", "3.2"),
      change("2026-11-10", "whatsNew"),
      change("2026-11-10", "title"),
    ];

    expect(ownMarks(events, "APP_STORE")).toEqual([
      {
        date: "2026-11-10",
        kind: "release",
        lines: ["Version 3.2 released", "Title changed"],
      },
    ]);
  });

  it("marks a day of only screenshots and icon", () => {
    const events = [
      change("2026-11-11", "screenshots"),
      change("2026-11-11", "icon"),
    ];

    expect(ownMarks(events, "APP_STORE")).toEqual([
      {
        date: "2026-11-11",
        kind: "visuals",
        lines: ["Screenshots and Icon changed"],
      },
    ]);
  });

  it("marks every other change as a listing change", () => {
    const events = [
      change("2026-11-12", "icon"),
      change("2026-11-12", "title"),
    ];

    expect(ownMarks(events, "APP_STORE")).toEqual([
      { date: "2026-11-12", kind: "change", lines: ["Title and Icon changed"] },
    ]);
  });

  it("marks a version once, on the first day it was seen", () => {
    const events = [
      version("2026-11-11", "3.2", { localization: "de-DE" }),
      version("2026-11-10", "3.2"),
    ];

    expect(ownMarks(events, "APP_STORE").map((mark) => mark.date)).toEqual([
      "2026-11-10",
    ]);
  });

  it("leaves out a localization that repeats a version however late", () => {
    const events = [version("2026-11-25", "3.2", { localization: "de-DE" })];

    expect(ownMarks(events, "APP_STORE")).toEqual([]);
  });

  it("marks a rollback to an earlier version whatever the range", () => {
    const rollback = version("2026-11-20", "3.2", { before: "3.3" });
    const month = [
      version("2026-11-01", "3.2", { before: "3.1" }),
      version("2026-11-10", "3.3", { before: "3.2" }),
      rollback,
    ];

    expect(ownMarks(month, "APP_STORE").map((mark) => mark.lines)).toEqual([
      ["Version 3.2 released"],
      ["Version 3.3 released"],
      ["Version 3.2 released"],
    ]);
    expect(ownMarks([rollback], "APP_STORE")).toEqual(
      ownMarks(month, "APP_STORE").slice(-1),
    );
  });

  it("leaves out a localization's late release notes", () => {
    const events = [
      version("2026-11-10", "3.2"),
      change("2026-11-12", "whatsNew", { localization: "de-DE" }),
    ];

    expect(ownMarks(events, "APP_STORE")).toEqual([
      {
        date: "2026-11-10",
        kind: "release",
        lines: ["Version 3.2 released"],
      },
    ]);
    expect(
      ownMarks(
        [change("2026-11-12", "whatsNew", { localization: "fr-FR" })],
        "GOOGLE_PLAY",
      ),
    ).toEqual([]);
  });

  it("names two fields of one day in listing order as one list", () => {
    const events = [
      change("2026-11-12", "description", {
        capturedAt: "2026-11-12T05:00:00.000Z",
      }),
      change("2026-11-12", "subtitle"),
    ];

    expect(ownMarks(events, "APP_STORE")[0]?.lines).toEqual([
      "Subtitle and Description changed",
    ]);
  });

  it("names the newest version of a day that saw two", () => {
    const events = [
      version("2026-11-10", "3.3", { capturedAt: "2026-11-10T18:00:00.000Z" }),
      version("2026-11-10", "3.2"),
    ];

    expect(ownMarks(events, "APP_STORE").map((mark) => mark.lines)).toEqual([
      ["Version 3.3 released"],
    ]);
  });

  it("keeps the other changes of a day whose version was already marked", () => {
    const events = [
      version("2026-11-10", "3.2"),
      version("2026-11-11", "3.2", { localization: "de-DE" }),
      change("2026-11-11", "subtitle"),
    ];

    expect(ownMarks(events, "APP_STORE")).toEqual([
      {
        date: "2026-11-10",
        kind: "release",
        lines: ["Version 3.2 released"],
      },
      { date: "2026-11-11", kind: "change", lines: ["Subtitle changed"] },
    ]);
  });

  it("does not read App Store release notes alone as a release", () => {
    expect(
      ownMarks([change("2026-11-13", "whatsNew")], "APP_STORE"),
    ).toMatchObject([{ kind: "change", lines: ["What's new changed"] }]);
  });

  it("reads Google Play release notes alone as a release", () => {
    expect(
      ownMarks([change("2026-11-13", "whatsNew")], "GOOGLE_PLAY"),
    ).toMatchObject([{ kind: "release", lines: ["New version released"] }]);
  });

  it("names the version when Google Play reports both", () => {
    const events = [
      change("2026-11-13", "whatsNew"),
      version("2026-11-13", "5"),
    ];

    expect(ownMarks(events, "GOOGLE_PLAY")).toMatchObject([
      { kind: "release", lines: ["Version 5 released"] },
    ]);
  });

  it("never merges releases without a known version", () => {
    const events = [version("2026-11-10", null), version("2026-11-12", null)];

    expect(ownMarks(events, "GOOGLE_PLAY").map((mark) => mark.lines)).toEqual([
      ["New version released"],
      ["New version released"],
    ]);
  });

  it("names a field once when several localizations changed it", () => {
    const events = [
      change("2026-11-12", "title"),
      change("2026-11-12", "title", { localization: "de-DE" }),
    ];

    expect(ownMarks(events, "APP_STORE")[0]?.lines).toEqual(["Title changed"]);
  });

  it("ignores competitor events", () => {
    const events = [
      version("2026-11-10", "5.1", rival("Rival Focus", "comp-1")),
    ];

    expect(ownMarks(events, "APP_STORE")).toEqual([]);
  });

  it("answers the days in order, whatever the event order", () => {
    const events = [
      change("2026-11-14", "title"),
      change("2026-11-12", "title"),
      change("2026-11-13", "title"),
    ];

    expect(ownMarks(events, "APP_STORE").map((mark) => mark.date)).toEqual([
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
    ]);
  });
});

describe("competitorReleaseMarks", () => {
  const released = (events: ChangeEventItem[], store: Store = "APP_STORE") =>
    competitorReleaseMarks(events, store);

  it("marks a day once and names every app by name", () => {
    const events = [
      version("2026-11-10", "5.1", rival("Rival Focus", "comp-1")),
      version("2026-11-10", "1.3", rival("Deep Work Clock", "comp-2")),
    ];

    expect(released(events)).toEqual([
      {
        date: "2026-11-10",
        kind: "competitorRelease",
        lines: ["Deep Work Clock 1.3 released", "Rival Focus 5.1 released"],
      },
    ]);
  });

  it("names a competitor without a name", () => {
    expect(
      released([version("2026-11-10", "5.1", rival(null, "comp-1"))]),
    ).toMatchObject([{ lines: ["A competitor 5.1 released"] }]);
  });

  it("names the app alone when no version is known", () => {
    const notes = change("2026-11-10", "whatsNew", rival("Rival", "comp-1"));

    expect(released([notes], "GOOGLE_PLAY")).toMatchObject([
      { lines: ["Rival released a new version"] },
    ]);
    expect(released([notes], "APP_STORE")).toEqual([]);
  });

  it("marks two apps that share a version number", () => {
    const events = [
      version("2026-11-10", "2.0", rival("Rival Focus", "comp-1")),
      version("2026-11-12", "2.0", rival("Deep Work Clock", "comp-2")),
    ];

    expect(released(events).map((mark) => mark.date)).toEqual([
      "2026-11-10",
      "2026-11-12",
    ]);
  });

  it("ignores own events and other fields", () => {
    const events = [
      version("2026-11-10", "3.2"),
      change("2026-11-10", "title", rival("Rival Focus", "comp-1")),
    ];

    expect(released(events)).toEqual([]);
  });
});

describe("withSpikes", () => {
  const release = (date: string): ChartMark => ({
    date,
    kind: "competitorRelease",
    lines: ["Flow 2.0 released"],
  });
  const spike: ChartMark = {
    date: "2026-11-30",
    kind: "spike",
    lines: ["Get taps peaked."],
  };

  it("draws one shape on a day both fall on and keeps both lines", () => {
    expect(
      withSpikes([release("2026-11-29"), release("2026-11-30")], [spike]),
    ).toEqual([
      release("2026-11-29"),
      { ...spike, lines: ["Get taps peaked.", "Flow 2.0 released"] },
    ]);
  });

  it("leaves the releases alone without a spike", () => {
    expect(withSpikes([release("2026-11-30")], [])).toEqual([
      release("2026-11-30"),
    ]);
  });
});
