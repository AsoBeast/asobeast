import type {
  AuthUser,
  ChangeTimelineFilter,
  AdminConversionWindow,
  KeywordInspection,
  KeywordInspectionList,
  AlertChannel,
  AlertFeedEvent,
  ChartFollowItem,
  ChartPage,
  AppAuditResult,
  CoveragePreviewRequest,
  AppLocalizationsResult,
  AppStoreLocalization,
  EmailAlertItem,
  FirstRunStatus,
  KeywordFieldQuery,
  KeywordImportRequest,
  KeywordSuggestionStrategy,
  ReviewItem,
  ReviewList,
  ReviewReplyItem,
  ReviewTranslation,
  Store,
  VisibilityComparison,
  WebhookItem,
  WorkspaceReviewQuery,
  PortfolioHistoryDays,
  PortfolioHistoryScope,
} from "@asobeast/shared";
import { isStoreSuggestionStrategy, QUERY_BOUNDS } from "@asobeast/shared";
import {
  hashKey,
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  skipToken,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import {
  getAnnotations,
  getFunnel,
  getFunnelSpikes,
  getStoreConnections,
  getChart,
  listChartFollows,
  getKeywordInspection,
  listKeywordInspections,
  getAction,
  getActionActivity,
  getAdminAiSettings,
  getAdminApps,
  getAdminConversion,
  getAdminDepartures,
  getAdminOverview,
  getAdminUsers,
  getCapacityReport,
  getProxyPool,
  getSupportWorkspace,
  getSupportWorkspaces,
  getActionAiStatus,
  getActions,
  getActionSummary,
  getAlertDeliveryStatus,
  getAlertEvents,
  getAppActions,
  getAppScreenshots,
  getAlertsConfig,
  getApiTokens,
  getApp,
  getAppFolders,
  getApps,
  getAudit,
  getAuditHistory,
  getAccountPlan,
  getAuthMe,
  getAuthStatus,
  getWorkspaceDeletion,
  getWorkspaceTeam,
  getBillingCatalog,
  getBudget,
  getCategoryRanks,
  getChangeImpact,
  getChanges,
  getEmailAlerts,
  getComparison,
  getCompetitorAnalysis,
  getKeywordBreakdown,
  getKeywordDifficulty,
  getCompetitorDiscovery,
  getCompetitorSuggestions,
  getCompetitors,
  getShelfPresence,
  getCompetitorsSinceYesterday,
  getFirstRun,
  getAppRunStatus,
  getHealth,
  getKeywordCountries,
  previewKeywordImport,
  getAppLocalizations,
  getKeywordField,
  getKeywords,
  getKeywordDiscoveries,
  getMarketKeywordFields,
  getListingMarkets,
  getMarketAvailability,
  getAppSetup,
  getMarketSuggestions,
  searchStore,
  getListingTargets,
  getMetadataAudit,
  previewListingCoverage,
  getPortfolio,
  getPortfolioHistory,
  getPortfolioInsights,
  getPeerComparison,
  getRankDistributionHistory,
  getRankings,
  getRankingsComparison,
  getRatingsHistogram,
  getRatingsHistory,
  getRecentChanges,
  getReplyTemplates,
  getRunStatus,
  getDailyRuns,
  getStoreHealth,
  getAiStatus,
  getAppReplyStats,
  getReviewReplyGuidelines,
  getReviews,
  getReviewThemes,
  getSerp,
  getSerpMovers,
  getWebHealth,
  getSpiderStatus,
  getSuggestions,
  getSummary,
  getVisibilityHistory,
  getWebhooks,
  getWorkspaceChecklist,
  getWorkspaceReplyStats,
  getWorkspaceReviews,
  type ActionActivityScope,
  type ActionFilters,
  type ActionSummaryScope,
  type ChartPageQuery,
  type RangeParams,
  type RankingParams,
  type ReviewFilters,
  type ReviewThemeFilters,
} from "./api";
import { rangeStart, type RatingsRange } from "./ranges";
import {
  markedReply,
  withChangedReply,
  withReviewReply,
  withReviewRow,
} from "./review-reply-cache";
import {
  queuedReviews,
  withQueuedReview,
  type ReviewQueuePages,
} from "./review-queue-cache";
import { keepLoadedPages, readBetweenSaves } from "./review-queue-reads";
import { runProgressInterval } from "./run-progress";
import { keywordsPollInterval } from "./keyword-checks";
import {
  inspectionListPollInterval,
  inspectionPollInterval,
} from "./keyword-inspection-polling";
import { keywordDiscoveriesPollInterval } from "./keyword-discoveries";
import { localizationsPollInterval } from "./app-localizations";
import { confirmEmailPollInterval } from "./confirm-email-polling";
import {
  hasPendingScreenshots,
  SCREENSHOT_POLL_MS,
} from "./screenshot-captions";
import { busyRetry } from "@/lib/query-retry";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const marketKey = (country?: string): string[] => (country ? [country] : []);

export const appKeys = {
  all: ["apps"] as const,
  detail: (id: string) => [...appKeys.all, id] as const,
  summary: (id: string, country?: string) =>
    [...appKeys.detail(id), "summary", ...marketKey(country)] as const,
  funnelRoot: (id: string) => [...appKeys.detail(id), "funnel"] as const,
  funnel: (id: string, days: number, country?: string) =>
    [...appKeys.funnelRoot(id), days, ...marketKey(country)] as const,
  funnelSpikes: (id: string, days: number, country?: string) =>
    [...appKeys.funnelRoot(id), "spikes", days, ...marketKey(country)] as const,
  keywordsRoot: (id: string) => [...appKeys.detail(id), "keywords"] as const,
  compareRoot: (id: string) => [...appKeys.detail(id), "compare"] as const,
  competitorAnalysis: (id: string) =>
    [...appKeys.compareRoot(id), "analysis"] as const,
  keywords: (id: string, country?: string) =>
    [...appKeys.detail(id), "keywords", { country }] as const,
  keywordCountries: (id: string) =>
    [...appKeys.detail(id), "keyword-countries"] as const,
  keywordDiscoveriesRoot: (id: string) =>
    [...appKeys.detail(id), "keyword-discoveries"] as const,
  keywordDiscoveries: (id: string, country?: string) =>
    [...appKeys.keywordDiscoveriesRoot(id), { country }] as const,
  importPreviewRoot: (id: string) =>
    [...appKeys.detail(id), "keyword-import-preview"] as const,
  importPreview: (id: string, request: KeywordImportRequest | null) =>
    [...appKeys.importPreviewRoot(id), request] as const,
  keywordFieldRoot: (id: string) =>
    [...appKeys.detail(id), "keyword-field"] as const,
  keywordField: (id: string, query: KeywordFieldQuery = {}) =>
    [...appKeys.keywordFieldRoot(id), query] as const,
  localizations: (id: string) =>
    [...appKeys.detail(id), "localizations"] as const,
  marketKeywordFieldsRoot: (id: string) =>
    [...appKeys.detail(id), "market-keyword-fields"] as const,
  marketKeywordFields: (id: string, country: string) =>
    [...appKeys.marketKeywordFieldsRoot(id), { country }] as const,
  suggestionsRoot: (id: string) => ["suggestions", id] as const,
  suggestions: (
    id: string,
    strategy: KeywordSuggestionStrategy,
    country?: string,
  ) => [...appKeys.suggestionsRoot(id), strategy, { country }] as const,
  spider: (id: string, term: string, country?: string) =>
    [...appKeys.detail(id), "spider", { term, country }] as const,
  compare: (id: string, onlyGaps: boolean) =>
    [...appKeys.detail(id), "compare", { onlyGaps }] as const,
  keywordBreakdown: (id: string, keywordId: string) =>
    [...appKeys.compareRoot(id), "breakdown", keywordId] as const,
  rankingsRoot: (id: string) => [...appKeys.detail(id), "rankings"] as const,
  rankings: (id: string, params: RankingParams) =>
    [...appKeys.rankingsRoot(id), params] as const,
  serpMoversRoot: (id: string) =>
    [...appKeys.detail(id), "serp-movers"] as const,
  serpMovers: (id: string, days: number, country: string | null) =>
    [...appKeys.detail(id), "serp-movers", { days, country }] as const,
  categoryRanks: (id: string, params: RangeParams) =>
    [...appKeys.detail(id), "category-ranks", params] as const,
  audit: (id: string) => [...appKeys.detail(id), "audit"] as const,
  auditHistory: (id: string, params: RangeParams) =>
    [...appKeys.detail(id), "audit-history", params] as const,
  visibility: (
    id: string,
    params: RangeParams,
    country?: string,
    compare?: VisibilityComparison,
  ) =>
    [
      ...appKeys.detail(id),
      "visibility",
      params,
      ...marketKey(country),
      ...(compare ? [compare] : []),
    ] as const,
  rankDistribution: (id: string, params: RangeParams, country?: string) =>
    [
      ...appKeys.detail(id),
      "rank-distribution",
      params,
      ...marketKey(country),
    ] as const,
  peerComparison: (id: string, params: RangeParams, country: string) =>
    [...appKeys.detail(id), "peer-comparison", params, country] as const,
  rankingsCompareRoot: (id: string) =>
    [...appKeys.rankingsRoot(id), "compare"] as const,
  rankingsCompare: (id: string, days: RangeParams, country?: string) =>
    [...appKeys.rankingsCompareRoot(id), days, ...marketKey(country)] as const,
  competitors: (id: string) => [...appKeys.detail(id), "competitors"] as const,
  competitorsSinceYesterday: (id: string) =>
    [...appKeys.competitors(id), "since-yesterday"] as const,
  shelfPresence: (id: string) =>
    [...appKeys.detail(id), "shelf-presence"] as const,
  discoveryRoot: (id: string) => [...appKeys.detail(id), "discovery"] as const,
  competitorSuggestions: (id: string) =>
    ["competitor-suggestions", id] as const,
  discovery: (id: string, days: number) =>
    [...appKeys.detail(id), "discovery", { days }] as const,
  changesRoot: (id: string) => [...appKeys.detail(id), "changes"] as const,
  changes: (
    id: string,
    days: number,
    market?: string,
    filter?: ChangeTimelineFilter,
  ) => [...appKeys.detail(id), "changes", { days, market, ...filter }] as const,
  annotations: (id: string) => [...appKeys.detail(id), "annotations"] as const,
  changeImpact: (id: string, days: number, country: string) =>
    [...appKeys.detail(id), "changes", "impact", { days, country }] as const,
  reviewsRoot: (id: string) => [...appKeys.detail(id), "reviews"] as const,
  reviewThemesRoot: (id: string) =>
    [...appKeys.detail(id), "review-themes"] as const,
  reviewThemes: (id: string, filters: ReviewThemeFilters) =>
    [...appKeys.reviewThemesRoot(id), filters] as const,
  replyStatsRoot: (id: string) =>
    [...appKeys.detail(id), "reply-stats"] as const,
  replyStats: (id: string, since: RatingsRange | null) =>
    [...appKeys.replyStatsRoot(id), since] as const,
  replyGuidelines: (id: string) =>
    [...appKeys.detail(id), "reply-guidelines"] as const,
  reviews: (id: string, filters: ReviewFilters) =>
    [...appKeys.detail(id), "reviews", filters] as const,
  ratingsHistory: (id: string, params: RangeParams) =>
    [...appKeys.detail(id), "ratings-history", params] as const,
  ratingsHistogram: (id: string) =>
    [...appKeys.detail(id), "ratings-histogram"] as const,
  marketAvailability: (id: string, country: string) =>
    [...appKeys.detail(id), "market-availability", { country }] as const,
  marketSuggestions: (id: string) =>
    [...appKeys.detail(id), "market-suggestions"] as const,
  firstRun: (id: string) => [...appKeys.detail(id), "first-run"] as const,
  reportProgress: (id: string) =>
    [...appKeys.detail(id), "report-progress"] as const,
  runStatus: (id: string) => [...appKeys.detail(id), "run-status"] as const,
  screenshots: (id: string, market?: string, localization?: string) =>
    [
      ...appKeys.detail(id),
      "screenshots",
      { market, ...(localization === undefined ? {} : { localization }) },
    ] as const,
  listingMarkets: (id: string) =>
    [...appKeys.detail(id), "listing-markets"] as const,
  listing: (id: string, market: string) =>
    [...appKeys.detail(id), "listing", { market }] as const,
  metadataAuditRoot: (id: string) =>
    [...appKeys.detail(id), "metadata-audit"] as const,
  metadataAudit: (id: string, market?: string, localization?: string) =>
    [
      ...appKeys.metadataAuditRoot(id),
      { market, ...(localization === undefined ? {} : { localization }) },
    ] as const,
  coveragePreviewRoot: (id: string) =>
    [...appKeys.detail(id), "coverage-preview"] as const,
  coveragePreview: (id: string, request: CoveragePreviewRequest) =>
    [...appKeys.coveragePreviewRoot(id), request] as const,
  listingTargetsRoot: (id: string) =>
    [...appKeys.detail(id), "listing-targets"] as const,
  listingTargets: (id: string, localization: AppStoreLocalization | null) =>
    [...appKeys.listingTargetsRoot(id), localization] as const,
  serpRoot: () => ["serp"] as const,
  serp: (keywordId: string, date: string | null = null) =>
    [...appKeys.serpRoot(), keywordId, date] as const,
  keywordDifficulty: (keywordId: string, scoredAt: string | null) =>
    ["keyword-difficulty", keywordId, scoredAt] as const,
};

export const setupKey = (id: string) => ["setup", id] as const;

export const portfolioKey = ["portfolio"] as const;

export const storeSearchKey = (store: Store, country: string, q: string) =>
  ["store-search", store, country, q] as const;
export const portfolioInsightsKey = [...portfolioKey, "insights"] as const;

export const portfolioHistoryKey = (
  days: PortfolioHistoryDays,
  scope: PortfolioHistoryScope = {},
) =>
  [
    ...portfolioKey,
    "history",
    days,
    { appId: scope.appId ?? null, store: scope.store ?? null },
  ] as const;

const recentChangesRoot = ["changes", "recent"] as const;

export const recentChangesKey = (limit?: number) =>
  [...recentChangesRoot, { limit }] as const;

export const webhookKeys = {
  all: ["webhooks"] as const,
};

export const emailAlertKeys = {
  all: ["email-alerts"] as const,
};

export const alertsConfigKey = ["alerts", "config"] as const;

export const alertDeliveryKey = ["alerts", "delivery"] as const;

export const deliveryKeys = {
  all: ["alert-deliveries"] as const,
  list: (channel: AlertChannel, id: string) =>
    ["alert-deliveries", channel, id] as const,
};

export interface AlertEventFilters {
  appId?: string;
  type?: AlertFeedEvent[];
}

export const alertEventKeys = {
  all: ["alert-events"] as const,
  list: (filters: AlertEventFilters) =>
    ["alert-events", "list", filters] as const,
  newest: ["alert-events", "newest"] as const,
  recent: (since: string) => ["alert-events", "recent", since] as const,
};

export type WorkspaceReviewFilters = Omit<
  WorkspaceReviewQuery,
  "cursor" | "limit" | "from"
> & { since?: RatingsRange };

export type WorkspaceReplyStatsFilters = Pick<
  WorkspaceReviewFilters,
  "appId" | "store" | "folderId" | "since"
>;

export const workspaceReviewKeys = {
  all: ["workspace-reviews"] as const,
  lists: ["workspace-reviews", "list"] as const,
  list: (filters: WorkspaceReviewFilters) =>
    [...workspaceReviewKeys.lists, filters] as const,
  anyStored: ["workspace-reviews", "any-stored"] as const,
  replyStatsRoot: ["workspace-reviews", "reply-stats"] as const,
  replyStats: (filters: WorkspaceReplyStatsFilters) =>
    [...workspaceReviewKeys.replyStatsRoot, filters] as const,
};

export function alertEventFilters(view: {
  app: string | null;
  type: readonly AlertFeedEvent[];
}): AlertEventFilters {
  return {
    ...(view.app ? { appId: view.app } : {}),
    ...(view.type.length > 0 ? { type: [...view.type].sort() } : {}),
  };
}

export const healthKey = ["health"] as const;

export const webHealthKey = ["web-health"] as const;

export const budgetKey = ["budget"] as const;

export const runStatusKey = ["run-status"] as const;

export const dailyRunsKey = (range: RangeParams) =>
  ["daily-runs", range] as const;

export const storeHealthKey = ["store-health"] as const;

export const authStatusKey = ["auth", "status"] as const;

export const authMeKey = ["auth", "me"] as const;

export const accountPlanKey = ["auth", "plan"] as const;

export const apiTokenKeys = {
  all: ["auth", "tokens"] as const,
};

export const workspaceTeamKey = ["auth", "team"] as const;

export const storeConnectionKeys = {
  all: ["store-connections"] as const,
};

export const workspaceDeletionKey = ["account", "deletion"] as const;

export const billingCatalogKey = ["billing", "catalog"] as const;

export const adminKeys = {
  all: ["admin"] as const,
  overview: () => [...adminKeys.all, "overview"] as const,
  conversion: (days: AdminConversionWindow) =>
    [...adminKeys.all, "conversion", days] as const,
  departures: () => [...adminKeys.all, "departures"] as const,
  capacity: () => [...adminKeys.all, "capacity"] as const,
  proxyPool: () => [...adminKeys.all, "proxy-pool"] as const,
  ai: () => [...adminKeys.all, "ai"] as const,
  workspaces: () => [...adminKeys.all, "workspaces"] as const,
  workspace: (workspaceId: string) =>
    [...adminKeys.workspaces(), workspaceId] as const,
  users: (workspaceId?: string) =>
    [...adminKeys.all, "users", workspaceId ?? null] as const,
  apps: (workspaceId?: string) =>
    [...adminKeys.all, "apps", workspaceId ?? null] as const,
};

const ADMIN_STALE_MS = 60 * 1000;

export const adminOverviewOptions = queryOptions({
  queryKey: adminKeys.overview(),
  queryFn: getAdminOverview,
  staleTime: ADMIN_STALE_MS,
});

export const adminConversionOptions = (days: AdminConversionWindow) =>
  queryOptions({
    queryKey: adminKeys.conversion(days),
    queryFn: () => getAdminConversion(days),
    staleTime: ADMIN_STALE_MS,
  });

export const adminDeparturesOptions = queryOptions({
  queryKey: adminKeys.departures(),
  queryFn: getAdminDepartures,
  staleTime: ADMIN_STALE_MS,
});

export const adminCapacityOptions = queryOptions({
  queryKey: adminKeys.capacity(),
  queryFn: getCapacityReport,
  staleTime: ADMIN_STALE_MS,
});

export const adminProxyPoolOptions = queryOptions({
  queryKey: adminKeys.proxyPool(),
  queryFn: getProxyPool,
  staleTime: ADMIN_STALE_MS,
});

export const adminAiSettingsOptions = queryOptions({
  queryKey: adminKeys.ai(),
  queryFn: getAdminAiSettings,
  staleTime: ADMIN_STALE_MS,
  refetchOnWindowFocus: "always",
});

export const adminWorkspacesOptions = queryOptions({
  queryKey: adminKeys.workspaces(),
  queryFn: getSupportWorkspaces,
  staleTime: ADMIN_STALE_MS,
});

export const adminWorkspaceOptions = (workspaceId: string) =>
  queryOptions({
    queryKey: adminKeys.workspace(workspaceId),
    queryFn: () => getSupportWorkspace(workspaceId),
    staleTime: ADMIN_STALE_MS,
    retry: false,
    refetchOnReconnect: false,
  });

export const adminUsersOptions = (workspaceId?: string) =>
  queryOptions({
    queryKey: adminKeys.users(workspaceId),
    queryFn: () => getAdminUsers(workspaceId),
    staleTime: ADMIN_STALE_MS,
  });

export const adminAppsOptions = (workspaceId?: string) =>
  queryOptions({
    queryKey: adminKeys.apps(workspaceId),
    queryFn: () => getAdminApps(workspaceId),
    staleTime: ADMIN_STALE_MS,
  });

export const authStatusOptions = queryOptions({
  queryKey: authStatusKey,
  queryFn: () => getAuthStatus(),
  staleTime: 60 * 1000,
});

export const authMeOptions = queryOptions({
  queryKey: authMeKey,
  queryFn: getAuthMe,
  retry: false,
  refetchOnWindowFocus: true,
});

export const confirmEmailViewerOptions = queryOptions({
  ...authMeOptions,
  enabled: true,
  staleTime: 0,
  refetchOnWindowFocus: "always",
  refetchInterval: (query) => confirmEmailPollInterval(query.state),
});

export const accountPlanOptions = queryOptions({
  queryKey: accountPlanKey,
  queryFn: getAccountPlan,
  retry: false,
  staleTime: 30 * 1000,
});

export const billingCatalogOptions = queryOptions({
  queryKey: billingCatalogKey,
  queryFn: getBillingCatalog,
  retry: false,
  staleTime: 5 * 60 * 1000,
});

export const workspaceTeamOptions = queryOptions({
  queryKey: workspaceTeamKey,
  queryFn: getWorkspaceTeam,
  retry: false,
});

export const workspaceDeletionOptions = queryOptions({
  queryKey: workspaceDeletionKey,
  queryFn: getWorkspaceDeletion,
  retry: false,
  staleTime: 60 * 1000,
});

export const apiTokensOptions = queryOptions({
  queryKey: apiTokenKeys.all,
  queryFn: getApiTokens,
});

export async function seedAuthUser(
  client: QueryClient,
  user: AuthUser,
): Promise<void> {
  await client.cancelQueries({ queryKey: authMeKey });
  client.setQueryData(authMeKey, user);
}

export async function refetchAuth(client: QueryClient): Promise<void> {
  await client.cancelQueries({ queryKey: authMeKey });
  await Promise.all([
    client.invalidateQueries({ queryKey: authStatusKey }),
    client.invalidateQueries({ queryKey: authMeKey }),
    client.invalidateQueries({ queryKey: accountPlanKey }),
  ]);
}

export function invalidateAuth(client: QueryClient): void {
  void refetchAuth(client);
}

export function refetchFailedQueries(client: QueryClient): Promise<void> {
  return client.refetchQueries({
    predicate: (query) => query.state.status === "error",
  });
}

export function invalidateWorkspaceTeamMutation(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: workspaceTeamKey });
}

