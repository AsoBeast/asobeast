import { describe, expect, it } from "vitest";
import type {
  AuditFactorResult,
  AuditRecommendation,
  TrackedKeywordItem,
} from "@asobeast/shared";
import { fieldKeywords, printedFix, withoutPrivate } from "./report-privacy";

const SECRET = "tomato";

const fix = (
  checkId: string,
  over: Partial<AuditRecommendation> = {},
): AuditRecommendation => ({
  factorId: "keywordField",
  checkId,
  label: `Remove "${SECRET}" from your keyword field`,
  detail: `"${SECRET}" is in the field twice.`,
  fix: `Take ${SECRET} out.`,
  lift: 2,
  ...over,
});

const factors: AuditFactorResult[] = [
  {
    id: "keywordField",
    label: "Keyword field",
    weight: 15,
    score: 4,
    needsInput: false,
    checks: [
      {
        id: "keyword-field-hygiene",
        label: "Clean separators and no repeats",
        status: "warn",
        kind: "auto",
        score: 4,
        detail: `"${SECRET}" is in the field twice.`,
      },
    ],
  },
];

const keyword = (
  text: string,
  over: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem =>
  ({
    keywordId: text,
    text,
    source: "MANUAL",
    active: true,
    ...over,
  }) as TrackedKeywordItem;

const inField = (text: string, over: Partial<TrackedKeywordItem> = {}) =>
  keyword(text, { source: "KEYWORD_FIELD", ...over });

const NOTHING_PRIVATE = fieldKeywords([]);

describe("printedFix", () => {
  it("names a keyword field fix after its check and quotes no word", () => {
    const printed = printedFix(
      fix("keyword-field-hygiene"),
      factors,
      NOTHING_PRIVATE,
    );

    expect(printed.label).toBe(
      "Keyword field: Clean separators and no repeats",
    );
    expect(printed.lift).toBe(2);
    expect(JSON.stringify(printed)).not.toContain(SECRET);
  });

  it("falls back to the field's name when the check is missing", () => {
    const printed = printedFix(
      fix("keyword-field-length"),
      factors,
      NOTHING_PRIVATE,
    );

    expect(printed.label).toBe("Keyword field");
    expect(JSON.stringify(printed)).not.toContain(SECRET);
  });

  it("keeps the title of a subtitle fix and drops the sentence that moves words", () => {
    const printed = printedFix(
      fix("subtitle-keyword", {
        label: "Put focus timer in your subtitle",
        detail: "The subtitle holds no tracked keyword.",
      }),
      factors,
      NOTHING_PRIVATE,
    );

    expect(printed.label).toBe("Put focus timer in your subtitle");
    expect(JSON.stringify(printed)).not.toContain(SECRET);
  });

  it("leaves every other fix as it is", () => {
    const other = fix("title-length", { label: "Use the title", fix: "Add." });

    expect(printedFix(other, factors, NOTHING_PRIVATE)).toBe(other);
  });

  it.each([
    ["the whole keyword", "Put \u201cTomato Planner\u201d in your title"],
    ["one of its words", "Add \u201ctomato\u201d to your subtitle"],
  ])("names the check when a fix quotes %s", (_, label) => {
    const printed = printedFix(
      fix("title-keyword", { factorId: "title", label }),
      [
        {
          ...factors[0],
          id: "title",
          label: "Title",
          checks: [
            {
              ...factors[0].checks[0],
              id: "title-keyword",
              label: "Contains the top keyword",
            },
          ],
        },
      ],
      fieldKeywords([inField("tomato planner"), keyword("day planner")]),
    );

    expect(printed.label).toBe("Title: Contains the top keyword");
    expect(JSON.stringify(printed)).not.toMatch(/tomato/i);
  });

  it("keeps a fix that shares only public or common words", () => {
    const other = fix("title-keyword", {
      label: "Put \u201cday planner\u201d in your title",
      fix: "The planner is a word to use.",
    });

    expect(
      printedFix(
        other,
        factors,
        fieldKeywords([inField("the tomato planner"), keyword("day planner")]),
      ),
    ).toBe(other);
  });
});

describe("fieldKeywords", () => {
  it("counts the active keywords of the field", () => {
    expect(
      fieldKeywords([
        inField("tomato"),
        inField("basil", { active: false }),
        keyword("timer"),
      ]).total,
    ).toBe(1);
  });

  it("leaves every keyword of the field out of a list", () => {
    const rows = [inField("tomato"), keyword("timer"), inField("basil")];

    expect(withoutPrivate(rows, fieldKeywords(rows))).toEqual([rows[1]]);
  });

  it("leaves a paused keyword of the field out too", () => {
    const rows = [inField("tomato", { active: false })];

    expect(withoutPrivate(rows, fieldKeywords(rows))).toEqual([]);
  });
});

describe("a fix that quotes a part of a private keyword", () => {
  const advice = (words: string): AuditRecommendation =>
    fix("subtitle-coverage", {
      label: `Add ${words} to your subtitle`,
      fix: "The subtitle is indexed right after the title.",
    });
  const prints = (
    words: string,
    shown: string[],
    hidden: string,
    from = advice(words),
  ) =>
    printedFix(
      from,
      factors,
      fieldKeywords([...shown.map((text) => keyword(text)), inField(hidden)]),
    ).label === from.label;

  it.each([
    ["“habit tracker”", ["habit app", "mood tracker"], "best habit tracker"],
    ["“photo editor”", ["photo filters", "video editor"], "photo editor app"],
    [
      "“photo” and “editor”",
      ["photo filters", "video editor"],
      "photo and video editor pro",
    ],
    ['"editor pro"', ["video editor", "pro camera"], "photo editor pro"],
  ])(
    "never prints %s when no listed keyword holds it",
    (words, shown, hidden) => {
      expect(prints(words, shown, hidden)).toBe(false);
    },
  );

  it.each([
    ["“habit tracker”", ["habit tracker"], "best habit tracker"],
    ["“photo editor”", ["free photo editor"], "photo editor app"],
    ["“editor”", ["video editor"], "photo editor app"],
    ["“sleep sounds”", ["habit tracker"], "photo editor app"],
  ])("prints %s when it gives nothing away", (words, shown, hidden) => {
    expect(prints(words, shown, hidden)).toBe(true);
  });

  it("reads the words of the advice too", () => {
    const quotedBelow = fix("description-coverage", {
      label: "Cover more keywords in your description",
      fix: "Missing: “photo editor”.",
    });

    expect(
      prints(
        "",
        ["photo filters", "video editor"],
        "photo editor app",
        quotedBelow,
      ),
    ).toBe(false);
  });
});
