import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TrackedKeywordItem } from "@asobeast/shared";
import { KeywordTable } from "./KeywordTable";

const render = (over: Partial<TrackedKeywordItem>) => {
  const keyword = {
    keywordId: "kw-1",
    text: "study timer",
    active: true,
    latestPosition: null,
    latestDepth: 200,
    previousPosition: null,
    lastRankedPosition: null,
    lastRankedOn: null,
    positionDelta7d: null,
    traffic: null,
    difficulty: null,
    opportunity: null,
    ...over,
  } as TrackedKeywordItem;
  return renderToStaticMarkup(
    <KeywordTable
      title="Keywords"
      list={{ shown: [keyword], total: 1 }}
      today="2026-07-10"
    />,
  );
};

describe("KeywordTable", () => {
  it("prints the position a lost keyword last held under its bound", () => {
    const markup = render({
      lastRankedPosition: 14,
      lastRankedOn: "2026-07-05",
    });

    expect(markup).toContain("&gt;200");
    expect(markup).toContain(">was #14<");
    expect(markup).toContain("Last ranked #14 on");
  });

  it("explains a search that lists no apps beside the position it lost", () => {
    const markup = render({
      latestResultCount: 0,
      lastRankedPosition: 14,
      lastRankedOn: "2026-07-05",
    });

    expect(markup).toContain('title="The store lists no apps for this search"');
    expect(markup).toContain(
      ">No apps: The store lists no apps for this search<",
    );
    expect(markup).toContain(">was #14<");
  });

  it("keeps the bound when the check did not count the apps", () => {
    const markup = render({ latestResultCount: null });

    expect(markup).toContain("Position &gt;200");
    expect(markup).not.toContain("lists no apps");
  });

  it("says nothing of a past position when there is none to name", () => {
    expect(render({})).not.toContain("was #");
    expect(render({ latestPosition: 8, lastRankedPosition: 8 })).not.toContain(
      "was #",
    );
  });

  it("names the day of an older check beside its position and 7 day change", () => {
    const markup = render({
      latestPosition: 8,
      latestCheckedOn: "2026-07-07",
      positionDelta7d: -3,
    });

    expect(markup).toContain("Position 8");
    expect(markup).toContain(">last checked Jul 7<");
    expect(markup).toContain("up 3 in 7 days");
  });

  it("names the day after the position a lost keyword last held", () => {
    const markup = render({
      lastRankedPosition: 14,
      lastRankedOn: "2026-07-05",
      latestCheckedOn: "2026-07-07",
    });

    expect(markup).toMatch(/&gt;200.*>was #14<.*>last checked Jul 7</);
  });

  it("names the day under a search that listed no apps", () => {
    const markup = render({
      latestResultCount: 0,
      latestCheckedOn: "2026-07-07",
    });

    expect(markup).toMatch(/>No apps<.*>last checked Jul 7</);
  });

  it("names no day for a current, paused, never checked or undated row", () => {
    const rows: Partial<TrackedKeywordItem>[] = [
      { latestPosition: 8, latestCheckedOn: "2026-07-10" },
      { latestPosition: 8, latestCheckedOn: "2026-07-09" },
      { latestPosition: 8, latestCheckedOn: "2026-07-07", active: false },
      { latestDepth: null, latestCheckedOn: null },
      { latestPosition: 8 },
    ];

    for (const row of rows) {
      expect(render(row)).not.toContain("last checked");
    }
  });
});