export function invalidateWorkspaceDeletion(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: workspaceDeletionKey });
}

export function invalidateSupportAction(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: adminKeys.workspaces() });
  void client.invalidateQueries({ queryKey: adminKeys.overview() });
}

export const storeConnectionsOptions = queryOptions({
  queryKey: storeConnectionKeys.all,
  queryFn: getStoreConnections,
  staleTime: 30 * 1000,
});

export function invalidateStoreConnectionMutation(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: storeConnectionKeys.all });
  void client.invalidateQueries({
    predicate: (query) => query.queryKey.includes("funnel"),
  });
  invalidateWorkspaceChecklist(client);
}

export function invalidateApiTokenMutation(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: apiTokenKeys.all });
  invalidateWorkspaceChecklist(client);
}

export function invalidatePasswordChange(client: QueryClient): void {
  invalidateAuth(client);
  invalidateApiTokenMutation(client);
}

export function invalidateAiUsage(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: accountPlanKey });
}

export const portfolioOptions = queryOptions({
  queryKey: portfolioKey,
  queryFn: getPortfolio,
});

export const portfolioInsightsOptions = queryOptions({
  queryKey: portfolioInsightsKey,
  queryFn: getPortfolioInsights,
  staleTime: 60_000,
});

export function invalidateDailyRunResults(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: portfolioKey });
  void client.invalidateQueries({ queryKey: actionKeys.all });
  void client.invalidateQueries({ queryKey: alertEventKeys.all });
  void client.invalidateQueries({ queryKey: recentChangesRoot });
}

