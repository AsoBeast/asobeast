import { describe, expect, it } from "vitest";
import type { AppAuditResult } from "@asobeast/shared";
import { APP_AUDIT_EXAMPLE } from "./audit-example";
import { auditMarkdown } from "./audit-report";

const APP = { name: "Where Am I? GeoGuess Map Quiz", country: "us" };

const withCheckDetail = (
  audit: AppAuditResult,
  checkId: string,
  detail: string,
): AppAuditResult => ({
  ...audit,
  factors: audit.factors.map((factor) => ({
    ...factor,
    checks: factor.checks.map((check) =>
      check.id === checkId ? { ...check, detail } : check,
    ),
  })),
});

describe("auditMarkdown", () => {
  it("formats the numbers of the competitor comparison like the page does", () => {
    const report = auditMarkdown(
      {
        ...APP_AUDIT_EXAMPLE,
        benchmarks: {
          competitors: 3,
          rows: [
            {
              metric: "rating-average",
              label: "Average rating",
              better: "higher",
              you: 4.68104,
              median: 4.65226,
              best: 4.76438,
              bestAppId: "c2",
            },
            {
              metric: "rating-count",
              label: "Ratings",
              better: "higher",
              you: 30853,
              median: 328427,
              best: 350099,
              bestAppId: "c1",
            },
          ],
        },
      },
      APP,
    );

    expect(report).toContain("| Average rating | 4.7 | 4.7 | 4.8 | Ahead |");
    expect(report).toContain(
      "| Ratings | 30,853 | 328,427 | 350,099 | Behind |",
    );
  });

  it("says why a factor that waits for no one has no score", () => {
    const detail = "The subtitle could not be read.";
    const factors: AppAuditResult["factors"] = [
      {
        id: "subtitle",
        label: "Subtitle",
        weight: 15,
        score: null,
        needsInput: true,
        availability: "awaiting-input",
        checks: [
          {
            id: "subtitle-read",
            label: "Subtitle",
            kind: "auto",
            status: "unanswered",
            score: null,
            detail,
          },
        ],
      },
    ];

    const row = auditMarkdown({ ...APP_AUDIT_EXAMPLE, factors }, APP)
      .split("\n")
      .find((line) => line.startsWith("| Subtitle |"));

    expect(row).toContain(detail);
    expect(row).not.toContain("/10");
  });

  it("renders the score card, the three horizons, benchmarks and limitations", () => {
    const report = auditMarkdown(APP_AUDIT_EXAMPLE, APP);

    expect(report).toContain("# ASO audit: Where Am I? GeoGuess Map Quiz");
    expect(report).toContain(
      "**74/100 · Grade B, Good · 82% measured · Potential 86**",
    );
    expect(report).toMatch(/^\| Title \| 9\.1\/10 \| Pass \|/m);
    expect(report).toContain("## Quick wins · Today");
    expect(report).toContain("## High impact · This week");
    expect(report).toContain("## Strategic · This month");
    expect(report).toContain("## Competitor comparison");
    expect(report).toContain("## What this audit cannot see");
  });

  it("names every column of the competitor comparison", () => {
    const report = auditMarkdown(APP_AUDIT_EXAMPLE, {
      name: "Where Am I?",
      country: "us",
    });

    expect(report).toContain(
      "| Metric | You | Competitor median | Best | Comparison |",
    );
  });

  it("escapes pipes in listing text", () => {
    const report = auditMarkdown(
      withCheckDetail(APP_AUDIT_EXAMPLE, "title-length", "A | B"),
      { name: "X | Y", country: "us" },
    );

    expect(report).toContain("X \\| Y");
    expect(report).toContain("A \\| B");
  });

  it("keeps every table row on one line and escapes backslashes", () => {
    const report = auditMarkdown(
      withCheckDetail(
        APP_AUDIT_EXAMPLE,
        "title-length",
        "Line one\nLine two a \\| b",
      ),
      APP,
    );

    expect(report).toMatch(
      /^\| Title \| .*Line one Line two a \\\\\\\| b \|$/m,
    );
  });

  it("reports group scores on the same scale as the page", () => {
    expect(auditMarkdown(APP_AUDIT_EXAMPLE, APP)).toContain(
      "- Search visibility: 64/100",
    );
  });

  it("leaves out what an older API does not send", () => {
    const report = auditMarkdown(
      { ...APP_AUDIT_EXAMPLE, confidence: undefined, groups: undefined },
      APP,
    );

    expect(report).toContain("**74/100 · Grade B, Good · Potential 86**");
    expect(report).not.toContain("% measured");
  });

  it("says a bucket is empty instead of praising it", () => {
    const report = auditMarkdown(
      {
        ...APP_AUDIT_EXAMPLE,
        recommendations: { quickWins: [], highImpact: [], strategic: [] },
      },
      APP,
    );

    expect(report).toContain("No change is waiting in Quick wins · Today.");
    expect(report).not.toMatch(/great work/i);
  });

  it("counts one competitor in the singular", () => {
    const { benchmarks } = APP_AUDIT_EXAMPLE;
    if (!benchmarks) {
      throw new Error("Expected the example audit to carry benchmarks");
    }
    const report = auditMarkdown(
      {
        ...APP_AUDIT_EXAMPLE,
        benchmarks: { ...benchmarks, competitors: 1 },
      },
      APP,
    );

    expect(report).toContain("Compared with 1 competitor.");
  });
});
