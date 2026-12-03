import type {
  AppDetail,
  AppFolder,
  AppGroupSummary,
  AppImportRequest,
  AppLinkRequest,
  AppListItem,
  AssignAppFolderRequest,
  CreateAppFolderRequest,
  ListingMarket,
  MarketAvailabilityResult,
  MarketSuggestionsResult,
  Store,
  StoreSearchResult,
  UpdateAppFolderRequest,
} from "@asobeast/shared";
import { apiFetch, marketParams, withQuery } from "./client";

export function getApps(): Promise<AppListItem[]> {
  return apiFetch<AppListItem[]>("/apps");
}

export function getApp(id: string, country?: string): Promise<AppDetail> {
  return apiFetch<AppDetail>(withQuery(`/apps/${id}`, marketParams(country)));
}

export function getListingMarkets(id: string): Promise<ListingMarket[]> {
  return apiFetch<ListingMarket[]>(`/apps/${id}/listing-markets`);
}

export function importApp(url: string, country?: string): Promise<AppDetail> {
  return apiFetch<AppDetail>("/apps", {
    method: "POST",
    body: JSON.stringify({ url, country } satisfies AppImportRequest),
  });
}

export function searchStore(
  store: Store,
  country: string,
  q: string,
  limit?: number,
): Promise<StoreSearchResult[]> {
  const params = new URLSearchParams({
    store,
    country,
    q,
    ...(limit === undefined ? {} : { limit: String(limit) }),
  });
  return apiFetch<StoreSearchResult[]>(withQuery("/store/search", params));
}

export function deleteApp(id: string): Promise<void> {
  return apiFetch<void>(`/apps/${id}`, { method: "DELETE" });
}

export function linkApp(id: string, appId: string): Promise<AppGroupSummary> {
  return apiFetch<AppGroupSummary>(`/apps/${id}/link`, {
    method: "POST",
    body: JSON.stringify({ appId } satisfies AppLinkRequest),
  });
}

export function unlinkApp(id: string): Promise<void> {
  return apiFetch<void>(`/apps/${id}/link`, { method: "DELETE" });
}

export function getMarketAvailability(
  appId: string,
  country: string,
): Promise<MarketAvailabilityResult> {
  const params = new URLSearchParams({ country });
  return apiFetch<MarketAvailabilityResult>(
    withQuery(`/apps/${appId}/market-availability`, params),
  );
}

export function getMarketSuggestions(
  id: string,
): Promise<MarketSuggestionsResult> {
  return apiFetch<MarketSuggestionsResult>(`/apps/${id}/market-suggestions`);
}

export function getAppFolders(): Promise<AppFolder[]> {
  return apiFetch<AppFolder[]>("/app-folders");
}

export function createAppFolder(
  request: CreateAppFolderRequest,
): Promise<AppFolder> {
  return apiFetch<AppFolder>("/app-folders", {
    method: "POST",
    body: JSON.stringify(request satisfies CreateAppFolderRequest),
  });
}

export function updateAppFolder(
  id: string,
  request: UpdateAppFolderRequest,
): Promise<AppFolder> {
  return apiFetch<AppFolder>(`/app-folders/${id}`, {
    method: "PATCH",
    body: JSON.stringify(request satisfies UpdateAppFolderRequest),
  });
}

export function deleteAppFolder(id: string): Promise<void> {
  return apiFetch<void>(`/app-folders/${id}`, { method: "DELETE" });
}

export function assignAppFolder(
  appId: string,
  folderId: string | null,
): Promise<AppDetail> {
  return apiFetch<AppDetail>(`/apps/${appId}/folder`, {
    method: "PUT",
    body: JSON.stringify({ folderId } satisfies AssignAppFolderRequest),
  });
}
