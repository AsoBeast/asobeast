import type {
  StoreFunnelCounts,
  StoreFunnelPage,
  StoreFunnelPageSource,
  StoreFunnelSource,
} from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  funnelPageRows,
  hasPageFigures,
  hasReportedRatio,
  hasSplitPages,
  missingFiguresReason,
  missingRatioReason,
  pagesPeriod,
  sourceClause,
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

describe("pagesPeriod", () => {
  const LAST_28 = { from: "2026-09-16", to: "2026-10-13" };

  it("says the last 28 complete days without a range", () => {
    expect(pagesPeriod(undefined, "2026-10-13")).toBe(
      "the last 28 complete days",
    );
    expect(pagesPeriod(undefined, null)).toBe("the last 28 complete days");
  });

  it("says the last 28 complete days when the range covers exactly them", () => {
    expect(pagesPeriod(LAST_28, "2026-10-13")).toBe(
      "the last 28 complete days",
    );
  });

  it("names the real days when the range ends before the report", () => {
    expect(
      pagesPeriod({ from: "2026-09-16", to: "2026-10-08" }, "2026-10-13"),
    ).toBe("Sep 16, 2026 through Oct 8, 2026");
  });

  it("names the real days when the range spans fewer days", () => {
    expect(
      pagesPeriod({ from: "2026-10-04", to: "2026-10-13" }, "2026-10-13"),
    ).toBe("Oct 4, 2026 through Oct 13, 2026");
  });

  it("names the real days when the report names no complete day", () => {
    expect(pagesPeriod(LAST_28, null)).toBe(
      "Sep 16, 2026 through Oct 13, 2026",
    );
  });
});

const counts = (
  pageViews: number,
  gets: number,
  conversion: number | null,
): StoreFunnelCounts => ({
  impressions: null,
  uniqueImpressions: null,
  pageViews,
  gets,
  conversion,
});

const sourceEntry = ({
  sourceType,
  pageViews,
  gets,
  conversion,
  ratio,
  defaultConversion = conversion,
}: {
  sourceType: StoreFunnelSource;
  pageViews: number;
  gets: number;
  conversion: number | null;
  ratio: number | null;
  defaultConversion?: number | null;
}): StoreFunnelPageSource => ({
  sourceType,
  counts: counts(pageViews, gets, conversion),
  defaultConversion,
  ratio,
});

