import { cookies } from "next/headers";
import {
  dehydrate,
  HydrationBoundary,
  type QueryClient,
} from "@tanstack/react-query";
import type { AppDetail } from "@asobeast/shared";
import { TOP_ACTION_LIMIT } from "@/lib/action-filters";
import { OVERVIEW_SECTION } from "@/components/overview/overview-sections";
import { KNOWN_SECTIONS } from "@/components/layout/known-sections";
import { RATING_CHANGE_RANGE } from "@/components/overview/rating-trend";
import {
  COLLAPSED_COOKIE_NAME,
  parseCollapsed,
} from "@/lib/collapsed-sections";
import { getQueryClient } from "@/lib/get-query-client";
import {
  actionsOptions,
  actionSummaryFor,
  appDetailOptions,
  appListingOptions,
  appSummaryOptions,
  categoryRanksOptions,
  competitorsSinceYesterdayOptions,
  firstRunOptions,
  funnelOptions,
  listingMarketsOptions,
  peerComparisonOptions,
  rankDistributionHistoryOptions,
  ratingsHistoryOptions,
  screenshotsOptions,
  storeConnectionsOptions,
  visibilityOptions,
} from "@/lib/queries";
import { FUNNEL_SERIES_DAYS } from "@/lib/funnel";
import { keywordScope, queryMarket, resolveMarket } from "@/lib/market";
import { presetToRange } from "@/lib/ranges";
import {
  marketParser,
  rangeParser,
  showsPeers,
  top10ViewParser,
  visibilityRangeParser,
  visibilityViewParser,
  type VisibilityView,
} from "@/lib/search-params";
import { OverviewPage } from "@/components/overview/OverviewPage";

interface ChartScope {
  id: string;
  range: ReturnType<typeof presetToRange>;
  country: string | undefined;
}

const CHART_PREFETCH: Record<
  VisibilityView,
  (client: QueryClient, scope: ChartScope) => Promise<void>
> = {
  visibility: (client, { id, range, country }) =>
    client.prefetchQuery(visibilityOptions(id, range, country)),
  share: (client, { id, range, country }) =>
    client.prefetchQuery(visibilityOptions(id, range, country, "competitors")),
  top10: (client, { id, range, country }) =>
    client.prefetchQuery(rankDistributionHistoryOptions(id, range, country)),
  rating: (client, { id, range }) =>
    client.prefetchQuery(ratingsHistoryOptions(id, range)),
};

function prefetchPeers(
  client: QueryClient,
  chart: Omit<ChartScope, "country">,
  scope: Promise<string | undefined>,
  app: AppDetail,
): void {
  void scope.then((country) =>
    app.isCompetitor
      ? CHART_PREFETCH.top10(client, { ...chart, country })
      : client.prefetchQuery(
          peerComparisonOptions(chart.id, chart.range, country ?? app.country),
        ),
  );
}

export default async function AppOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    categoryRange?: string | string[];
    market?: string | string[];
    range?: string | string[];
    top10?: string | string[];
    visView?: string | string[];
  }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const categoryRange = rangeParser.parseServerSide(sp.categoryRange);
  const chart = {
    id,
    range: presetToRange(visibilityRangeParser.parseServerSide(sp.range)),
  };
  const view = visibilityViewParser.parseServerSide(sp.visView);
  const peersAsked = showsPeers(
    view,
    top10ViewParser.parseServerSide(sp.top10),
  );
  const collapsed = parseCollapsed(
    (await cookies()).get(COLLAPSED_COOKIE_NAME)?.value,
    KNOWN_SECTIONS,
  );

  const queryClient = getQueryClient();
  void queryClient.prefetchQuery(
    categoryRanksOptions(id, presetToRange(categoryRange)),
  );
  void queryClient.prefetchQuery(actionSummaryFor(id));
  void queryClient.prefetchQuery(
    actionsOptions({ status: ["OPEN"], limit: TOP_ACTION_LIMIT }, id),
  );
  const ratingChange = queryClient.prefetchQuery(
    ratingsHistoryOptions(id, presetToRange(RATING_CHANGE_RANGE)),
  );
  const firstRun = queryClient.prefetchQuery(firstRunOptions(id));
  const requested = marketParser.parseServerSide(sp.market);
  const listingMarkets = queryClient
    .fetchQuery(listingMarketsOptions(id))
    .catch(() => []);
  const scope = requested
    ? listingMarkets.then((markets) => keywordScope(requested, markets))
    : Promise.resolve(undefined);
  void scope.then((country) => {
    void queryClient.prefetchQuery(appSummaryOptions(id, country));
    if (country) void queryClient.prefetchQuery(appSummaryOptions(id));
    if (!peersAsked)
      void CHART_PREFETCH[view](queryClient, { ...chart, country });
  });
  const [app, markets] = await Promise.all([
    queryClient.fetchQuery(appDetailOptions(id)),
    listingMarkets,
    queryClient.prefetchQuery(storeConnectionsOptions),
  ]);
  if (peersAsked) prefetchPeers(queryClient, chart, scope, app);
  const funnel = !app.isCompetitor;
  const competitorMoves = app.isCompetitor
    ? null
    : queryClient.prefetchQuery(competitorsSinceYesterdayOptions(id));
  if (funnel) {
    void scope.then((country) =>
      queryClient.prefetchQuery(funnelOptions(id, FUNNEL_SERIES_DAYS, country)),
    );
  }
  const market = resolveMarket(requested, markets, app.country);
  const listingMarket = queryMarket(market, app.country);
  const storePreview =
    !app.isCompetitor && !collapsed.has(OVERVIEW_SECTION.storePreview);
  await Promise.all([
    queryClient.prefetchQuery(appListingOptions(id, listingMarket)),
    storePreview
      ? queryClient.prefetchQuery(screenshotsOptions(id, listingMarket))
      : null,
  ]);
  await Promise.all([firstRun, ratingChange, competitorMoves]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <OverviewPage app={app} collapsed={collapsed} />
    </HydrationBoundary>
  );
}
