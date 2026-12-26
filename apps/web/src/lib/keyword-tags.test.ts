import { describe, expect, it } from "vitest";
import {
  addTag,
  bulkTagTargets,
  splitTagInput,
  tagsIn,
  tagSuggestions,
  tagsLabel,
  visibleTags,
} from "./keyword-tags";

describe("visibleTags", () => {
  it("shows the first three and counts the rest", () => {
    expect(visibleTags(["a", "b", "c", "d", "e"], 3)).toEqual({
      shown: ["a", "b", "c"],
      hidden: 2,
    });
  });

  it("hides nothing when every tag fits", () => {
    expect(visibleTags(["a"])).toEqual({ shown: ["a"], hidden: 0 });
  });
});

describe("tagsLabel", () => {
  it("names every tag", () => {
    expect(tagsLabel(["core", "exam season"])).toBe("Tags: core, exam season");
  });
});

describe("addTag", () => {
  it("adds a normalized tag", () => {
    expect(addTag(["core"], " Exam  Season ")).toEqual({
      tags: ["core", "exam season"],
      refused: null,
    });
  });

  it.each([
    [["core"], "#hash", "invalid"],
    [["core"], "Core", "duplicate"],
    [["a", "b", "c", "d", "e", "f", "g", "h"], "i", "limit"],
  ] as const)("refuses %j plus %j as %s", (tags, raw, refused) => {
    expect(addTag(tags, raw)).toEqual({ tags: [...tags], refused });
  });
});

describe("splitTagInput", () => {
  it("completes every tag before a comma and keeps the rest", () => {
    expect(splitTagInput("core, brand,")).toEqual({
      complete: ["core", "brand"],
      rest: "",
    });
    expect(splitTagInput("core, bra")).toEqual({
      complete: ["core"],
      rest: " bra",
    });
  });
});

describe("tagSuggestions", () => {
  it("offers the suggestions then the market tags, minus the present ones", () => {
    expect(tagSuggestions(["core"], ["exam season", "brand"])).toEqual([
      "brand",
      "testing",
      "exam season",
    ]);
  });

  it("offers nothing at the limit", () => {
    expect(
      tagSuggestions(["a", "b", "c", "d", "e", "f", "g", "h"], ["brand"]),
    ).toEqual([]);
  });
});

describe("tagsIn", () => {
  it("lists every tag of the rows once, sorted", () => {
    expect(
      tagsIn([{ tags: ["core", "brand"] }, { tags: ["core"] }, {}]),
    ).toEqual(["brand", "core"]);
  });
});

describe("bulkTagTargets", () => {
  const eight = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const rows = [
    { keywordId: "k1", text: "focus timer", tags: ["core"] },
    { keywordId: "k2", text: "pomodoro", tags: [] },
    { keywordId: "k3", text: "study timer", tags: eight },
    { keywordId: "k4", text: "time blocking" },
  ];

  it("splits the selection by what the tag can do to each keyword", () => {
    expect(bulkTagTargets(rows, "core")).toEqual({
      taggable: ["k2", "k4"],
      tagged: ["k1"],
      atLimit: ["study timer"],
    });
  });

  it("counts a full keyword that has the tag as tagged", () => {
    expect(
      bulkTagTargets([{ keywordId: "k3", text: "full", tags: eight }], "a"),
    ).toEqual({ taggable: [], tagged: ["k3"], atLimit: [] });
  });
});