export const portfolioHistoryOptions = (
  days: PortfolioHistoryDays,
  scope: PortfolioHistoryScope = {},
) =>
  queryOptions({
    queryKey: portfolioHistoryKey(days, scope),
    queryFn: () => getPortfolioHistory(days, scope),
    staleTime: 60_000,
  });

export const chartKeys = {
  all: ["charts"] as const,
  pages: ["charts", "page"] as const,
  page: (query: ChartPageQuery) => [...chartKeys.pages, query] as const,
  follows: ["charts", "follows"] as const,
};

export const chartFollowsOptions = queryOptions({
  queryKey: chartKeys.follows,
  queryFn: listChartFollows,
  staleTime: 60_000,
});

export const chartPageOptions = (query: ChartPageQuery) =>
  queryOptions({
    queryKey: chartKeys.page(query),
    queryFn: () => getChart(query),
    staleTime: 5 * 60 * 1000,
  });

export function invalidateChartMutation(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: chartKeys.all });
}

export function forgetChartFollow(client: QueryClient, id: string): void {
  client.setQueryData<ChartFollowItem[]>(chartKeys.follows, (follows) =>
    follows?.filter((follow) => follow.id !== id),
  );
  client.setQueriesData<ChartPage>({ queryKey: chartKeys.pages }, (page) =>
    page?.followed?.id === id ? { ...page, followed: null } : page,
  );
  invalidateChartMutation(client);
}

