import { describe, expect, it } from "vitest";
import type {
  SerpEntryItem,
  SerpSnapshot,
  TrackedKeywordItem,
} from "@asobeast/shared";
import { KEYWORD_IN_TIPS, serpSummary } from "./serp-summary";

const VIEWER = {
  appId: "app-1",
  storeAppId: "123456789",
  store: "APP_STORE",
} as const;
const NEWEST = "2026-10-31";
const OLDER = "2026-10-30";

function entry(
  position: number,
  over: Partial<SerpEntryItem> = {},
): SerpEntryItem {
  return {
    position,
    storeAppId: `store-${position}`,
    title: `App ${position}`,
    developer: null,
    ratingAvg: null,
    ratingCount: null,
    appId: null,
    isCompetitor: false,
    ...over,
  };
}

function snapshot(
  entries: SerpEntryItem[],
  date: string = NEWEST,
): SerpSnapshot {
  return {
    keywordId: "kw-1",
    text: "focus timer",
    date,
    entries,
    dates: [NEWEST, OLDER],
  };
}

const keyword = (
  over: Pick<
    TrackedKeywordItem,
    "latestPosition" | "latestDepth" | "latestResultCount" | "latestCheckedOn"
  >,
) => over as TrackedKeywordItem;

const listOf = (count: number) =>
  Array.from({ length: count }, (_, index) => entry(index + 1));

describe("serpSummary position", () => {
  it("points at your row with its movement", () => {
    const entries = listOf(5);
    entries[2] = entry(3, {
      appId: "app-1",
      previous: 5,
      delta: -2,
      movement: "up",
    });

    expect(serpSummary(snapshot(entries), VIEWER).position).toEqual({
      kind: "listed",
      position: 3,
      moved: { movement: "up", delta: -2, previous: 5 },
    });
  });

  it("recognises your row by its store id", () => {
    const entries = [entry(1, { storeAppId: VIEWER.storeAppId })];

    expect(serpSummary(snapshot(entries), VIEWER).position).toMatchObject({
      kind: "listed",
      position: 1,
      moved: { movement: "none", delta: null, previous: null },
    });
  });

  it("names a checked position deeper than the list on the newest day", () => {
    expect(
      serpSummary(
        snapshot(listOf(50)),
        VIEWER,
        keyword({ latestPosition: 73, latestDepth: 200 }),
      ).position,
    ).toEqual({ kind: "deeper", position: 73, listed: 50 });
  });

  it("says the check found you nowhere within its depth", () => {
    expect(
      serpSummary(
        snapshot(listOf(50)),
        VIEWER,
        keyword({ latestPosition: null, latestDepth: 200 }),
      ).position,
    ).toEqual({ kind: "notFound", depth: 200 });
  });

  it("says the store lists no apps when the newest check listed none", () => {
    expect(
      serpSummary(
        snapshot(listOf(50)),
        VIEWER,
        keyword({
          latestPosition: null,
          latestDepth: 200,
          latestResultCount: 0,
          latestCheckedOn: NEWEST,
        }),
      ).position,
    ).toEqual({ kind: "noApps" });
  });

  it("claims no position when a newer check captured nothing", () => {
    const newerCheck = keyword({
      latestPosition: null,
      latestDepth: 200,
      latestResultCount: 0,
      latestCheckedOn: "2026-11-02",
    });

    expect(
      serpSummary(snapshot(listOf(50)), VIEWER, newerCheck).position,
    ).toEqual({ kind: "absent" });
    expect(
      serpSummary(snapshot(listOf(10), OLDER), VIEWER, newerCheck).position,
    ).toEqual({ kind: "absent" });
  });

  it("keeps the depth bound for a row written before the count existed", () => {
    expect(
      serpSummary(
        snapshot(listOf(50)),
        VIEWER,
        keyword({
          latestPosition: null,
          latestDepth: 200,
          latestResultCount: null,
        }),
      ).position,
    ).toEqual({ kind: "notFound", depth: 200 });
  });

  it("claims no position on an older day or without the keyword row", () => {
    const deeper = keyword({ latestPosition: 73, latestDepth: 200 });

    expect(
      serpSummary(snapshot(listOf(10), OLDER), VIEWER, deeper).position,
    ).toEqual({ kind: "absent" });
    expect(serpSummary(snapshot(listOf(10)), VIEWER).position).toEqual({
      kind: "absent",
    });
    expect(
      serpSummary(
        snapshot(listOf(10)),
        VIEWER,
        keyword({ latestPosition: null, latestDepth: null }),
      ).position,
    ).toEqual({ kind: "absent" });
  });
});

