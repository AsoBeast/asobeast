import { REVIEW_THEMES_BASELINE, type ReviewSort } from "@asobeast/shared";
import { formatNumber, pluralize } from "@/lib/format";

const COUNTED_REVIEW: Record<ReviewSort, string> = {
  newest: "newest review",
  lowest: "lowest rated review",
};

const COMPARED_WORDS =
  " Rising and fading mean that the share of reviews with the phrase at least doubled or halved, with at least 5 reviews behind it. New means no review of the period before has it. No word means a smaller change, or one that could be chance, not that nothing changed.";

export function themesSummary({
  negativeScoreMax,
  reviews,
  sort,
  compared,
}: {
  negativeScoreMax: number;
  reviews: number;
  sort: ReviewSort;
  compared: boolean;
}): string {
  const summary = `Complaints come up mostly in reviews at ${pluralize(negativeScoreMax, "star")} or less, praise mostly in the others, compared with the newest ${formatNumber(REVIEW_THEMES_BASELINE)} reviews of the version and period. Counts cover the ${pluralize(reviews, COUNTED_REVIEW[sort])} matching the filters. Pick one to list the reviews it counts.`;
  return compared ? summary + COMPARED_WORDS : summary;
}