export function seedChartCapture(client: QueryClient, page: ChartPage): void {
  const { store, country, collection, genre, device } = page.chart;
  const seeded = chartKeys.page({
    store,
    country,
    collection,
    genre,
    device,
    compare: page.compare,
  });
  client.setQueryData(seeded, page);
  void client.invalidateQueries({
    queryKey: chartKeys.all,
    predicate: (query) => query.queryHash !== hashKey(seeded),
  });
}

export const keywordInspectionKeys = {
  all: ["keyword-inspections"] as const,
  list: ["keyword-inspections", "list"] as const,
  detail: (id: string) => ["keyword-inspections", "detail", id] as const,
};

export const keywordInspectionsOptions = queryOptions({
  queryKey: keywordInspectionKeys.list,
  queryFn: () => listKeywordInspections(),
  refetchInterval: (query) => inspectionListPollInterval(query.state),
});

export const keywordInspectionOptions = (id: string) =>
  queryOptions({
    queryKey: keywordInspectionKeys.detail(id),
    queryFn: () => getKeywordInspection(id),
    refetchInterval: (query) => inspectionPollInterval(query.state),
  });

export function seedKeywordInspection(
  client: QueryClient,
  inspection: KeywordInspection,
): void {
  client.setQueryData(keywordInspectionKeys.detail(inspection.id), inspection);
  void refreshKeywordInspections(client);
}

export const refreshKeywordInspections = (client: QueryClient): Promise<void> =>
  client.invalidateQueries({ queryKey: keywordInspectionKeys.list });

export function forgetKeywordInspection(client: QueryClient, id: string): void {
  client.setQueryData<KeywordInspectionList>(
    keywordInspectionKeys.list,
    (list) => list && { items: list.items.filter((item) => item.id !== id) },
  );
  client.removeQueries({ queryKey: keywordInspectionKeys.detail(id) });
  void client.invalidateQueries({ queryKey: keywordInspectionKeys.list });
}

export const actionKeys = {
  all: ["actions"] as const,
  lists: ["actions", "list"] as const,
  list: (filters: ActionFilters, appId?: string) =>
    ["actions", "list", appId ?? null, filters] as const,
  summary: ["actions", "summary"] as const,
  scopedSummary: (scope: ActionSummaryScope) =>
    ["actions", "summary", scope] as const,
  detail: (id: string) => ["actions", "detail", id] as const,
  activity: (scope: ActionActivityScope) =>
    ["actions", "activity", scope] as const,
  aiStatus: ["actions", "ai-status"] as const,
  appRoot: (id: string) => [...appKeys.detail(id), "actions"] as const,
  readsOfApp: (id: string) =>
    [
      ["actions", "list", id],
      ["actions", "summary", { appId: id }],
      ["actions", "activity", { appId: id }],
    ] as const,
};

export const actionsOptions = (filters: ActionFilters, appId?: string) =>
  queryOptions({
    queryKey: actionKeys.list(filters, appId),
    queryFn: () =>
      appId ? getAppActions(appId, filters) : getActions(filters),
  });

export const actionSummaryFor = (appId?: string) =>
  queryOptions({
    queryKey: appId ? actionKeys.scopedSummary({ appId }) : actionKeys.summary,
    queryFn: () => getActionSummary(appId ? { appId } : {}),
  });

export const actionSummaryOptions = actionSummaryFor();

export const actionDetailOptions = (id: string) =>
  queryOptions({
    queryKey: actionKeys.detail(id),
    queryFn: () => getAction(id),
    staleTime: 30_000,
  });

export const actionActivityOptions = (scope: ActionActivityScope = {}) =>
  queryOptions({
    queryKey: actionKeys.activity(scope),
    queryFn: () => getActionActivity(scope),
    staleTime: 60_000,
  });

export const actionAiStatusOptions = queryOptions({
  queryKey: actionKeys.aiStatus,
  queryFn: getActionAiStatus,
  staleTime: 60_000,
});

export function invalidateActionMutation(
  client: QueryClient,
  appId?: string,
): void {
  void client.invalidateQueries({ queryKey: actionKeys.all });
  void client.invalidateQueries({ queryKey: portfolioInsightsKey });
  if (appId) {
    void client.invalidateQueries({ queryKey: actionKeys.appRoot(appId) });
  }
}

export const appsOptions = queryOptions({
  queryKey: appKeys.all,
  queryFn: getApps,
});

export const appFoldersKey = ["app-folders"] as const;

export const appFoldersOptions = queryOptions({
  queryKey: appFoldersKey,
  queryFn: getAppFolders,
});

export const replyTemplatesKey = ["reply-templates"] as const;

export const replyTemplatesOptions = queryOptions({
  queryKey: replyTemplatesKey,
  queryFn: getReplyTemplates,
});

export const recentChangesOptions = (limit?: number) =>
  queryOptions({
    queryKey: recentChangesKey(limit),
    queryFn: () => getRecentChanges(limit),
  });

export const appDetailOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.detail(id),
    queryFn: () => getApp(id),
  });

export const listingMarketsOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.listingMarkets(id),
    queryFn: () => getListingMarkets(id),
  });

export const appListingOptions = (id: string, market?: string) =>
  queryOptions({
    queryKey:
      market === undefined ? appKeys.detail(id) : appKeys.listing(id, market),
    queryFn: () => getApp(id, market),
  });

