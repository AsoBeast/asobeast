import { describe, expect, it } from "vitest";
import { phraseText } from "@/lib/moment-phrase";
import { computedLine } from "./AuditFooter";

describe("computedLine", () => {
  it.each([
    ["America/Los_Angeles", "2026-07-11T03:00:00.000Z", "Jul 10, 2026"],
    ["Pacific/Kiritimati", "2026-07-10T11:00:00.000Z", "Jul 11, 2026"],
    ["UTC", "2026-07-11T03:00:00.000Z", "Jul 11, 2026"],
  ])("dates the audit in %s", (zone, generatedAt, day) => {
    expect(
      phraseText(
        computedLine({ generatedAt, rubricVersion: "v2", confidence: 0.82 }),
        zone,
        "12h",
      ),
    ).toBe(`Computed ${day} · Rubric v2 · 82% measured`);
  });

  it("leaves out a rubric and a share it does not know", () => {
    expect(
      phraseText(
        computedLine({
          generatedAt: "2026-07-11T03:00:00.000Z",
          rubricVersion: undefined,
          confidence: undefined,
        }),
        "UTC",
        "12h",
      ),
    ).toBe("Computed Jul 11, 2026");
  });
});
