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
const PRIVATE_MOVES = "are private, so none is listed here";
const UNKNOWN_COLLECTION = "Could not check whether every keyword is collected";

const JULY_10 = Date.parse("2026-07-10T09:00:00Z");
const OLD_MARKET = "The last keyword check here finished on Jul 7,";

const keyword = (keywordId: string, source: string, latestCheckedOn?: string) =>
  ({
    keywordId,
    text: `phrase ${keywordId}`,
    source,
    active: true,
    latestPosition: 8,
    latestDepth: 200,
    positionDelta7d: 4,
    latestCheckedOn,
  }) as Partial<TrackedKeywordItem> as TrackedKeywordItem;

const mover = (keywordId: string): KeywordMover => ({
  keywordId,
  text: `phrase ${keywordId}`,
  from: 12,
  fromDepth: 200,
  to: 8,
  toDepth: 200,
});

const tracked = (open?: string, secret?: string) => [
  keyword("open", "MANUAL", open),
  keyword("secret", "KEYWORD_FIELD", secret),
];

async function render(
  movers: KeywordMover[],
  { firstRunFails = false, keywords = tracked() } = {},
) {
  const client = new QueryClient();
  const reads = reportReads({ id: "app-1", country: "us" }, DAY);
  client.setQueryData(reads.keywords.queryKey, keywords, {
    updatedAt: JULY_10,
  });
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
      queryKey: reads.progress.queryKey,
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
    expect(await render([mover("open")], { firstRunFails: true })).toContain(
      UNKNOWN_COLLECTION,
    );
    expect(await render([mover("open")])).not.toContain(UNKNOWN_COLLECTION);
  });

  it("says above every figure when no keyword has a current check", async () => {
    const markup = await render([mover("open")], {
      keywords: tracked("2026-07-05", "2026-07-07"),
    });

    expect(markup.split(OLD_MARKET)).toHaveLength(2);
    expect(markup.indexOf(OLD_MARKET)).toBeLessThan(
      markup.indexOf("Search visibility"),
    );
  });

  it("says nothing of the market while one keyword has a current check", async () => {
    const markup = await render([mover("open")], {
      keywords: tracked("2026-07-07", "2026-07-09"),
    });

    expect(markup).not.toContain("The last keyword check here");
    expect(markup).toContain(">last checked Jul 7<");
  });
});
