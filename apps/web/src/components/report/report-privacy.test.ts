import { describe, expect, it } from "vitest";
import {
  ACTION_RULES,
  ACTION_RULE_TITLES,
  type ActionItem,
  type ActionRule,
  type AuditFactorResult,
  type AuditRecommendation,
  type MetadataFieldAudit,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import {
  fieldKeywords,
  nextSteps,
  printedField,
  printedFix,
  withoutPrivate,
} from "./report-privacy";
import { reportReads } from "./report-reads";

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

const field = (
  name: MetadataFieldAudit["field"],
  messages: string[],
): MetadataFieldAudit => ({
  field: name,
  value: "secretword",
  chars: 10,
  limit: 100,
  indexed: true,
  issues: messages.map((message) => ({
    rule: "duplicate-token",
    severity: "warn",
    message,
    offendingText: "secretword",
  })),
});

describe("printedField", () => {
  it("counts the findings of the keyword field and quotes none", () => {
    const printed = printedField(
      field("keywordField", ["secretword repeats", "secretword is short"]),
    );

    expect(printed).toEqual({
      field: "keywordField",
      chars: 10,
      limit: 100,
      findings: 2,
      messages: [],
    });
    expect(JSON.stringify(printed)).not.toContain("secretword");
  });

  it("carries whether the field was read", () => {
    const subtitle = field("subtitle", []);

    expect(printedField({ ...subtitle, unread: true }).unread).toBe(true);
    expect(printedField(subtitle).unread).toBeUndefined();
  });

  it("says each finding of a public field once", () => {
    expect(
      printedField(field("title", ["Too short.", "Too short."])),
    ).toMatchObject({ findings: 2, messages: ["Too short."] });
  });
});

describe("nextSteps", () => {
  const action = (rule: ActionRule, keywordText: string | null = null) =>
    ({
      id: rule,
      rule,
      scope: { keywordId: keywordText, keywordText },
      note: "call the client",
      evidence: { rule, sessions: 4321 },
    }) as unknown as ActionItem;

  const listOf = (...items: ActionItem[]) => ({ items, total: items.length });

  it("counts every action and never says a note or evidence", () => {
    const steps = nextSteps(
      { items: [action("keyword.defend")], total: 201 },
      [],
    );

    expect(steps.total).toBe(201);
    expect(steps.shown).toHaveLength(1);
    expect(JSON.stringify(steps)).not.toMatch(/call the client|4321/);
  });

  it("never tells a client to add a keyword that waits or needs a check", () => {
    const waiting = (evidence: object) =>
      nextSteps(
        listOf({
          ...action("keyword.add_uncovered", "timer"),
          status: "OPEN",
          evidence: { rule: "keyword.add_uncovered", ...evidence },
        } as unknown as ActionItem),
        [keyword("timer")],
      ).shown[0].title;

    expect(waiting({ placements: [], blockedBy: ["policy-term"] })).toBe(
      "A keyword on hold",
    );
    expect(waiting({ placements: [], blockedBy: ["possible-brand"] })).toBe(
      "Check whether a keyword is another app's name",
    );
    expect(waiting({ placements: [{ field: "title" }] })).toBe(
      ACTION_RULE_TITLES["keyword.add_uncovered"],
    );
  });

  it("asks for no fix of the summary and nothing the funnel says", () => {
    const { queryKey } = reportReads(
      { id: "app-1", country: "us" },
      "2026-03-31",
    ).actions;
    const { rule: asked = [], limit } = queryKey[3];

    expect(limit).toBe(5);
    expect(ACTION_RULES.filter((rule) => !asked.includes(rule)).sort()).toEqual(
      [
        "audit.fix_factor",
        "conversion.investigate_drop",
        "listing.cpp_underperforms",
      ],
    );
  });

  it.each([
    ["of the private field", [inField("tomato"), keyword("timer")]],
    ["that is no longer tracked", [keyword("timer")]],
  ])("keeps a step and drops a keyword %s", (_, keywords) => {
    const [step] = nextSteps(
      listOf(action("keyword.defend", "tomato")),
      keywords,
    ).shown;

    expect(step).toEqual({
      id: "keyword.defend",
      title: ACTION_RULE_TITLES["keyword.defend"],
      keyword: null,
    });
  });

  it("keeps the keyword of a step", () => {
    expect(
      nextSteps(listOf(action("keyword.defend", "timer")), [keyword("timer")])
        .shown,
    ).toEqual([
      {
        id: "keyword.defend",
        title: ACTION_RULE_TITLES["keyword.defend"],
        keyword: "timer",
      },
    ]);
  });
});

describe("a fix that quotes a part of a private keyword", () => {
  const advice = (words: string): AuditRecommendation =>
    fix("subtitle-coverage", {
      label: `Add ${words} to your subtitle`,
      fix: "The subtitle is indexed right after the title.",
    });
  const printedText = (
    from: AuditRecommendation,
    shown: string[],
    hidden: string,
  ) => {
    const { label, fix: advised } = printedFix(
      from,
      factors,
      fieldKeywords([...shown.map((text) => keyword(text)), inField(hidden)]),
    );
    return { label, fix: advised };
  };
  const WITHHELD = { label: "Keyword field", fix: undefined };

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
      expect(printedText(advice(words), shown, hidden)).toEqual(WITHHELD);
    },
  );

  it.each([
    ["“habit tracker”", ["habit tracker"], "best habit tracker"],
    ["“photo editor”", ["free photo editor"], "photo editor app"],
    ["“editor”", ["video editor"], "photo editor app"],
    ["“sleep sounds”", ["habit tracker"], "photo editor app"],
  ])("prints %s when it gives nothing away", (words, shown, hidden) => {
    const { label, fix: advised } = advice(words);
    expect(printedText(advice(words), shown, hidden)).toEqual({
      label,
      fix: advised,
    });
  });

  it("reads the words of the advice too", () => {
    const quotedBelow = fix("description-coverage", {
      label: "Cover more keywords in your description",
      fix: "Missing: “photo editor”.",
    });

    expect(
      printedText(
        quotedBelow,
        ["photo filters", "video editor"],
        "photo editor app",
      ),
    ).toEqual(WITHHELD);
  });
});
