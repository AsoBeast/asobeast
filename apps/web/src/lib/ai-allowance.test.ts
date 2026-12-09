import { describe, expect, it } from "vitest";
import {
  aiAllowanceRefusal,
  aiAllowanceSpent,
  aiCallsLeftText,
  aiRenewalText,
  aiUsageNote,
} from "./ai-allowance";
import { phraseText, type Phrase } from "./moment-phrase";

const inUtc = (phrase: Phrase | null | undefined): string | null | undefined =>
  phrase ? phraseText(phrase, "UTC", "12h") : phrase;

const RESETS = "2026-11-01T00:00:00.000Z";

describe("aiCallsLeftText", () => {
  it("counts the calls left this month", () => {
    expect(
      inUtc(aiCallsLeftText({ used: 37, limit: 200, resetsAt: RESETS })),
    ).toBe("163 of 200 AI calls left this month");
  });

  it("says when spent calls renew", () => {
    expect(
      inUtc(aiCallsLeftText({ used: 200, limit: 200, resetsAt: RESETS })),
    ).toBe("AI calls used up. Renews Nov 1, 2026, 12:00 AM UTC");
  });

  it("says a workspace includes none", () => {
    expect(
      inUtc(aiCallsLeftText({ used: 0, limit: 0, resetsAt: RESETS })),
    ).toBe("This workspace includes no AI calls");
  });

  it("says nothing when unlimited", () => {
    expect(
      aiCallsLeftText({ used: 9_000, limit: null, resetsAt: RESETS }),
    ).toBeNull();
  });
});

describe("aiAllowanceSpent", () => {
  it.each([
    [{ used: 200, limit: 200, resetsAt: RESETS }, true],
    [{ used: 250, limit: 200, resetsAt: RESETS }, true],
    [{ used: 199, limit: 200, resetsAt: RESETS }, false],
    [{ used: 9_000, limit: null, resetsAt: RESETS }, false],
    [undefined, false],
  ])("reads %j as spent %s", (usage, spent) => {
    expect(aiAllowanceSpent(usage)).toBe(spent);
  });
});

describe("aiRenewalText", () => {
  it.each([
    ["UTC", "Renews Dec 1, 2026, 12:00 AM UTC"],
    ["America/Los_Angeles", "Renews Nov 30, 2026, 4:00 PM UTC-8"],
  ])("names the renewal moment in %s", (zone, text) => {
    expect(
      phraseText(aiRenewalText("2026-12-01T00:00:00.000Z"), zone, "12h"),
    ).toBe(text);
  });
});

describe("aiAllowanceRefusal", () => {
  it("explains a refusal from its allowance object", () => {
    expect(
      inUtc(
        aiAllowanceRefusal({
          plan: "indie",
          limit: 200,
          used: 200,
          resetsAt: RESETS,
          upgradeTo: "ultimate",
        }),
      ),
    ).toBe(
      "This workspace has used the 200 AI calls its plan includes this month. Renews Nov 1, 2026, 12:00 AM UTC.",
    );
  });

  it("says AI is off for a zero allowance instead of a renewal", () => {
    expect(
      inUtc(
        aiAllowanceRefusal({
          plan: "free",
          limit: 0,
          used: 4,
          resetsAt: RESETS,
          upgradeTo: null,
        }),
      ),
    ).toBe("This workspace includes no AI calls.");
  });
});

describe("aiUsageNote", () => {
  it("says when a limited allowance renews", () => {
    expect(inUtc(aiUsageNote({ used: 37, limit: 200, resetsAt: RESETS }))).toBe(
      "Renews Nov 1, 2026, 12:00 AM UTC",
    );
  });

  it("says when an unlimited allowance's month ends", () => {
    expect(
      inUtc(aiUsageNote({ used: 37, limit: null, resetsAt: RESETS })),
    ).toBe("Renews Nov 1, 2026, 12:00 AM UTC");
  });

  it("promises no renewal when no ai calls are included", () => {
    expect(
      aiUsageNote({ used: 4, limit: 0, resetsAt: RESETS }),
    ).toBeUndefined();
  });
});

describe("aiUsageNote on a trial", () => {
  it("says the trial allowance lasts until the first charge", () => {
    expect(
      inUtc(
        aiUsageNote(
          { used: 3, limit: 25, resetsAt: "2026-11-01T00:00:00.000Z" },
          true,
        ),
      ),
    ).toMatch(/\. The trial allowance applies until the first charge\.$/);
  });
});