export const metadataAuditOptions = (
  id: string,
  market?: string,
  localization?: string,
) =>
  queryOptions({
    queryKey: appKeys.metadataAudit(id, market, localization),
    queryFn: () => getMetadataAudit(id, market, localization),
  });

export const coveragePreviewOptions = (
  id: string,
  request: CoveragePreviewRequest,
) =>
  queryOptions({
    queryKey: appKeys.coveragePreview(id, request),
    queryFn: () => previewListingCoverage(id, request),
    staleTime: 30_000,
    ...busyRetry,
    placeholderData: keepPreviousData,
  });

export const listingTargetsOptions = (
  id: string,
  localization: AppStoreLocalization | null,
) =>
  queryOptions({
    queryKey: appKeys.listingTargets(id, localization),
    queryFn:
      localization === null
        ? skipToken
        : () => getListingTargets(id, localization),
    staleTime: 30_000,
  });

export const appSummaryOptions = (id: string, country?: string) =>
  queryOptions({
    queryKey: appKeys.summary(id, country),
    queryFn: () => getSummary(id, country),
  });

export const funnelOptions = (id: string, days: number, country?: string) =>
  queryOptions({
    queryKey: appKeys.funnel(id, days, country),
    queryFn: () => getFunnel(id, days, country),
  });

export const funnelSpikesOptions = (
  id: string,
  days: number,
  country?: string,
) =>
  queryOptions({
    queryKey: appKeys.funnelSpikes(id, days, country),
    queryFn: () => getFunnelSpikes(id, days, country),
  });

export const keywordsOptions = (id: string, country?: string) =>
  queryOptions({
    queryKey: appKeys.keywords(id, country),
    queryFn: () => getKeywords(id, undefined, country),
    refetchInterval: (query) =>
      keywordsPollInterval(query.state.data, query.state.dataUpdateCount),
  });

export const keywordDiscoveriesOptions = (id: string, country?: string) =>
  queryOptions({
    queryKey: appKeys.keywordDiscoveries(id, country),
    queryFn: () => getKeywordDiscoveries(id, country),
    refetchInterval: (query) =>
      keywordDiscoveriesPollInterval(
        query.state.data,
        query.state.dataUpdateCount,
      ),
  });

export const keywordCountriesOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.keywordCountries(id),
    queryFn: () => getKeywordCountries(id),
  });

export const importPreviewRequest = ([, , , request]: ReturnType<
  typeof appKeys.importPreview
>): KeywordImportRequest | null => request;

export const keywordImportPreviewOptions = (
  id: string,
  request: KeywordImportRequest | null,
) =>
  queryOptions({
    queryKey: appKeys.importPreview(id, request),
    queryFn:
      request === null ? skipToken : () => previewKeywordImport(id, request),
    gcTime: 0,
    retry: false,
  });

export const keywordFieldOptions = (
  id: string,
  query: KeywordFieldQuery = {},
) =>
  queryOptions({
    queryKey: appKeys.keywordField(id, query),
    queryFn: () => getKeywordField(id, query),
  });

export const appLocalizationsOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.localizations(id),
    queryFn: () => getAppLocalizations(id),
    refetchInterval: (query) =>
      localizationsPollInterval(query.state.data, query.state.dataUpdateCount),
  });

export const marketKeywordFieldsOptions = (id: string, country: string) =>
  queryOptions({
    queryKey: appKeys.marketKeywordFields(id, country),
    queryFn: () => getMarketKeywordFields(id, country),
    refetchOnWindowFocus: "always",
  });

const STORE_LOOKUP_OPTIONS = { staleTime: ONE_DAY_MS, retry: false } as const;

export const suggestionsOptions = (
  id: string,
  strategy: KeywordSuggestionStrategy,
  country?: string,
) =>
  queryOptions({
    queryKey: appKeys.suggestions(id, strategy, country),
    queryFn: () => getSuggestions(id, strategy, undefined, country),
    ...(isStoreSuggestionStrategy(strategy) ? STORE_LOOKUP_OPTIONS : {}),
  });

export const pickerSuggestionsOptions = (
  id: string,
  strategy: KeywordSuggestionStrategy,
  country: string,
) =>
  queryOptions({
    ...suggestionsOptions(id, strategy, country),
    staleTime: ONE_DAY_MS,
  });

export const spiderOptions = (id: string, term: string, country?: string) =>
  queryOptions({
    queryKey: appKeys.spider(id, term, country),
    queryFn: () => getSpiderStatus(id, term, country),
    refetchInterval: (query) => (query.state.data?.complete ? false : 3000),
  });

export const comparisonOptions = (id: string, onlyGaps: boolean) =>
  queryOptions({
    queryKey: appKeys.compare(id, onlyGaps),
    queryFn: () => getComparison(id, onlyGaps),
  });

export const keywordBreakdownOptions = (id: string, keywordId: string) =>
  queryOptions({
    queryKey: appKeys.keywordBreakdown(id, keywordId),
    queryFn: () => getKeywordBreakdown(id, keywordId),
  });

export const rankingsOptions = (id: string, params: RankingParams) =>
  queryOptions({
    queryKey: appKeys.rankings(id, params),
    queryFn: () => getRankings(id, params),
  });

export const serpMoversOptions = (
  id: string,
  days: number,
  country: string | null,
) =>
  queryOptions({
    queryKey: appKeys.serpMovers(id, days, country),
    queryFn: () => getSerpMovers(id, days, country ?? undefined),
  });

export const visibilityOptions = (
  id: string,
  params: RangeParams,
  country?: string,
  compare?: VisibilityComparison,
) =>
  queryOptions({
    queryKey: appKeys.visibility(id, params, country, compare),
    queryFn: () => getVisibilityHistory(id, params, country, compare),
  });

const VISIBILITY_MARKET_AT = appKeys.visibility("", {}).length;

export const isVisibilityOfMarket = (
  key: QueryKey | undefined,
  country: string,
): boolean => key?.[VISIBILITY_MARKET_AT] === country;

export const competitorAnalysisOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.competitorAnalysis(id),
    queryFn: () => getCompetitorAnalysis(id),
  });

export const categoryRanksOptions = (id: string, params: RangeParams) =>
  queryOptions({
    queryKey: appKeys.categoryRanks(id, params),
    queryFn: () => getCategoryRanks(id, params),
  });

export const AUDIT_RUN_POLL_MS = 2_000;

export function auditRunActive(audit: AppAuditResult | undefined): boolean {
  const state = audit?.ai.run?.state;
  return state === "queued" || state === "running";
}

export const auditOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.audit(id),
    queryFn: () => getAudit(id),
    refetchInterval: (query) =>
      auditRunActive(query.state.data) ? AUDIT_RUN_POLL_MS : false,
  });

export function invalidateAudit(
  client: QueryClient,
  appId: string,
): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: appKeys.audit(appId) }),
    client.invalidateQueries({
      queryKey: [...appKeys.detail(appId), "audit-history"],
    }),
    client.invalidateQueries({ queryKey: actionKeys.appRoot(appId) }),
  ]).then(() => undefined);
}

export const auditHistoryOptions = (id: string, params: RangeParams = {}) =>
  queryOptions({
    queryKey: appKeys.auditHistory(id, params),
    queryFn: () => getAuditHistory(id, params),
  });

export const rankingsCompareOptions = (
  id: string,
  days: RangeParams,
  country?: string,
) =>
  queryOptions({
    queryKey: appKeys.rankingsCompare(id, days, country),
    queryFn: () => getRankingsComparison(id, days, country),
  });

export const rankDistributionHistoryOptions = (
  id: string,
  params: RangeParams,
  country?: string,
) =>
  queryOptions({
    queryKey: appKeys.rankDistribution(id, params, country),
    queryFn: () => getRankDistributionHistory(id, params, country),
  });

