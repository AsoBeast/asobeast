import { describe, expect, it } from "vitest";
import type { AuditFactorResult, AuditRecommendation } from "@asobeast/shared";
import { printedFix } from "./report-privacy";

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

describe("printedFix", () => {
  it("names a keyword field fix after its check and quotes no word", () => {
    const printed = printedFix(fix("keyword-field-hygiene"), factors);

    expect(printed.label).toBe("Clean separators and no repeats");
    expect(printed.lift).toBe(2);
    expect(JSON.stringify(printed)).not.toContain(SECRET);
  });

  it("falls back to the field's name when the check is missing", () => {
    const printed = printedFix(fix("keyword-field-length"), factors);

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
    );

    expect(printed.label).toBe("Put focus timer in your subtitle");
    expect(JSON.stringify(printed)).not.toContain(SECRET);
  });

  it("leaves every other fix as it is", () => {
    const other = fix("title-length", { label: "Use the title", fix: "Add." });

    expect(printedFix(other, factors)).toBe(other);
  });
});