describe("funnelPageRows by source", () => {
  it("marks all traffic rows as reported or notReported when views and taps are zero", () => {
    const rows = funnelPageRows([
      page("Default product page", 0.08, 1),
      page("Empty page", null, null, 0, 0),
    ]);

    expect(rows.map((row) => row.figures)).toEqual(["reported", "notReported"]);
  });

  it("reads the figures and ratio percent of a matching search entry", () => {
    const splitPage: StoreFunnelPage = {
      ...page("Default product page", 0.08, 1),
      bySource: [
        sourceEntry({
          sourceType: "search",
          pageViews: 300,
          gets: 21,
          conversion: 0.07,
          ratio: 1,
        }),
      ],
    };

    const rows = funnelPageRows([splitPage], "search");

    expect(rows[0]).toEqual({
      title: "Default product page",
      pageViews: 300,
      gets: 21,
      conversion: 0.07,
      ratioPercent: 100,
      figures: "reported",
    });
  });

  it("marks a split page without an entry for the source as notReported", () => {
    const browseOnly: StoreFunnelPage = {
      ...page("Summer sale", 0.0437, 0.546),
      bySource: [
        sourceEntry({
          sourceType: "browse",
          pageViews: 120,
          gets: 6,
          conversion: 0.05,
          ratio: 0.8,
        }),
      ],
    };

    const rows = funnelPageRows([browseOnly], "search");

    expect(rows[0]).toEqual({
      title: "Summer sale",
      pageViews: 0,
      gets: 0,
      conversion: null,
      ratioPercent: null,
      figures: "notReported",
    });
  });

  it("marks a page without bySource as noSource in a source view and keeps its values in all traffic", () => {
    const unsplit = page("Onboarding tour", 0.12, 1.5, 500, 40);

    expect(funnelPageRows([unsplit], "search")[0]).toEqual({
      title: "Onboarding tour",
      pageViews: 0,
      gets: 0,
      conversion: null,
      ratioPercent: null,
      figures: "noSource",
    });
    expect(funnelPageRows([unsplit], "all")[0]).toEqual({
      title: "Onboarding tour",
      pageViews: 500,
      gets: 40,
      conversion: 0.12,
      ratioPercent: 150,
      figures: "reported",
    });
  });

  it("takes the ratio from the chosen source entry rather than the page total", () => {
    const splitPage: StoreFunnelPage = {
      ...page("Welcome", 0.0437, 0.546),
      bySource: [
        sourceEntry({
          sourceType: "search",
          pageViews: 140,
          gets: 6,
          conversion: 0.0429,
          defaultConversion: 0.1,
          ratio: 0.429,
        }),
        sourceEntry({
          sourceType: "browse",
          pageViews: 360,
          gets: 34,
          conversion: 0.0944,
          defaultConversion: 0.0787,
          ratio: 1.2,
        }),
      ],
    };

    expect(funnelPageRows([splitPage], "all")[0]?.ratioPercent).toBe(55);
    expect(funnelPageRows([splitPage], "search")[0]?.ratioPercent).toBe(43);
  });

  it("keeps page order and titles in a source view", () => {
    const pages: StoreFunnelPage[] = [
      {
        ...page("Default product page", 0.08, 1),
        bySource: [
          sourceEntry({
            sourceType: "search",
            pageViews: 300,
            gets: 21,
            conversion: 0.07,
            ratio: 1,
          }),
        ],
      },
      {
        ...page("Summer sale", 0.0437, 0.546),
        bySource: [
          sourceEntry({
            sourceType: "browse",
            pageViews: 120,
            gets: 6,
            conversion: 0.05,
            ratio: 0.8,
          }),
        ],
      },
      page("Onboarding tour", 0.12, 1.5),
    ];

    expect(titles(funnelPageRows(pages, "search"))).toEqual([
      "Default product page",
      "Summer sale",
      "Onboarding tour",
    ]);
  });
});

describe("hasSplitPages", () => {
  it("is false when undefined, empty or no page carries bySource", () => {
    expect(hasSplitPages(undefined)).toBe(false);
    expect(hasSplitPages([])).toBe(false);
    expect(
      hasSplitPages([
        page("Default product page", 0.08, 1),
        page("Summer sale", 0.0437, 0.546),
      ]),
    ).toBe(false);
  });

  it("is true when at least one page has bySource, including an empty list", () => {
    expect(
      hasSplitPages([
        page("Default product page", 0.08, 1),
        { ...page("Summer sale", 0.0437, 0.546), bySource: [] },
      ]),
    ).toBe(true);
    expect(
      hasSplitPages([
        page("Default product page", 0.08, 1),
        {
          ...page("Summer sale", 0.0437, 0.546),
          bySource: [
            sourceEntry({
              sourceType: "search",
              pageViews: 140,
              gets: 6,
              conversion: 0.0429,
              ratio: 0.429,
            }),
          ],
        },
      ]),
    ).toBe(true);
  });
});

describe("sourceClause", () => {
  it("words the clause for each of the five sources", () => {
    expect(sourceClause("all")).toBe("");
    expect(sourceClause("search")).toBe(", from App Store search alone");
    expect(sourceClause("browse")).toBe(", from App Store browsing alone");
    expect(sourceClause("referrer")).toBe(", from referrers alone");
    expect(sourceClause("other")).toBe(", from other traffic alone");
  });
});

describe("missingFiguresReason", () => {
  it("words the dash reason for each case", () => {
    expect(missingFiguresReason("reported")).toBe("No product page views");
    expect(missingFiguresReason("notReported")).toBe("Not reported by Apple");
    expect(missingFiguresReason("noSource")).toBe(
      "Not split by traffic source",
    );
  });

  it("uses the not split reason for vs default on an unsplit page", () => {
    expect(missingRatioReason(null, "noSource")).toBe(
      "Not split by traffic source",
    );
    expect(missingRatioReason(null, "notReported")).toBe(
      "No conversion to compare with the default page",
    );
  });
});