export const peerComparisonOptions = (
  id: string,
  params: RangeParams,
  country: string,
) =>
  queryOptions({
    queryKey: appKeys.peerComparison(id, params, country),
    queryFn: () => getPeerComparison(id, params, country),
  });

export const competitorsOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.competitors(id),
    queryFn: () => getCompetitors(id),
  });

export const competitorsSinceYesterdayOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.competitorsSinceYesterday(id),
    queryFn: () => getCompetitorsSinceYesterday(id),
  });

export const shelfPresenceOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.shelfPresence(id),
    queryFn: () => getShelfPresence(id),
  });

export const competitorSuggestionsOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.competitorSuggestions(id),
    queryFn: () => getCompetitorSuggestions(id),
    staleTime: ONE_DAY_MS,
    ...busyRetry,
  });

export const discoveryOptions = (id: string, days: number) =>
  queryOptions({
    queryKey: appKeys.discovery(id, days),
    queryFn: () => getCompetitorDiscovery(id, days),
  });

export const changesOptions = (
  id: string,
  days: number,
  market?: string,
  filter?: ChangeTimelineFilter,
) =>
  queryOptions({
    queryKey: appKeys.changes(id, days, market, filter),
    queryFn: () => getChanges(id, days, market, filter),
  });

const FIRST_DAY_LEAD = 1;

export const chartChangesOptions = (
  id: string,
  days: number,
  market: string | undefined,
  filter: ChangeTimelineFilter,
) => changesOptions(id, days + FIRST_DAY_LEAD, market, filter);

export const chartSpikesOptions = (
  id: string,
  days: number,
  market: string | undefined,
) => funnelSpikesOptions(id, days + FIRST_DAY_LEAD, market);

export const annotationsOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.annotations(id),
    queryFn: () => getAnnotations(id),
  });

export const screenshotsOptions = (
  id: string,
  market?: string,
  localization?: string,
) =>
  queryOptions({
    queryKey: appKeys.screenshots(id, market, localization),
    queryFn: () => getAppScreenshots(id, market, localization),
    refetchInterval: (query) =>
      hasPendingScreenshots(query.state.data) ? SCREENSHOT_POLL_MS : false,
  });

export const changeImpactOptions = (
  id: string,
  days: number,
  country: string,
) =>
  queryOptions({
    queryKey: appKeys.changeImpact(id, days, country),
    queryFn: () => getChangeImpact(id, days, country),
  });

export const reviewsOptions = (id: string, filters: ReviewFilters) =>
  queryOptions({
    queryKey: appKeys.reviews(id, filters),
    queryFn: ({ client }) =>
      readBetweenSaves(client, () => getReviews(id, filters)),
  });

export const workspaceReviewsOptions = ({
  since,
  ...filters
}: WorkspaceReviewFilters) =>
  infiniteQueryOptions({
    queryKey: workspaceReviewKeys.list({ ...filters, since }),
    queryFn: ({ client, pageParam }) =>
      readBetweenSaves(client, () =>
        getWorkspaceReviews({
          ...filters,
          from: rangeStart(since),
          cursor: pageParam,
          limit: QUERY_BOUNDS.reviewsLimit.default,
        }),
      ),
    structuralSharing: keepLoadedPages,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchOnReconnect: false,
  });

export const anyStoredReviewOptions = queryOptions({
  queryKey: workspaceReviewKeys.anyStored,
  queryFn: () => getWorkspaceReviews({ limit: 1 }),
  select: ({ reviews }) => reviews.length > 0,
});

export const reviewThemesOptions = (id: string, filters: ReviewThemeFilters) =>
  queryOptions({
    queryKey: appKeys.reviewThemes(id, filters),
    queryFn: () => getReviewThemes(id, filters),
  });

export const appReplyStatsOptions = (id: string, since: RatingsRange | null) =>
  queryOptions({
    queryKey: appKeys.replyStats(id, since),
    queryFn: ({ client }) =>
      readBetweenSaves(client, () => getAppReplyStats(id, rangeStart(since))),
  });

export const workspaceReplyStatsOptions = ({
  since,
  ...filters
}: WorkspaceReplyStatsFilters) =>
  queryOptions({
    queryKey: workspaceReviewKeys.replyStats({ ...filters, since }),
    queryFn: ({ client }) =>
      readBetweenSaves(client, () =>
        getWorkspaceReplyStats({ ...filters, from: rangeStart(since) }),
      ),
  });

export const replyGuidelinesOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.replyGuidelines(id),
    queryFn: () => getReviewReplyGuidelines(id),
  });

export const aiStatusOptions = queryOptions({
  queryKey: ["ai", "status"] as const,
  queryFn: getAiStatus,
  staleTime: 5 * 60 * 1000,
});

export const REVIEWS_EXPORT_LIMIT = QUERY_BOUNDS.reviewsLimit.max;

export const reviewsExportOptions = (
  id: string,
  filters: Omit<ReviewFilters, "limit">,
) => reviewsOptions(id, { ...filters, limit: REVIEWS_EXPORT_LIMIT });

export const ratingsHistoryOptions = (id: string, params: RangeParams) =>
  queryOptions({
    queryKey: appKeys.ratingsHistory(id, params),
    queryFn: () => getRatingsHistory(id, params),
  });

export const ratingsHistogramOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.ratingsHistogram(id),
    queryFn: () => getRatingsHistogram(id),
  });

export const marketAvailabilityOptions = (id: string, country: string) =>
  queryOptions({
    queryKey: appKeys.marketAvailability(id, country),
    queryFn: () => getMarketAvailability(id, country),
    staleTime: (query) =>
      query.state.data?.status === "unknown" ? 0 : ONE_DAY_MS,
  });

export const storeSearchOptions = (store: Store, country: string, q: string) =>
  queryOptions({
    queryKey: storeSearchKey(store, country, q),
    queryFn: () => searchStore(store, country, q),
    staleTime: ONE_DAY_MS,
    retry: false,
  });

export const marketSuggestionsOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.marketSuggestions(id),
    queryFn: () => getMarketSuggestions(id),
    staleTime: ONE_DAY_MS,
  });

export const setupOptions = (id: string) =>
  queryOptions({
    queryKey: setupKey(id),
    queryFn: () => getAppSetup(id),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

export const workspaceChecklistKey = ["workspace-checklist"] as const;

export const workspaceChecklistOptions = queryOptions({
  queryKey: workspaceChecklistKey,
  queryFn: getWorkspaceChecklist,
  staleTime: 60 * 1000,
  retry: false,
  refetchOnWindowFocus: true,
});

export function invalidateWorkspaceChecklist(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: workspaceChecklistKey });
}

export const serpOptions = (keywordId: string, date: string | null = null) =>
  queryOptions({
    queryKey: appKeys.serp(keywordId, date),
    queryFn: () => getSerp(keywordId, date ?? undefined),
  });

export const keywordDifficultyOptions = (
  keywordId: string,
  scoredAt: string | null,
) =>
  queryOptions({
    queryKey: appKeys.keywordDifficulty(keywordId, scoredAt),
    queryFn: () => getKeywordDifficulty(keywordId),
  });

export const webhooksOptions = queryOptions({
  queryKey: webhookKeys.all,
  queryFn: getWebhooks,
});

export const emailAlertsOptions = queryOptions({
  queryKey: emailAlertKeys.all,
  queryFn: getEmailAlerts,
});

export const alertsConfigOptions = queryOptions({
  queryKey: alertsConfigKey,
  queryFn: getAlertsConfig,
});

export const alertDeliveryOptions = queryOptions({
  queryKey: alertDeliveryKey,
  queryFn: getAlertDeliveryStatus,
});

const ALERT_NEWEST_POLL_MS = 5 * 60_000;

