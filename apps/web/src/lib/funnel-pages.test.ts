import type { StoreFunnelPage } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  funnelPageRows,
  hasPageFigures,
  hasReportedRatio,
  missingRatioReason,
} from "./funnel-pages";

const page = (
  title: string,
  conversion: number | null,
  ratio: number | null,
  pageViews = 500,
  gets = 40,
): StoreFunnelPage => ({
  title,
  counts: {
    impressions: null,
    uniqueImpressions: null,
    pageViews,
    gets,
    conversion,
  },
  defaultConversion: 0.08,
  ratio,
});

const titles = (rows: readonly { title: string }[]) =>
  rows.map((row) => row.title);

describe("funnelPageRows", () => {
  it("lists no rows without pages", () => {
    expect(funnelPageRows(undefined)).toEqual([]);
    expect(funnelPageRows([])).toEqual([]);
  });

  it("keeps the order the API answers", () => {
    const rows = funnelPageRows([
      page("Default product page", 0.08, 1),
      page("Onboarding tour", 0.12, 1.5),
      page("Welcome", 0.0437, 0.546),
    ]);

    expect(titles(rows)).toEqual([
      "Default product page",
      "Onboarding tour",
      "Welcome",
    ]);
  });

  it("turns a ratio into whole percent of the default conversion", () => {
    const rows = funnelPageRows([
      page("Default product page", 0.08, 1),
      page("Welcome", 0.0437, 0.546),
      page("Onboarding tour", 0.12, 1.5),
    ]);

    expect(rows.map((row) => row.ratioPercent)).toEqual([100, 55, 150]);
  });

  it("gives a null ratio the missing state", () => {
    const rows = funnelPageRows([page("Welcome", 0.04, null)]);

    expect(rows[0]?.ratioPercent).toBeNull();
  });

  it("gives a null conversion the missing state", () => {
    const rows = funnelPageRows([page("Welcome", null, null)]);

    expect(rows[0]?.conversion).toBeNull();
  });

  it("keeps reported zeros and a missing conversion beside them", () => {
    const rows = funnelPageRows([page("Welcome", null, null, 0, 0)]);

    expect(rows[0]?.pageViews).toBe(0);
    expect(rows[0]?.gets).toBe(0);
    expect(rows[0]?.conversion).toBeNull();
  });
});

describe("hasReportedRatio", () => {
  it("holds when a row has a ratio beside rows without one", () => {
    const rows = funnelPageRows([
      page("Default product page", 0.08, 1),
      page("Welcome", null, null, 0, 0),
    ]);

    expect(hasReportedRatio(rows)).toBe(true);
  });

  it("fails when no row has a ratio", () => {
    const rows = funnelPageRows([
      page("Default product page", 0, null, 500, 0),
      page("Welcome", 0.04, null),
    ]);

    expect(hasReportedRatio(rows)).toBe(false);
  });

  it("fails without rows", () => {
    expect(hasReportedRatio([])).toBe(false);
  });
});

describe("hasPageFigures", () => {
  it("is false when views and taps are both zero", () => {
    expect(hasPageFigures({ pageViews: 0, gets: 0 })).toBe(false);
  });

  it("is true when a page has taps without views", () => {
    expect(hasPageFigures({ pageViews: 0, gets: 4 })).toBe(true);
  });

  it("is true when a page has views without taps", () => {
    expect(hasPageFigures({ pageViews: 500, gets: 0 })).toBe(true);
  });
});

describe("missingRatioReason", () => {
  it("says there is no conversion to compare with when the page has none", () => {
    expect(missingRatioReason(null)).toBe(
      "No conversion to compare with the default page",
    );
  });

  it("says the default page has no conversion when the page has zero", () => {
    expect(missingRatioReason(0)).toBe(
      "The default page has no conversion in these days",
    );
  });

  it("says the default page has no conversion when the page has a conversion rate", () => {
    expect(missingRatioReason(0.04)).toBe(
      "The default page has no conversion in these days",
    );
  });
});
