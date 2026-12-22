import { formatNumber, pluralize } from "@/lib/format";

export interface BulkMarkReport {
  level: "success" | "info";
  message: string;
  description?: string;
}

export function bulkMarkReport(changed: number, sent: number): BulkMarkReport {
  if (changed === 0) {
    return {
      level: "info",
      message:
        sent === 1
          ? "The selected review already has a reply"
          : `All ${formatNumber(sent)} selected reviews already have a reply`,
    };
  }
  const skipped = sent - changed;
  return {
    level: "success",
    message: `Marked ${pluralize(changed, "review")} as replied`,
    ...(skipped > 0
      ? { description: `${formatNumber(skipped)} already had a reply` }
      : {}),
  };
}