export const ALERT_EVENTS_PAGE = QUERY_BOUNDS.alertEventsLimit.default;

export const alertEventsOptions = (filters: AlertEventFilters) =>
  infiniteQueryOptions({
    queryKey: alertEventKeys.list(filters),
    queryFn: ({ pageParam }) =>
      getAlertEvents({
        ...filters,
        cursor: pageParam,
        limit: ALERT_EVENTS_PAGE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const RECENT_ALERTS = 5;

export const alertRecentOptions = (since: string) =>
  queryOptions({
    queryKey: alertEventKeys.recent(since),
    queryFn: () => getAlertEvents({ since, limit: RECENT_ALERTS }),
    staleTime: 60_000,
    retry: false,
  });

export const alertNewestOptions = queryOptions({
  queryKey: alertEventKeys.newest,
  queryFn: () => getAlertEvents({ limit: 1 }),
  staleTime: 60_000,
  refetchInterval: ALERT_NEWEST_POLL_MS,
});

export const alertNewestOnVisitOptions = queryOptions({
  ...alertNewestOptions,
  refetchOnMount: "always",
});

export const healthOptions = queryOptions({
  queryKey: healthKey,
  queryFn: getHealth,
  refetchInterval: 30_000,
  retry: false,
});

export const webHealthOptions = queryOptions({
  queryKey: webHealthKey,
  queryFn: getWebHealth,
  staleTime: Number.POSITIVE_INFINITY,
  retry: false,
});

export const budgetOptions = queryOptions({
  queryKey: budgetKey,
  queryFn: getBudget,
});

export const runStatusOptions = queryOptions({
  queryKey: runStatusKey,
  queryFn: getRunStatus,
  refetchInterval: 300_000,
});

export const dailyRunsOptions = (range: RangeParams) =>
  queryOptions({
    queryKey: dailyRunsKey(range),
    queryFn: () => getDailyRuns(range),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });

export const STORE_HEALTH_POLL_MS = 60_000;

export const storeHealthOptions = queryOptions({
  queryKey: storeHealthKey,
  queryFn: getStoreHealth,
  refetchInterval: STORE_HEALTH_POLL_MS,
});

export const FIRST_RUN_POLL_MS = 15_000;

export const collectingNow = (status: FirstRunStatus | undefined): boolean =>
  status?.stages.some(
    (stage) => !stage.complete && stage.stage !== "history",
  ) ?? false;

export const firstRunOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.firstRun(id),
    queryFn: () => getFirstRun(id),
    refetchInterval: (query) =>
      collectingNow(query.state.data) ? FIRST_RUN_POLL_MS : false,
  });

export const appRunStatusOptions = (id: string) =>
  queryOptions({
    queryKey: appKeys.runStatus(id),
    queryFn: () => getAppRunStatus(id),
    refetchInterval: (query) => runProgressInterval(query.state.data),
  });

export function invalidateKeywords(client: QueryClient, id: string): void {
  void client.invalidateQueries({ queryKey: appKeys.keywordsRoot(id) });
}

export function invalidateKeywordMutation(
  client: QueryClient,
  id: string,
): void {
  void client.invalidateQueries({ queryKey: appKeys.audit(id) });
  void client.invalidateQueries({ queryKey: appKeys.keywordsRoot(id) });
  void client.invalidateQueries({ queryKey: appKeys.keywordCountries(id) });
  void client.invalidateQueries({ queryKey: appKeys.keywordFieldRoot(id) });
  void client.invalidateQueries({ queryKey: appKeys.summary(id) });
  void client.invalidateQueries({ queryKey: appKeys.compareRoot(id) });
  void client.invalidateQueries({ queryKey: portfolioKey });
  void client.invalidateQueries({ queryKey: appKeys.localizations(id) });
  void client.invalidateQueries({
    queryKey: appKeys.marketKeywordFieldsRoot(id),
  });
  void client.invalidateQueries({ queryKey: appKeys.marketSuggestions(id) });
  void client.invalidateQueries({ queryKey: appKeys.firstRun(id) });
  void client.invalidateQueries({
    queryKey: appKeys.keywordDiscoveriesRoot(id),
  });
  void client.invalidateQueries({ queryKey: appKeys.rankingsRoot(id) });
  void client.invalidateQueries({ queryKey: appKeys.listingTargetsRoot(id) });
  void client.invalidateQueries({ queryKey: appKeys.coveragePreviewRoot(id) });
  invalidateWorkspaceChecklist(client);
}

export function invalidateKeywordDiscoveries(
  client: QueryClient,
  id: string,
): void {
  void client.invalidateQueries({
    queryKey: appKeys.keywordDiscoveriesRoot(id),
  });
  void client.invalidateQueries({ queryKey: appKeys.summary(id) });
  void client.invalidateQueries({ queryKey: portfolioKey });
}

export function invalidateMarketSeed(
  client: QueryClient,
  id: string,
): Promise<void> {
  invalidateKeywordMutation(client, id);
  return Promise.all([
    client.invalidateQueries({ queryKey: appKeys.listingMarkets(id) }),
    client.invalidateQueries({ queryKey: budgetKey }),
  ]).then(() => undefined);
}

export function invalidateKeywordFieldMutation(
  client: QueryClient,
  id: string,
): void {
  invalidateKeywordMutation(client, id);
  void client.invalidateQueries({ queryKey: appKeys.metadataAuditRoot(id) });
}

export function invalidateMetadataAudit(client: QueryClient, id: string): void {
  void client.invalidateQueries({ queryKey: appKeys.metadataAuditRoot(id) });
}

export function invalidateListingTargetsMutation(
  client: QueryClient,
  id: string,
): void {
  invalidateKeywordMutation(client, id);
  invalidateMetadataAudit(client, id);
}

export function invalidateLocalizationMutation(
  client: QueryClient,
  id: string,
): void {
  invalidateKeywordFieldMutation(client, id);
  void client.invalidateQueries({ queryKey: accountPlanKey });
}

export function invalidateKeywordImport(client: QueryClient, id: string): void {
  invalidateKeywordMutation(client, id);
  void client.invalidateQueries({ queryKey: appKeys.importPreviewRoot(id) });
}

export function seedStoreImport(
  client: QueryClient,
  id: string,
  result: AppLocalizationsResult,
): void {
  client.setQueryData(appKeys.localizations(id), result);
}

export function invalidateStoreImport(client: QueryClient, id: string): void {
  void client.invalidateQueries({ queryKey: appKeys.localizations(id) });
}

function invalidateLocalSuggestions(client: QueryClient, id: string): void {
  void client.invalidateQueries({
    queryKey: appKeys.suggestionsRoot(id),
    predicate: (query) => !isStoreSuggestionStrategy(String(query.queryKey[2])),
  });
}

export function invalidateRunResults(client: QueryClient, id: string): void {
  const runStatus = JSON.stringify(appKeys.runStatus(id));
  void client.invalidateQueries({
    queryKey: appKeys.detail(id),
    predicate: (query) => JSON.stringify(query.queryKey) !== runStatus,
  });
  void client.invalidateQueries({ queryKey: alertEventKeys.all });
  invalidateLocalSuggestions(client, id);
}

export function removeAppQueries(client: QueryClient, id: string): void {
  client.removeQueries({ queryKey: appKeys.detail(id) });
  client.removeQueries({ queryKey: appKeys.suggestionsRoot(id) });
  void client.invalidateQueries({ queryKey: alertEventKeys.all });
  void client.invalidateQueries({ queryKey: recentChangesRoot });
  void client.invalidateQueries({ queryKey: appFoldersKey });
  invalidateWorkspaceChecklist(client);
}

export function invalidateAppFoldersMutation(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: appFoldersKey });
}

export function invalidateReplyTemplates(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: replyTemplatesKey });
}

