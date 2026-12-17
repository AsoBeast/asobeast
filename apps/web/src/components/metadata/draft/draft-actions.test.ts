import { describe, expect, it } from "vitest";
import type {
  DraftActionPreview,
  DraftPreviewedAction,
} from "@asobeast/shared";
import {
  draftActionCaption,
  draftActionCounts,
  draftActionLabel,
} from "./draft-actions";

const action = (
  overrides: Partial<DraftPreviewedAction> = {},
): DraftPreviewedAction => ({
  rule: "keyword.add_uncovered",
  country: "us",
  actionId: null,
  keyword: "photo editor",
  field: "description",
  ...overrides,
});

const preview = (
  overrides: Partial<DraftActionPreview> = {},
): DraftActionPreview => ({
  resolves: [],
  opens: [],
  held: [],
  ...overrides,
});

const counted = (actions: DraftActionPreview): string[] =>
  draftActionCounts(actions).map((count) => count.text);

describe("draftActionCounts", () => {
  it("counts resolves and opens", () => {
    expect(
      counted(preview({ resolves: [action(), action()], opens: [action()] })),
    ).toEqual(["Resolves 2 actions", "opens 1"]);
  });

  it("starts with the first list that changes", () => {
    expect(counted(preview({ opens: [action()], held: [action()] }))).toEqual([
      "Opens 1 action",
      "holds 1",
    ]);
  });

  it("counts nothing when all lists are empty", () => {
    expect(counted(preview())).toEqual([]);
  });
});

describe("draftActionLabel", () => {
  it("labels a lint action by its field", () => {
    expect(
      draftActionLabel(
        action({ rule: "metadata.fix_lint", keyword: null, field: "title" }),
      ),
    ).toEqual({ verb: "Fix the title", keyword: null });
  });

  it("labels a keyword action by its keyword", () => {
    expect(draftActionLabel(action())).toEqual({
      verb: "Add",
      keyword: "photo editor",
    });
  });

  it("labels a keyword move by its keyword", () => {
    expect(draftActionLabel(action({ rule: "keyword.push_to_top10" }))).toEqual(
      { verb: "Strengthen", keyword: "photo editor" },
    );
  });

  it.each(["keyword.add_uncovered", "keyword.push_to_top10"] as const)(
    "asks to check a possible brand of %s instead of advising it",
    (rule) => {
      expect(
        draftActionLabel(action({ rule, field: null, possibleBrand: true })),
      ).toEqual({ verb: "Check", keyword: "photo editor" });
    },
  );

  it("falls back to the rule title without a keyword or field", () => {
    expect(
      draftActionLabel(
        action({ rule: "metadata.fix_lint", keyword: null, field: null }),
      ),
    ).toEqual({
      verb: "Fix listing text that breaks a store rule",
      keyword: null,
    });
  });
});

describe("draftActionCaption", () => {
  it("names the field a keyword action goes into", () => {
    expect(draftActionCaption(action(), false)).toBe("Full description");
  });

  it("adds the market when several markets read the draft", () => {
    expect(draftActionCaption(action({ country: "gb" }), true)).toBe(
      "Full description · United Kingdom",
    );
  });

  it("names nothing more for a lint action", () => {
    expect(
      draftActionCaption(
        action({ rule: "metadata.fix_lint", keyword: null, field: "title" }),
        false,
      ),
    ).toBe("");
  });
});
