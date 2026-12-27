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
    <KeywordTable title="Keywords" list={{ shown: [keyword], total: 1 }} />,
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

  it("says nothing of a past position when there is none to name", () => {
    expect(render({})).not.toContain("was #");
    expect(render({ latestPosition: 8, lastRankedPosition: 8 })).not.toContain(
      "was #",
    );
  });
});