export function invalidateAppFolderAssignment(
  client: QueryClient,
  id?: string,
): void {
  void client.invalidateQueries({ queryKey: appFoldersKey });
  void client.invalidateQueries({ queryKey: portfolioKey });
  void client.invalidateQueries({ queryKey: appKeys.all });
  if (id) {
    void client.invalidateQueries({ queryKey: appKeys.detail(id) });
  }
}

export function invalidateAppListing(client: QueryClient, id: string): void {
  void client.invalidateQueries({ queryKey: appKeys.detail(id) });
  void client.invalidateQueries({ queryKey: portfolioKey });
  invalidateLocalSuggestions(client, id);
}

export function invalidateSetupMutation(
  client: QueryClient,
  id: string,
): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: setupKey(id) }),
    client.invalidateQueries({ queryKey: portfolioKey }),
  ]).then(() => undefined);
}

function filtersOf(queryKey: QueryKey): ReviewFilters {
  const filters = queryKey.at(-1);
  return typeof filters === "object" && filters !== null ? filters : {};
}

function patchQueuedReview(
  client: QueryClient,
  reviewId: string,
  change: (cached: ReviewItem) => ReviewItem,
): void {
  client.setQueriesData<ReviewQueuePages>(
    { queryKey: workspaceReviewKeys.lists },
    (pages) => {
      const cached =
        pages && queuedReviews(pages).find((row) => row.id === reviewId);
      return cached ? withQueuedReview(pages, change(cached)) : pages;
    },
  );
}

export function upsertReviewReply(
  client: QueryClient,
  id: string,
  review: ReviewItem,
  reply: ReviewReplyItem | null,
): void {
  for (const [queryKey, list] of client.getQueriesData<ReviewList>({
    queryKey: appKeys.reviewsRoot(id),
  })) {
    if (!list) continue;
    client.setQueryData(
      queryKey,
      withReviewReply(list, filtersOf(queryKey), review, reply),
    );
  }
  patchQueuedReview(client, review.id, (cached) => ({ ...cached, reply }));
}

export function replaceReview(
  client: QueryClient,
  id: string,
  review: ReviewItem,
  previous: ReviewItem,
): void {
  for (const [queryKey, list] of client.getQueriesData<ReviewList>({
    queryKey: appKeys.reviewsRoot(id),
  })) {
    if (!list) continue;
    client.setQueryData(
      queryKey,
      withReviewRow(list, filtersOf(queryKey), review, previous),
    );
  }
  patchQueuedReview(client, review.id, () => review);
}

export function markReviewReplies(
  client: QueryClient,
  id: string,
  reviews: readonly ReviewItem[],
  replied: boolean,
): ReviewItem[] {
  const at = new Date().toISOString();
  const mark = (reply: ReviewItem["reply"]) => markedReply(reply, replied, at);
  const marked = <T extends ReviewItem>(review: T): T => ({
    ...review,
    reply: mark(review.reply),
  });
  const lists = client.getQueriesData<ReviewList>({
    queryKey: appKeys.reviewsRoot(id),
  });
  const cached = new Map(
    lists.flatMap(([, list]) =>
      (list?.reviews ?? []).map((review) => [review.id, review] as const),
    ),
  );
  const current = reviews.map((review) => cached.get(review.id) ?? review);
  for (const [queryKey, list] of lists) {
    if (!list) continue;
    const filters = filtersOf(queryKey);
    client.setQueryData(
      queryKey,
      current.reduce(
        (next, review) => withChangedReply(next, filters, review, mark),
        list,
      ),
    );
  }
  for (const { id: reviewId } of reviews) {
    patchQueuedReview(client, reviewId, marked);
  }
  return current.map(marked);
}

export function seedReviewTranslation(
  client: QueryClient,
  id: string,
  reviewId: string,
  translation: ReviewTranslation,
): void {
  client.setQueriesData<ReviewList>(
    { queryKey: appKeys.reviewsRoot(id) },
    (list) =>
      list && {
        ...list,
        reviews: list.reviews.map((row) =>
          row.id === reviewId ? { ...row, translation } : row,
        ),
      },
  );
  patchQueuedReview(client, reviewId, (cached) => ({ ...cached, translation }));
}

export function invalidateReviewReplyMutation(
  client: QueryClient,
  id: string,
): void {
  void client.invalidateQueries({
    queryKey: appKeys.reviewsRoot(id),
    refetchType: "none",
  });
  void client.invalidateQueries({
    queryKey: workspaceReviewKeys.all,
    refetchType: "none",
  });
  void client.invalidateQueries({ queryKey: appKeys.reviewThemesRoot(id) });
  void client.invalidateQueries({ queryKey: appKeys.replyStatsRoot(id) });
  void client.invalidateQueries({
    queryKey: workspaceReviewKeys.replyStatsRoot,
  });
  invalidateWorkspaceChecklist(client);
}

export function invalidateReviewBulkMark(
  client: QueryClient,
  id: string,
  { reload }: { reload: boolean },
): void {
  invalidateReviewReplyMutation(client, id);
  void client.invalidateQueries({ queryKey: workspaceReviewKeys.lists });
  if (!reload) return;
  void client.invalidateQueries({ queryKey: appKeys.reviewsRoot(id) });
}

export function invalidateReviewReplyPost(
  client: QueryClient,
  id: string,
): void {
  invalidateReviewReplyMutation(client, id);
  void client.invalidateQueries({ queryKey: storeConnectionKeys.all });
}

export function invalidateCompetitorMutation(
  client: QueryClient,
  id: string,
): void {
  void client.invalidateQueries({ queryKey: appKeys.detail(id) });
  void client.invalidateQueries({ queryKey: appKeys.discoveryRoot(id) });
  void client.invalidateQueries({
    queryKey: appKeys.competitorSuggestions(id),
    refetchType: "none",
  });
  void client.invalidateQueries({ queryKey: appKeys.serpMoversRoot(id) });
  void client.invalidateQueries({ queryKey: appKeys.serpRoot() });
  void client.invalidateQueries({ queryKey: portfolioKey });
  void client.invalidateQueries({ queryKey: appKeys.firstRun(id) });
  invalidateLocalSuggestions(client, id);
  invalidateWorkspaceChecklist(client);
}

export function invalidateLinkMutation(
  client: QueryClient,
  id: string,
  counterpartId: string,
): void {
  void client.invalidateQueries({ queryKey: appKeys.detail(id) });
  void client.invalidateQueries({ queryKey: appKeys.detail(counterpartId) });
  void client.invalidateQueries({ queryKey: appKeys.all });
  void client.invalidateQueries({ queryKey: portfolioKey });
}

export function invalidateWebhookMutation(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: webhookKeys.all });
  invalidateWorkspaceChecklist(client);
}

export function invalidateEmailAlertMutation(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: emailAlertKeys.all });
  invalidateWorkspaceChecklist(client);
}

export function invalidateAnnotationMutation(
  client: QueryClient,
  id: string,
): void {
  void client.invalidateQueries({ queryKey: appKeys.annotations(id) });
  void client.invalidateQueries({ queryKey: appKeys.rankingsCompareRoot(id) });
}

function replaceRow<T extends { id: string }>(
  rows: T[] | undefined,
  item: T,
): T[] | undefined {
  return rows?.map((row) => (row.id === item.id ? item : row));
}

export function seedWebhook(client: QueryClient, webhook: WebhookItem): void {
  client.setQueryData<WebhookItem[]>(webhookKeys.all, (rows) =>
    replaceRow(rows, webhook),
  );
}

export function seedEmailAlert(
  client: QueryClient,
  alert: EmailAlertItem,
): void {
  client.setQueryData<EmailAlertItem[]>(emailAlertKeys.all, (rows) =>
    replaceRow(rows, alert),
  );
}
