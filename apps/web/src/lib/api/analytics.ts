import type {
  AppSummary,
  FunnelSpikeReport,
  PeerComparison,
  PortfolioHistory,
  PortfolioHistoryDays,
  PortfolioHistoryScope,
  PortfolioInsights,
  PortfolioSummary,
  RankDistributionHistory,
  RankingsComparison,
  StoreFunnelReport,
  VisibilityComparison,
  VisibilityHistory,
} from "@asobeast/shared";
import { apiFetch, withQuery } from "./client";
import type { RangeParams } from "./client";

export function getSummary(
  appId: string,
  country?: string,
): Promise<AppSummary> {
  const params = new URLSearchParams();
  if (country) params.set("country", country);
  return apiFetch<AppSummary>(withQuery(`/apps/${appId}/summary`, params));
}

export function getPortfolio(): Promise<PortfolioSummary> {
  return apiFetch<PortfolioSummary>("/portfolio");
}

export function getPortfolioInsights(): Promise<PortfolioInsights> {
  return apiFetch<PortfolioInsights>("/portfolio/insights");
}

export function getPortfolioHistory(
  days: PortfolioHistoryDays,
  scope: PortfolioHistoryScope = {},
): Promise<PortfolioHistory> {
  const params = new URLSearchParams({ days: String(days) });
  if (scope.appId) params.set("appId", scope.appId);
  if (scope.store) params.set("store", scope.store);
  return apiFetch<PortfolioHistory>(withQuery("/portfolio/history", params));
}

export function getVisibilityHistory(
  appId: string,
  { from, to }: RangeParams = {},
  country?: string,
  compare?: VisibilityComparison,
): Promise<VisibilityHistory> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (country) params.set("country", country);
  if (compare) params.set("compare", compare);
  return apiFetch<VisibilityHistory>(
    withQuery(`/apps/${appId}/visibility-history`, params),
  );
}

export function getRankDistributionHistory(
  appId: string,
  { from, to }: RangeParams = {},
  country?: string,
): Promise<RankDistributionHistory> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (country) params.set("country", country);
  return apiFetch<RankDistributionHistory>(
    withQuery(`/apps/${appId}/rank-distribution-history`, params),
  );
}

export function getPeerComparison(
  appId: string,
  { from, to }: RangeParams,
  country: string,
): Promise<PeerComparison> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  params.set("country", country);
  return apiFetch<PeerComparison>(
    withQuery(`/apps/${appId}/peer-comparison`, params),
  );
}

export function getRankingsComparison(
  appId: string,
  { from, to }: RangeParams,
  country?: string,
): Promise<RankingsComparison> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (country) params.set("country", country);
  return apiFetch<RankingsComparison>(
    withQuery(`/apps/${appId}/rankings/compare`, params),
  );
}

export function getFunnel(
  appId: string,
  days: number,
  country?: string,
): Promise<StoreFunnelReport> {
  const params = new URLSearchParams({ days: String(days) });
  if (country) params.set("country", country);
  return apiFetch<StoreFunnelReport>(
    withQuery(`/apps/${appId}/funnel`, params),
  );
}

export function getFunnelSpikes(
  appId: string,
  days: number,
  country?: string,
): Promise<FunnelSpikeReport> {
  const params = new URLSearchParams({ days: String(days) });
  if (country) params.set("country", country);
  return apiFetch<FunnelSpikeReport>(
    withQuery(`/apps/${appId}/funnel/spikes`, params),
  );
}
