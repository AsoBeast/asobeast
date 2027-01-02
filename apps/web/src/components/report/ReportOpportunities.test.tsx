import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type {
  CompetitorAnalysis,
  CompetitorGapKeyword,
  TrackedKeywordItem,
} from "@asobeast/shared";
import { reportReads } from "./report-reads";
import { ReportOpportunities } from "./ReportOpportunities";

const winnable: CompetitorGapKeyword = {
  keywordId: "kw-1",
  text: "study timer",
  volume: 40,
  difficulty: 30,
  opportunity: 60,
  yourPosition: null,
  bestCompetitorPosition: 5,
  bestCompetitorId: "rival",
  gap: null,
  country: "us",
};

const analysis = {
  metadataComparison: [],
  gaps: {
    theyRankYouDont: [],
    youRankTheyDont: [],
    outranked: [],
    keywordGaps: [winnable],
    winnable: [winnable],
    threats: [],
    lead: [],
  },
} as Partial<CompetitorAnalysis> as CompetitorAnalysis;

const keyword = {
  keywordId: "kw-1",
  text: "study timer",
  active: true,
  latestPosition: 8,
  latestDepth: 200,
} as Partial<TrackedKeywordItem> as TrackedKeywordItem;

const JULY_10 = Date.parse("2026-07-10T09:00:00Z");
const JULY_11 = Date.parse("2026-07-11T09:00:00Z");

function render(
  keywords: TrackedKeywordItem[],
  { updatedAt = JULY_10, gap = winnable } = {},
) {
  const client = new QueryClient();
  const reads = reportReads({ id: "app-1", country: "us" }, "2026-03-31");
  client.setQueryData(reads.keywords.queryKey, keywords, { updatedAt });
  client.setQueryData(reads.analysis.queryKey, {
    ...analysis,
    gaps: { ...analysis.gaps, winnable: [gap] },
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ReportOpportunities country="us" reads={reads} />
    </QueryClientProvider>,
  );
}

describe("ReportOpportunities", () => {
  it("reads a position with the depth of the same check", () => {
    const markup = render([keyword]);

    expect(markup).toContain("Position 8,");
    expect(markup).not.toContain("&gt;200");
  });

  it("says where a keyword that left the results last ranked", () => {
    const markup = render([
      { ...keyword, latestPosition: null, lastRankedPosition: 14 },
    ]);

    expect(markup).toContain("&gt;200");
    expect(markup).toContain(">was #14<");
  });

  it("names the day of an older check under your position", () => {
    const markup = render([{ ...keyword, latestCheckedOn: "2026-07-07" }]);

    expect(markup).toMatch(/Position 8,.*>last checked Jul 7</);
  });

  it("names the day the gap carries when the list misses its keyword", () => {
    const markup = render(
      [{ ...keyword, keywordId: "kw-2", latestCheckedOn: "2026-07-10" }],
      { gap: { ...winnable, yourPosition: 12, lastCheckedOn: "2026-07-07" } },
    );

    expect(markup).toMatch(/Position 12,.*>last checked Jul 7</);
  });

  it("names the day of a keyword the listing misses", () => {
    const markup = render([
      {
        ...keyword,
        keywordId: "kw-2",
        uncovered: true,
        latestCheckedOn: "2026-07-07",
      },
    ]);

    expect(markup).toMatch(
      /Not in your listing yet.*>last checked Jul 7<.*Winnable now/,
    );
  });

  it("counts days to the day the positions were read", () => {
    const checked = [{ ...keyword, latestCheckedOn: "2026-07-09" }];

    expect(render(checked)).not.toContain("last checked");
    expect(render(checked, { updatedAt: JULY_11 })).toContain(
      ">last checked Jul 9<",
    );
  });
});
