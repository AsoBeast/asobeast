import { countChars, type KeywordFieldSuggestion } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { suggestedKeywordField } from "./keyword-field-suggestion";

const suggestion = (...addedTerms: string[]): KeywordFieldSuggestion => ({
  value: addedTerms.join(","),
  charactersUsed: countChars(addedTerms.join(",")),
  charactersLimit: 100,
  addedTerms,
});

describe("suggestedKeywordField", () => {
  it("keeps the whole saved field and adds the words after it", () => {
    expect(
      suggestedKeywordField(["habits", "goal"], suggestion("plan", "streak")),
    ).toEqual({
      state: "ready",
      value: "habits,goal,plan,streak",
      charactersUsed: 23,
      added: ["plan", "streak"],
      leftOut: 0,
    });
  });

  it("counts the words that do not fit", () => {
    const saved = ["a".repeat(90)];

    expect(
      suggestedKeywordField(saved, suggestion("long phrase here", "plan")),
    ).toEqual({
      state: "ready",
      value: `${saved[0]},plan`,
      charactersUsed: 95,
      added: ["plan"],
      leftOut: 1,
    });
  });

  it("offers nothing to copy when no word fits", () => {
    expect(suggestedKeywordField(["a".repeat(98)], suggestion("plan"))).toEqual(
      { state: "full" },
    );
    expect(
      suggestedKeywordField(["a".repeat(120)], suggestion("plan")),
    ).toEqual({ state: "full" });
  });

  it("offers nothing to copy while no field is saved", () => {
    expect(suggestedKeywordField([], suggestion("plan"))).toEqual({
      state: "unsaved",
    });
  });

  it("offers nothing to copy for a listing whose field nobody can see", () => {
    expect(suggestedKeywordField("unknown", suggestion("plan"))).toEqual({
      state: "unknown",
    });
  });

  it("offers nothing to copy for a localization the app does not list", () => {
    expect(suggestedKeywordField("unlisted", suggestion("plan"))).toEqual({
      state: "unlisted",
    });
    expect(suggestedKeywordField("unlisted", suggestion())).toEqual({
      state: "covered",
    });
  });

  it("says nothing is missing when every keyword is covered or already saved", () => {
    expect(suggestedKeywordField([], suggestion())).toEqual({
      state: "covered",
    });
    expect(suggestedKeywordField(["plan"], suggestion("plan"))).toEqual({
      state: "covered",
    });
  });
});
