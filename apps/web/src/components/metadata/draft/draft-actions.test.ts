import { describe, expect, it } from "vitest";
import type {
  DraftActionPreview,
  DraftPreviewedAction,
} from "@asobeast/shared";
import {
  draftActionCaption,
  draftActionLabel,
  draftActionsLine,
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

describe("draftActionsLine", () => {
  it("counts resolves and opens", () => {
    expect(
      draftActionsLine(
        preview({ resolves: [action(), action()], opens: [action()] }),
      ),
    ).toBe("Resolves 2 actions · opens 1");
  });

  it("starts with the first list that changes", () => {
    expect(
      draftActionsLine(preview({ opens: [action()], held: [action()] })),
    ).toBe("Opens 1 action · holds 1");
  });

  it("says nothing changes when all lists are empty", () => {
    expect(draftActionsLine(preview())).toBe("No action changes");
  });

  it("omits the line when the preview has no actions", () => {
    expect(draftActionsLine(undefined)).toBeNull();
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
