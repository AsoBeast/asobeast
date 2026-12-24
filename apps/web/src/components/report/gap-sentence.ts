import type { CompetitorGaps } from "@asobeast/shared";
import { gapEmpty, type GapEmpty } from "@/lib/gap-lists";

const NOT_COMPARED: Record<Exclude<GapEmpty, "none">, string> = {
  noCompetitors: "No competitor is tracked, so there is nothing to compare.",
  allDelisted: "Every competitor you track is delisted.",
  notCompared: "Your competitors have not been checked yet.",
};

export function gapSentence(
  { coverage }: CompetitorGaps,
  country: string,
  compared: string,
): string {
  const empty = gapEmpty(coverage, country);
  return empty === "none" ? compared : NOT_COMPARED[empty];
}