describe("serpSummary newer no apps", () => {
  const LATER = "2026-11-02";
  const yoursAt12 = () => {
    const entries = listOf(20);
    entries[11] = entry(12, { appId: "app-1" });
    return entries;
  };
  const checked = (latestCheckedOn: string, latestResultCount: number) =>
    keyword({
      latestPosition: null,
      latestDepth: 200,
      latestResultCount,
      latestCheckedOn,
    });

  it("names the day a newer check listed no apps", () => {
    expect(
      serpSummary(snapshot(yoursAt12()), VIEWER, checked(LATER, 0)).newerNoApps,
    ).toBe(LATER);
  });

  it("says nothing when the newer check listed apps", () => {
    expect(
      serpSummary(snapshot(yoursAt12()), VIEWER, checked(LATER, 183))
        .newerNoApps,
    ).toBeNull();
  });

  it("says nothing when the shown day is the latest check", () => {
    expect(
      serpSummary(snapshot(yoursAt12()), VIEWER, checked(NEWEST, 0))
        .newerNoApps,
    ).toBeNull();
  });

  it("says nothing on an older day the viewer picked", () => {
    expect(
      serpSummary(snapshot(yoursAt12(), OLDER), VIEWER, checked(LATER, 0))
        .newerNoApps,
    ).toBeNull();
  });

  it("says nothing without a captured day or a keyword", () => {
    expect(
      serpSummary(
        { ...snapshot([]), date: null, dates: [] },
        VIEWER,
        checked(LATER, 0),
      ).newerNoApps,
    ).toBeNull();
    expect(serpSummary(snapshot(yoursAt12()), VIEWER).newerNoApps).toBeNull();
  });
});

describe("serpSummary placements", () => {
  it("counts where the top 10 put the keyword", () => {
    const placements = [
      "title",
      "both",
      "subtitle",
      "split",
      "none",
      undefined,
      "title",
      undefined,
      "title",
      "none",
      "title",
    ] as const;
    const entries = placements.map((placement, index) =>
      entry(index + 1, {
        titleMatch: "none",
        ...(placement ? { placement } : {}),
        ...(index < 5 ? { subtitle: index === 4 ? null : "Subtitle" } : {}),
      }),
    );

    expect(serpSummary(snapshot(entries), VIEWER).placements).toEqual({
      inTitle: 4,
      of: 10,
      inSecond: 2,
      secondKnown: 5,
    });
  });

  it("counts the short descriptions on Google Play", () => {
    const listed = { shortDescription: "Plan your day" };
    const overlays: Partial<SerpEntryItem>[] = [
      { placement: "title" },
      { placement: "title" },
      { placement: "subtitle", ...listed },
      { placement: "both", ...listed },
      { placement: "none", ...listed },
      {},
    ];
    const entries = overlays.map((over, index) =>
      entry(index + 1, { titleMatch: "none", ...over }),
    );

    expect(
      serpSummary(snapshot(entries), { ...VIEWER, store: "GOOGLE_PLAY" })
        .placements,
    ).toEqual({ inTitle: 3, of: 6, inSecond: 2, secondKnown: 3 });
  });

  it("does not count the other store's field", () => {
    const appStore = listOf(3).map((row) => ({
      ...row,
      titleMatch: "none" as const,
      shortDescription: "Plan your day",
    }));
    const play = listOf(3).map((row) => ({
      ...row,
      titleMatch: "none" as const,
      subtitle: "Plan your day",
    }));

    expect(
      serpSummary(snapshot(appStore), VIEWER).placements?.secondKnown,
    ).toBe(0);
    expect(
      serpSummary(snapshot(play), { ...VIEWER, store: "GOOGLE_PLAY" })
        .placements?.secondKnown,
    ).toBe(0);
  });

  it("reports nothing when no entry was judged", () => {
    expect(serpSummary(snapshot(listOf(10)), VIEWER).placements).toBeNull();
  });
});

describe("serpSummary ratings", () => {
  it("answers the lower middle rating count of the top 10 that report one", () => {
    const counts = [100, 24000, 900, null, 300];
    const entries = counts.map((ratingCount, index) =>
      entry(index + 1, { ratingCount }),
    );

    expect(serpSummary(snapshot(entries), VIEWER).ratings).toEqual({
      kind: "median",
      value: 300,
    });
    expect(serpSummary(snapshot(entries.slice(0, 3)), VIEWER).ratings).toEqual({
      kind: "median",
      value: 900,
    });
  });

  it("leaves rows below the top 10 out of the median", () => {
    const entries = [
      entry(1, { ratingCount: 10 }),
      entry(11, { ratingCount: 99999 }),
      entry(12, { ratingCount: 99999 }),
    ];

    expect(serpSummary(snapshot(entries), VIEWER).ratings).toEqual({
      kind: "median",
      value: 10,
    });
  });

  it("averages the ratings when no count is reported", () => {
    const entries = [
      entry(1, { ratingAvg: 4.5 }),
      entry(2, { ratingAvg: 4.6 }),
      entry(3),
    ];

    const ratings = serpSummary(snapshot(entries), VIEWER).ratings;
    expect(ratings.kind).toBe("average");
    expect(ratings.kind === "average" && ratings.value).toBeCloseTo(4.55);
  });

  it("answers none without a count or a rating", () => {
    expect(serpSummary(snapshot(listOf(3)), VIEWER).ratings).toEqual({
      kind: "none",
    });
  });
});

describe("KEYWORD_IN_TIPS", () => {
  it("names both sources of Google Play short descriptions", () => {
    expect(KEYWORD_IN_TIPS.GOOGLE_PLAY).toContain("captured listings");
    expect(KEYWORD_IN_TIPS.GOOGLE_PLAY).toContain("the last 16 days");
    expect(KEYWORD_IN_TIPS.GOOGLE_PLAY).not.toContain(
      "only for your apps and competitors",
    );
  });

  it("says subtitles come only from your captured listings", () => {
    expect(KEYWORD_IN_TIPS.APP_STORE).toContain(
      "AsoBeast knows subtitles only for your apps and competitors, from their captured listings",
    );
  });
});
