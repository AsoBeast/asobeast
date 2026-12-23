import { describe, expect, it } from "vitest";
import { newKeywords, parseKeywords } from "./keyword-entry";

describe("parseKeywords", () => {
  it.each([
    ["commas and lines", "Notes, tasks\nTo do"],
    ["Japanese commas", "Notes、tasks、To do"],
    ["full width commas", "Notes，tasks，To do"],
    ["Arabic commas", "Notes، tasks، To do"],
  ])("splits on %s", (_, input) => {
    expect(parseKeywords(input)).toEqual(["notes", "tasks", "to do"]);
  });

  it("drops empty and repeated phrases", () => {
    expect(parseKeywords("notes,, NOTES,\n,")).toEqual(["notes"]);
  });
});

describe("newKeywords", () => {
  const rows = [
    { text: "notes", country: "us" },
    { text: "tasks", country: "de" },
  ];

  it("compares with the chosen market alone", () => {
    expect(newKeywords(["notes", "tasks"], rows, "us")).toEqual(["tasks"]);
    expect(newKeywords(["notes", "tasks"], rows, "fr")).toEqual([
      "notes",
      "tasks",
    ]);
  });
});
