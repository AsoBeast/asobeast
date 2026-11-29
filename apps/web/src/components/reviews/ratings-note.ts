import { pluralize } from "@/lib/format";

export function ratingsNote(
  average: number | null,
  count: number | null,
): string {
  if (count === null) return "No ratings read yet";
  if (count === 0) return "No ratings yet";
  if (average === null) return "No average read yet";
  return `Average of ${pluralize(count, "rating")}`;
}
