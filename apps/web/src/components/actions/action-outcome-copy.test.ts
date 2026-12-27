import { ACTION_OUTCOME_VERDICTS, type ActionOutcome } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { OUTCOME_VERDICT_LABEL, outcomeSentence } from "./action-outcome-copy";

const outcome = (overrides: Partial<ActionOutcome> = {}): ActionOutcome => ({
  metric: "position",
  direction: "lower_is_better",
  before: 16,
  beforeDate: "2026-07-20",
  after: 7,
  afterDate: "2026-07-30",
  change: -9,
  verdict: "improved",
  ...overrides,
});

describe("outcomeSentence", () => {
  it("writes a position change with both dates", () => {
    expect(outcomeSentence(outcome(), 200)).toBe(
      "Position #16 → #7 between Jul 20, 2026 and Jul 30, 2026.",
    );
  });

  it("writes an unranked position in words", () => {
    expect(outcomeSentence(outcome({ before: null }), 200)).toBe(
      "Position not in the top 200 → #7 between Jul 20, 2026 and Jul 30, 2026.",
    );
  });

  it("writes a text problem count as whole numbers", () => {
    expect(
      outcomeSentence(
        outcome({ metric: "lintErrors", before: 2, after: 0, change: -2 }),
        null,
      ),
    ).toBe(
      "Listing text problems 2 → 0 between Jul 20, 2026 and Jul 30, 2026.",
    );
  });

  it("writes a score change as numbers", () => {
    expect(
      outcomeSentence(
        outcome({
          metric: "audit",
          direction: "higher_is_better",
          before: 58,
          after: 61.5,
        }),
        null,
      ),
    ).toBe("Audit score 58 → 62 between Jul 20, 2026 and Jul 30, 2026.");
  });

  it("writes a visibility change with one decimal on both sides", () => {
    expect(
      outcomeSentence(
        outcome({
          metric: "visibility",
          direction: "higher_is_better",
          before: 15.2,
          after: 20,
        }),
        null,
      ),
    ).toBe("Visibility 15.2 → 20.0 between Jul 20, 2026 and Jul 30, 2026.");
  });

  it("writes a conversion change as percentages with one decimal", () => {
    expect(
      outcomeSentence(
        outcome({
          metric: "conversion",
          direction: "higher_is_better",
          before: 3,
          after: 3.4,
        }),
        null,
      ),
    ).toBe("Conversion 3.0% → 3.4% between Jul 20, 2026 and Jul 30, 2026.");
  });

  it("explains what a pending outcome waits for", () => {
    expect(
      outcomeSentence(
        outcome({ verdict: "pending", beforeDate: "2026-07-29" }),
        200,
      ),
    ).toBe(
      "Measured from Jul 29, 2026. AsoBeast needs three days of data after you marked it done.",
    );
  });

  it("labels every verdict", () => {
    for (const verdict of ACTION_OUTCOME_VERDICTS) {
      expect(OUTCOME_VERDICT_LABEL[verdict].length).toBeGreaterThan(0);
    }
  });
});
