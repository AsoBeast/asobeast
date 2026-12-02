import type { RankingsComparison } from "@asobeast/shared";
import { formatDate } from "@/lib/format";
import { COMPARE_LIST_FIELDS } from "./compare-lists";

export function compareFacts(comparison: RankingsComparison): string | null {
  if (comparison.to.day === null) return null;
  const depths = Object.values(COMPARE_LIST_FIELDS).flatMap((field) =>
    comparison[field].map((row) => row.toDepth),
  );
  return [
    ...(depths.length > 0 ? [`Checked to depth ${Math.max(...depths)}`] : []),
    `last check ${formatDate(comparison.to.day)}`,
  ].join(" · ");
}
