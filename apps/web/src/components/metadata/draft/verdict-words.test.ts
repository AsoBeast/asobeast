import { describe, expect, it } from "vitest";
import type {
  CoveragePreviewKeyword,
  CoverageVerdict,
  MetadataField,
} from "@asobeast/shared";
import { notReadLabel, rowNote, targetVerdict } from "./verdict-words";

const missing: CoverageVerdict = {
  fields: [
    { field: "title", covered: false },
    { field: "subtitle", covered: false },
  ],
  covered: false,
  wordsSplit: false,
};

const unknown: CoverageVerdict = {
  fields: [
    { field: "title", covered: false },
    { field: "subtitle", covered: false, unread: true },
  ],
  covered: false,
  wordsSplit: false,
  unknown: true,
};

const coveredIn = (field: MetadataField): CoverageVerdict => ({
  fields: [{ field, covered: true }],
  covered: true,
  wordsSplit: false,
});

const row = (
  change: CoveragePreviewKeyword["change"],
  live: CoverageVerdict,
  draft: CoverageVerdict,
): CoveragePreviewKeyword => ({
  keywordId: "kw",
  text: "stress relief",
  country: "us",
  bucket: null,
  live,
  draft,
  change,
});

describe("notReadLabel", () => {
  it("names the field the store page did not let us read", () => {
    expect(notReadLabel([unknown])).toBe("Subtitle not read");
  });

  it("names each unread field once across verdicts", () => {
    const keywordField: CoverageVerdict = {
      ...unknown,
      fields: [
        { field: "subtitle", covered: false, unread: true },
        { field: "keywordField", covered: false, unread: true },
      ],
    };

    expect(notReadLabel([unknown, keywordField])).toBe(
      "Subtitle and keyword field not read",
    );
  });

  it("falls back to a plain line when no field is named", () => {
    expect(notReadLabel([{ ...missing, unknown: true }])).toBe("Not read");
  });
});

describe("rowNote", () => {
  it("names the fields that cover a gained or lost keyword", () => {
    expect(rowNote(row("gained", missing, coveredIn("subtitle")))).toBe(
      "Now in the subtitle",
    );
    expect(rowNote(row("lost", coveredIn("title"), missing))).toBe(
      "Was in the title",
    );
  });

  it("adds the unread subtitle to a lost keyword the draft cannot judge", () => {
    expect(rowNote(row("lost", coveredIn("title"), unknown))).toBe(
      "Was in the title, subtitle not read",
    );
  });

  it("says the live subtitle was not read under a known draft miss", () => {
    expect(rowNote(row("missing", unknown, missing))).toBe(
      "Live subtitle not read",
    );
  });

  it("adds nothing to a keyword unknown on both sides or missing on both", () => {
    expect(rowNote(row("missing", unknown, unknown))).toBe("");
    expect(rowNote(row("missing", missing, missing))).toBe("");
  });

  it("says words split when no field holds the phrase", () => {
    const split = { ...missing, covered: true, wordsSplit: true };

    expect(rowNote(row("gained", missing, split))).toBe("Words split");
    expect(rowNote(row("lost", split, missing))).toBe("Words were split");
  });
});

describe("targetVerdict", () => {
  it("reads covered and not covered as before", () => {
    expect(targetVerdict({ live: missing, draft: coveredIn("title") })).toEqual(
      { state: "covered", word: "Covered", change: "Newly covered" },
    );
    expect(targetVerdict({ live: coveredIn("title"), draft: missing })).toEqual(
      { state: "missing", word: "Not covered", change: "Was covered" },
    );
    expect(targetVerdict({ live: missing, draft: missing })).toEqual({
      state: "missing",
      word: "Not covered",
      change: null,
    });
  });

  it("never calls a slot an unread subtitle could hold not covered", () => {
    expect(targetVerdict({ live: unknown, draft: unknown })).toEqual({
      state: "unknown",
      word: "Subtitle not read",
      change: null,
    });
  });

  it("says was covered when the draft drops a field that covered it", () => {
    expect(targetVerdict({ live: coveredIn("title"), draft: unknown })).toEqual(
      { state: "unknown", word: "Subtitle not read", change: "Was covered" },
    );
  });

  it("says newly covered as the keyword list does over an unread live subtitle", () => {
    expect(
      targetVerdict({ live: unknown, draft: coveredIn("subtitle") }),
    ).toEqual({ state: "covered", word: "Covered", change: "Newly covered" });
  });

  it("says the live subtitle was not read under a known draft miss", () => {
    expect(targetVerdict({ live: unknown, draft: missing })).toEqual({
      state: "missing",
      word: "Not covered",
      change: "Live subtitle not read",
    });
  });
});
