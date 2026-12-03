import type { ComparedKeyword, RankingsComparison } from "@asobeast/shared";
import type { CompareList } from "@/lib/search-params";

type ListField = keyof Pick<
  RankingsComparison,
  "enteredTopTen" | "leftTopTen" | "newlyRanked" | "noLongerRanked"
>;

export const COMPARE_LIST_FIELDS: Record<CompareList, ListField> = {
  entered: "enteredTopTen",
  left: "leftTopTen",
  ranked: "newlyRanked",
  unranked: "noLongerRanked",
};

export const COMPARE_LIST_LABELS: Record<CompareList, string> = {
  entered: "Entered top 10",
  left: "Left top 10",
  ranked: "Started ranking",
  unranked: "Stopped ranking",
};

export const COMPARE_LIST_EMPTY: Record<CompareList, string> = {
  entered: "No keyword entered the top 10 between these days.",
  left: "No keyword left the top 10 between these days.",
  ranked: "No keyword started ranking between these days.",
  unranked: "No keyword stopped ranking between these days.",
};

export const listRows = (
  comparison: RankingsComparison,
  list: CompareList,
): ComparedKeyword[] => comparison[COMPARE_LIST_FIELDS[list]];

export function keywordChartHref(
  id: string,
  keywordId: string,
  country: string | undefined,
): string {
  const params = new URLSearchParams({ keywords: keywordId });
  if (country) params.set("country", country);
  return `/apps/${id}/rankings?${params.toString()}`;
}
