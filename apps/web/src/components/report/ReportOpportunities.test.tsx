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

function render(keywords: TrackedKeywordItem[]) {
  const client = new QueryClient();
  const reads = reportReads({ id: "app-1", country: "us" }, "2026-03-31");
  client.setQueryData(reads.keywords.queryKey, keywords);
  client.setQueryData(reads.analysis.queryKey, analysis);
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
});
