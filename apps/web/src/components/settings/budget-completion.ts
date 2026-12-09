import type { BudgetCompletion } from "@asobeast/shared";
import { formatMoment, pluralize } from "@/lib/format";

const MINUTES_PER_HOUR = 60;

export function budgetCompletionSentence(
  { startsAt, completesAt, hours }: BudgetCompletion,
  totalRequests: number,
  zone: string,
): string | null {
  if (startsAt === null) return null;

  const starts = `The next run starts ${formatMoment(startsAt, zone)}`;
  if (totalRequests === 0) return `${starts} and has nothing to collect yet.`;
  if (completesAt === null || hours === null) return `${starts}.`;
  if (hours * MINUTES_PER_HOUR < 1)
    return `${starts} and is expected to finish within a minute.`;

  return `${starts} and is expected to finish around ${formatMoment(completesAt, zone)}, after about ${pluralize(hours, "hour")} of collection.`;
}
