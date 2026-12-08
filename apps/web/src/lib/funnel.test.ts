import type {
  StoreFunnelPoint,
  StoreFunnelReport,
  StoreFunnelWindow,
} from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  formatConversion,
  formatCount,
  FUNNEL_COPY,
  funnelState,
  funnelTrend,
  funnelTiles,
  noSearchTermsFact,
  refusalBody,
  sourceShare,
  trendValue,
  windowOf,
} from "./funnel";

const counts = (impressions: number | null, gets: number) => ({
  impressions,
  uniqueImpressions: impressions,
  pageViews: 10,
  gets,
  conversion: impressions ? gets / impressions : null,
});

const window = (
  days: 7 | 14 | 28,
  status: StoreFunnelWindow["status"],
): StoreFunnelWindow => ({
  days,
  status,
  from: "2026-09-16",
  to: "2026-10-13",
  current: status === "unmeasured" ? null : counts(1000, 30),
  previous: status === "measured" ? counts(800, 25) : null,
  change:
    status === "measured"
      ? { impressions: 0.25, pageViews: 0, gets: 0.18, conversion: -0.04 }
      : null,
});

const point = (
  date: string,
  total: number,
  search: number,
): StoreFunnelPoint => ({
  date,
  complete: true,
  total: counts(total, 1),
  search: counts(search, 1),
});

const REPORT: StoreFunnelReport = {
  appId: "app-1",
  store: "APP_STORE",
  country: null,
  connected: true,
  source: "appStoreConnect",
  days: 90,
  completeThrough: "2026-10-13",
  points: [
    point("2026-09-15", 1000, 1000),
    point("2026-09-16", 100, 60),
    point("2026-10-13", 100, 64),
    point("2026-10-14", 500, 0),
  ],
  windows: [
    window(7, "measured"),
    window(14, "measured"),
    window(28, "measured"),
  ],
};

describe("funnel helpers", () => {
  it("picks a window by its days", () => {
    expect(windowOf(REPORT, 28)?.days).toBe(28);
    expect(windowOf({ ...REPORT, windows: [] }, 28)).toBeNull();
  });

  it("formats counts and conversion", () => {
    expect(formatCount(12_345)).toBe("12,345");
    expect(formatCount(null)).toBe("—");
    expect(formatConversion(0.0312)).toBe("3.1%");
    expect(formatConversion(null)).toBe("—");
  });

  it("reads the search share of impressions inside a window", () => {
    expect(sourceShare(REPORT, windowOf(REPORT, 28), "search")).toBe(62);
    expect(sourceShare(REPORT, null, "search")).toBeNull();
    expect(
      sourceShare({ ...REPORT, points: [] }, windowOf(REPORT, 28), "search"),
    ).toBeNull();
  });

  it("reads the browse share where every day reports browse", () => {
    const browsed = REPORT.points.map((day) => ({
      ...day,
      browse: counts(21, 1),
    }));
    const last = windowOf(REPORT, 28);

    expect(sourceShare({ ...REPORT, points: browsed }, last, "browse")).toBe(
      21,
    );
    expect(sourceShare(REPORT, last, "browse")).toBeNull();
  });

  it("turns a measured change into a percentage for a trend chip", () => {
    expect(trendValue(windowOf(REPORT, 7), "gets")).toBe(18);
    expect(trendValue(windowOf(REPORT, 7), "conversion")).toBe(-4);
    expect(trendValue(window(7, "pending"), "gets")).toBeNull();
    expect(trendValue(null, "gets")).toBeNull();
  });

  it("tells off, waiting and ready apart", () => {
    expect(funnelState({ ...REPORT, connected: false })).toBe("off");
    expect(
      funnelState({
        ...REPORT,
        windows: [
          window(7, "unmeasured"),
          window(14, "unmeasured"),
          window(28, "unmeasured"),
        ],
      }),
    ).toBe("waiting");
    expect(funnelState(REPORT)).toBe("ready");
  });
});

