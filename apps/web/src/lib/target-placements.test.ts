import type { PlacementSuggestion } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import type { TargetSlots } from "./listing-targets";
import {
  applyPlacements,
  applyRefusal,
  strengthOrder,
} from "./target-placements";

const EMPTY: TargetSlots = Array<null>(10).fill(null);

describe("applyPlacements", () => {
  const verdict = (
    field: PlacementSuggestion["field"],
  ): PlacementSuggestion => ({
    field,
    reason: "strongestReachable",
    popularity: 50,
    difficulty: 30,
    position: null,
  });
  const placements = new Map<string, PlacementSuggestion>([
    ["habit tracker", verdict("title")],
    ["daily goals", verdict("subtitle")],
    ["streaks", verdict("subtitle")],
    ["focus", verdict("keywordField")],
    ["routine planner", verdict("keywordField")],
    ["todoist", verdict("skip")],
  ]);
  const slotsOf = (...texts: (string | null)[]): TargetSlots => [
    ...texts,
    ...Array<null>(10 - texts.length).fill(null),
  ];

  it("moves the title suggestion to slot 1 and the subtitle suggestions to slots 2 and 3", () => {
    expect(
      applyPlacements(
        slotsOf("focus", "streaks", "habit tracker", "daily goals"),
        placements,
      ),
    ).toEqual(slotsOf("habit tracker", "streaks", "daily goals", "focus"));
  });

  it("leaves a role slot empty when no suggestion fills it", () => {
    expect(
      applyPlacements(slotsOf("focus", "daily goals"), placements),
    ).toEqual(slotsOf(null, "daily goals", null, "focus"));
  });

  it("puts every other target from slot 4 on", () => {
    expect(
      applyPlacements(
        slotsOf(
          "unscored",
          "todoist",
          "focus",
          "habit tracker",
          "routine planner",
        ),
        placements,
      ),
    ).toEqual(
      slotsOf(
        "habit tracker",
        null,
        null,
        "focus",
        "routine planner",
        "todoist",
        "unscored",
      ),
    );
  });

  it("leaves empty slots at the end of the extra slots", () => {
    expect(
      applyPlacements(
        slotsOf("habit tracker", null, null, null, null, null, "focus"),
        placements,
      ),
    ).toEqual(slotsOf("habit tracker", null, null, "focus"));
  });

  it("keeps a second title suggestion ahead of the extra slots", () => {
    const twoTitles = new Map(placements).set("calm", verdict("title"));
    expect(
      applyPlacements(slotsOf("focus", "calm", "habit tracker"), twoTitles),
    ).toEqual(slotsOf("calm", null, null, "habit tracker", "focus"));
  });

  it("fills an empty role slot only when the extra slots are full", () => {
    const texts = Array.from({ length: 10 }, (_, index) => `phrase ${index}`);
    const result = applyPlacements(
      ["habit tracker", ...texts.slice(1)],
      placements,
    );
    expect(result).toHaveLength(10);
    expect(result[0]).toBe("habit tracker");
    expect(new Set(result)).toEqual(
      new Set(["habit tracker", ...texts.slice(1)]),
    );
  });

  it("answers the same list when it already matches", () => {
    const slots = slotsOf("habit tracker", "daily goals", "streaks", "focus");
    expect(applyPlacements(slots, placements)).toEqual(slots);
    expect(applyRefusal(slots, placements)).toBe(
      "Your targets already follow the suggestions",
    );
  });

  it("refuses when no target has a suggestion", () => {
    expect(applyRefusal(slotsOf("unscored", "other"), placements)).toBe(
      "No target has a suggestion yet",
    );
    expect(applyRefusal(EMPTY, placements)).toBe(
      "No target has a suggestion yet",
    );
  });

  it("offers to apply when the order differs", () => {
    expect(
      applyRefusal(slotsOf("focus", "habit tracker"), placements),
    ).toBeNull();
  });

  it("puts the strongest of two title suggestions in the title", () => {
    const picks = new Map([
      ["weak a", verdict("title")],
      ["strong b", verdict("title")],
      ["mid c", verdict("subtitle")],
    ]);
    const strongestFirst = ["strong b", "mid c", "weak a"];
    expect(
      applyPlacements(
        slotsOf("weak a", "strong b", "mid c"),
        picks,
        strongestFirst,
      ),
    ).toEqual(slotsOf("strong b", "mid c", null, "weak a"));
    expect(
      applyPlacements(["weak a", "strong b", "mid c"], picks, strongestFirst),
    ).toEqual(["strong b", "mid c", "weak a"]);
  });

  it("keeps the extra slots in slot order whatever their strength", () => {
    expect(
      applyPlacements(
        slotsOf("routine planner", "focus", "habit tracker"),
        placements,
        ["habit tracker", "focus", "routine planner"],
      ),
    ).toEqual(slotsOf("habit tracker", null, null, "routine planner", "focus"));
  });

  it("orders three subtitle suggestions strongest first", () => {
    const picks = new Map([
      ["s1", verdict("subtitle")],
      ["s2", verdict("subtitle")],
      ["s3", verdict("subtitle")],
    ]);
    expect(
      applyPlacements(slotsOf("s1", "s2", "s3"), picks, ["s3", "s1", "s2"]),
    ).toEqual(slotsOf(null, "s3", "s1", "s2"));
  });

  it("never adds a candidate", () => {
    const result = applyPlacements(slotsOf("focus"), placements);
    expect(result.filter((slot) => slot !== null)).toEqual(["focus"]);
  });
});

describe("strengthOrder", () => {
  it("lists the saved targets in slot order, then the candidates strongest first", () => {
    const lead = {
      country: "us",
      keywordId: "kw",
      popularity: 40,
      difficulty: 30,
      opportunity: 50,
      relevance: 80,
      position: null,
      depth: null,
      checkedOn: null,
    };
    const saved = (text: string, position: number) => ({
      position,
      role: "extra" as const,
      text,
      trackedIn: [],
      untrackedIn: [],
      lead: null,
    });
    expect(
      strengthOrder({
        appId: "app-1",
        localization: "en-US",
        readers: ["us"],
        slots: [null, saved("streaks", 2), saved("focus", 3)],
        candidates: [
          { text: "strong", markets: ["us"], lead },
          { text: "weak", markets: ["us"], lead },
        ],
        updatedAt: null,
      }),
    ).toEqual(["streaks", "focus", "strong", "weak"]);
  });
});
