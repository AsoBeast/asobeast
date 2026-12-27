import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type {
  AppSummary,
  KeywordMover,
  TrackedKeywordItem,
  VisibilityHistory,
} from "@asobeast/shared";
import { reportReads } from "./report-reads";
import { ReportKeywords } from "./ReportKeywords";

const DAY = "2026-03-31";
const PRIVATE_MOVES = "come from your private keyword field";
const UNKNOWN_COLLECTION = "Could not check whether every keyword is collected";

const keyword = (keywordId: string, source: string) =>
  ({
    keywordId,
    text: `phrase ${keywordId}`,
    source,
    active: true,
    latestPosition: 8,
    latestDepth: 200,
    positionDelta7d: 4,
  }) as Partial<TrackedKeywordItem> as TrackedKeywordItem;

const mover = (keywordId: string): KeywordMover => ({
  keywordId,
  text: `phrase ${keywordId}`,
  from: 12,
  fromDepth: 200,
  to: 8,
  toDepth: 200,
});

async function render(movers: KeywordMover[], firstRunFails = false) {
  const client = new QueryClient();
  const reads = reportReads({ id: "app-1", country: "us" }, DAY);
  client.setQueryData(reads.keywords.queryKey, [
    keyword("open", "MANUAL"),
    keyword("secret", "KEYWORD_FIELD"),
  ]);
  client.setQueryData(reads.summary.queryKey, {
    movers: { up: movers, down: [] },
    rankDistribution: {
      top1: 0,
      top3: 0,
      top10: 2,
      top50: 0,
      beyond: 0,
      unranked: 0,
    },
  } as Partial<AppSummary> as AppSummary);
  client.setQueryData(reads.visibility.queryKey, {
    points: [],
  } as Partial<VisibilityHistory> as VisibilityHistory);
  if (firstRunFails) {
    await client.prefetchQuery({
      queryKey: reads.firstRun.queryKey,
      queryFn: () => Promise.reject(new Error("down")),
      retry: false,
    });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ReportKeywords country="us" reads={reads} />
    </QueryClientProvider>,
  );
}

describe("ReportKeywords", () => {
  it("lists a climber the report may name", async () => {
    const markup = await render([mover("open"), mover("secret")]);

    expect(markup).toContain("Biggest climbers");
    expect(markup).not.toContain("phrase secret");
    expect(markup).not.toContain(PRIVATE_MOVES);
  });

  it("says why no mover is listed when every one is private", async () => {
    const markup = await render([mover("secret")]);

    expect(markup).not.toContain("Biggest climbers");
    expect(markup).toContain(PRIVATE_MOVES);
  });

  it("says that it cannot tell whether collection has finished", async () => {
    expect(await render([mover("open")], true)).toContain(UNKNOWN_COLLECTION);
    expect(await render([mover("open")])).not.toContain(UNKNOWN_COLLECTION);
  });
});
