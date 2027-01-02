import { describe, expect, it } from "vitest";
import { addedToast, newKeywords, parseKeywords } from "./keyword-entry";

describe("parseKeywords", () => {
  it.each([
    ["commas and lines", "Notes, tasks\nTo do"],
    ["Japanese commas", "Notes、tasks、To do"],
    ["full width commas", "Notes，tasks，To do"],
    ["Arabic commas", "Notes، tasks، To do"],
    ["half width commas", "Notes､tasks､To do"],
  ])("splits on %s", (_, input) => {
    expect(parseKeywords(input)).toEqual(["notes", "tasks", "to do"]);
  });

  it("drops empty and repeated phrases", () => {
    expect(parseKeywords("notes,, NOTES,\n,")).toEqual(["notes"]);
  });
});

describe("newKeywords", () => {
  it("leaves out the phrases the market tracks", () => {
    const tracked = [{ text: "notes" }];

    expect(newKeywords(["notes", "tasks"], tracked)).toEqual(["tasks"]);
    expect(newKeywords(["notes"], [])).toEqual(["notes"]);
  });
});

describe("addedToast", () => {
  it.each([
    [2, 2, "Tracking 2 keywords", /^Positions arrive/],
    [1, 3, "Tracking 1 keyword", /^2 already tracked$/],
    [0, 2, "No new keywords", /^2 already tracked$/],
    [null, 2, "Keywords added", /^Positions arrive/],
  ])("words %s new of %s sent", (added, sent, title, description) => {
    const [words, options] = addedToast(added, sent);

    expect(words).toBe(title);
    expect(options.description).toMatch(description);
  });
});
