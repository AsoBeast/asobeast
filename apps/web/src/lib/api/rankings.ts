import type {
  CategoryRankSeries,
  KeywordDifficulty,
  RankingSeries,
  SerpMovers,
  SerpSnapshot,
} from "@asobeast/shared";
import { apiFetch, withQuery } from "./client";
import type { RangeParams, RankingParams } from "./client";

export function getRankings(
  appId: string,
  { from, to, keywordIds, country, includePaused }: RankingParams = {},
): Promise<RankingSeries> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (keywordIds && keywordIds.length > 0) {
    params.set("keywordIds", keywordIds.join(","));
  }
  if (country) params.set("country", country);
  if (includePaused) params.set("includePaused", "true");
  return apiFetch<RankingSeries>(withQuery(`/apps/${appId}/rankings`, params));
}

export function getSerp(
  keywordId: string,
  date?: string,
): Promise<SerpSnapshot> {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  return apiFetch<SerpSnapshot>(
    withQuery(`/keywords/${keywordId}/serp`, params),
  );
}

export const getKeywordDifficulty = (
  keywordId: string,
): Promise<KeywordDifficulty> =>
  apiFetch<KeywordDifficulty>(
    `/keywords/${encodeURIComponent(keywordId)}/difficulty`,
  );

export function getSerpMovers(
  appId: string,
  days?: number,
  country?: string,
): Promise<SerpMovers> {
  const params = new URLSearchParams();
  if (days !== undefined) params.set("days", String(days));
  if (country) params.set("country", country);
  return apiFetch<SerpMovers>(withQuery(`/apps/${appId}/serp-movers`, params));
}

export function getCategoryRanks(
  appId: string,
  { from, to }: RangeParams = {},
): Promise<CategoryRankSeries> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return apiFetch<CategoryRankSeries>(
    withQuery(`/apps/${appId}/category-ranks`, params),
  );
}