describe("funnelTrend", () => {
  it("lists a metric over the newest complete days", () => {
    expect(funnelTrend(REPORT, "impressions", 3)).toEqual([100, 100, 500]);
    expect(funnelTrend(REPORT, "gets", 28)).toEqual([1, 1, 1, 1]);
  });

  it("leaves out a day still filling in and draws nothing over a missing day", () => {
    const report = {
      ...REPORT,
      points: [
        point("2026-10-12", 0, 0),
        point("2026-10-13", 200, 100),
        { ...point("2026-10-14", 900, 0), complete: false },
      ],
    };

    expect(funnelTrend(report, "impressions", 28)).toEqual([0, 200]);
    expect(funnelTrend(report, "conversion", 28)).toEqual([]);
    expect(funnelTrend(report, "conversion", 1)).toEqual([1 / 200]);
  });
});

describe("noSearchTermsFact", () => {
  it("states the report fact with the console and the month it names", () => {
    expect(noSearchTermsFact("2026-09-01")).toBe(
      "Google Play Console's September 2026 report named no search terms for this app.",
    );
  });

  it("stays silent without a month, as when nothing was imported", () => {
    expect(noSearchTermsFact(null)).toBeNull();
    expect(noSearchTermsFact(undefined)).toBeNull();
    expect(noSearchTermsFact("")).toBeNull();
  });
});

describe("refused connection copy", () => {
  it("names the key of an app store connection", () => {
    expect(FUNNEL_COPY.APP_STORE.refusedTitle).toBe(
      "App Store Connect refused the connected key.",
    );
  });

  it("never assumes a google play connection holds a key", () => {
    const copy = FUNNEL_COPY.GOOGLE_PLAY;
    const lines = [
      copy.refusedTitle,
      copy.refusedBody,
      copy.refusedAskOwner,
      copy.notReporting,
    ];

    expect(copy.refusedTitle).toBe(
      "Google Play Console refused the connection.",
    );
    for (const line of lines) {
      expect(line).not.toMatch(/\bkey\b|service account/i);
    }
  });
});

describe("refusalBody", () => {
  const AGREEMENT =
    "Apple asks the account holder to accept the latest agreement in App Store Connect, under Business. Accept it, then verify the key again.";

  it("tells the owner the reason the store gave", () => {
    expect(refusalBody("APP_STORE", AGREEMENT, true)).toBe(AGREEMENT);
  });

  it("tells a member the reason and who can act on it", () => {
    expect(refusalBody("APP_STORE", AGREEMENT, false)).toBe(
      `${AGREEMENT} Ask the workspace owner to verify the key in Integrations.`,
    );
  });

  it("falls back to the general copy when no reason was kept", () => {
    expect(refusalBody("GOOGLE_PLAY", null, true)).toBe(
      FUNNEL_COPY.GOOGLE_PLAY.refusedBody,
    );
    expect(refusalBody("GOOGLE_PLAY", null, false)).toBe(
      FUNNEL_COPY.GOOGLE_PLAY.refusedAskOwner,
    );
  });
});

describe("google play funnel", () => {
  const visitors = (total: number, search: number): StoreFunnelPoint => ({
    date: "2026-10-01",
    complete: true,
    total: {
      impressions: null,
      uniqueImpressions: null,
      pageViews: total,
      gets: 5,
      conversion: 0.05,
    },
    search: {
      impressions: null,
      uniqueImpressions: null,
      pageViews: search,
      gets: 3,
      conversion: 0.06,
    },
  });
  const PLAY: StoreFunnelReport = {
    ...REPORT,
    store: "GOOGLE_PLAY",
    source: "playConsole",
    points: [visitors(200, 150)],
  };

  it("shows visitors, acquisitions and conversion, and no impressions", () => {
    expect(funnelTiles(PLAY).map((tile) => tile.label)).toEqual([
      "Store listing visitors",
      "Acquisitions",
      "Conversion",
    ]);
    expect(funnelTiles(REPORT)).toHaveLength(4);
  });

  it("reads the search share of visitors for all markets only", () => {
    expect(sourceShare(PLAY, windowOf(PLAY, 28), "search")).toBe(75);
    expect(
      sourceShare({ ...PLAY, country: "de" }, windowOf(PLAY, 28), "search"),
    ).toBeNull();
  });

  it("names google's lag and the counting change", () => {
    expect(FUNNEL_COPY.GOOGLE_PLAY.freshness).toBe(
      "Google posts a day three to seven days later; counting changed on July 10, 2026.",
    );
  });
});
