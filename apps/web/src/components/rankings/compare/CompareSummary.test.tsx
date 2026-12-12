import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type {
  RankingsComparison,
  RankingsComparisonSide,
} from "@asobeast/shared";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CompareSummary } from "./CompareSummary";

const side = (
  overrides: Partial<RankingsComparisonSide> = {},
): RankingsComparisonSide => ({
  requested: "2026-11-01",
  day: "2026-11-01",
  distribution: {
    top1: 0,
    top3: 1,
    top10: 4,
    top50: 10,
    beyond: 2,
    unranked: 1,
  },
  ranked: 12,
  visibility: 18.4,
  averagePosition: 14.2,
  keywords: 24,
  unchecked: 0,
  ...overrides,
});

const comparison = (
  over: Partial<RankingsComparison> = {},
): RankingsComparison => ({
  from: side(),
  to: side({
    requested: "2026-12-01",
    day: "2026-12-01",
    averagePosition: 2.4,
  }),
  newKeywords: 0,
  enteredTopTen: [],
  leftTopTen: [],
  newlyRanked: [],
  noLongerRanked: [],
  changes: [],
  annotations: [],
  checkDays: [],
  ...over,
});

const render = (value: RankingsComparison) =>
  renderToStaticMarkup(
    <TooltipProvider>
      <CompareSummary comparison={value} />
    </TooltipProvider>,
  );

describe("CompareSummary", () => {
  it("labels each bar with the day it read", () => {
    const markup = render(comparison());

    expect(markup).toContain(">Nov 1</span>");
    expect(markup).toContain(">Dec 1</span>");
    expect(markup.match(/data-slot="rank-band-bar"/g)).toHaveLength(2);
  });

  it("names the average position grade in its accessible name", () => {
    expect(render(comparison())).toContain("Average position 2.4, strong");
  });

  it("says when a side has no check", () => {
    const markup = render(
      comparison({ from: side({ day: null, requested: "2026-11-01" }) }),
    );

    expect(markup).toContain("No check on or before Nov 1, 2026");
    expect(markup.match(/data-slot="rank-band-bar"/g)).toHaveLength(1);
    expect(markup).not.toContain("from 12");
  });

  it("counts unchecked and new keywords only when there are some", () => {
    expect(render(comparison())).not.toMatch(/unchecked|\d new/);

    const markup = render(
      comparison({ from: side({ unchecked: 1 }), newKeywords: 3 }),
    );

    expect(markup).toContain("24 keywords · 1 unchecked");
    expect(markup).toContain("24 keywords · 3 new");
  });

  it("says which day was read in place of the day asked for", () => {
    const markup = render(
      comparison({ from: side({ requested: "2026-11-02" }) }),
    );

    expect(markup).toContain(
      "Nov 2, 2026 had no check, so Nov 1, 2026 is shown",
    );
  });

  it("says how many keywords each side read from a day around it", () => {
    const markup = render(
      comparison({
        from: side({ nearbyChecks: 3 }),
        to: side({
          requested: "2026-12-01",
          day: "2026-12-01",
          nearbyChecks: 1,
        }),
      }),
    );

    expect(markup).toContain(
      "3 keywords had no check on Nov 1, 2026, so the day after or before is shown",
    );
    expect(markup).toContain(
      "1 keyword had no check on Dec 1, 2026, so the day before is shown",
    );
  });

  it("says nothing about days around when every keyword was checked on the day", () => {
    const markup = render(comparison({ from: side({ nearbyChecks: 0 }) }));

    expect(markup).not.toContain("had no check on");
  });

  it("reads a figure without a value as n/a with its reason", () => {
    const markup = render(
      comparison({ to: side({ day: "2026-12-01", averagePosition: null }) }),
    );

    expect(markup).toContain('title="No keyword ranked"');
    expect(markup).toContain("from 14.2");
  });
});
