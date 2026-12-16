import type { ChartKey } from "@asobeast/shared";
import { PendingPill } from "@/components/layout/PendingPill";
import { formatCountry, storeLabel } from "@/lib/format";

export function ChartPending({
  chart,
}: {
  chart: Pick<ChartKey, "store" | "country"> | null;
}) {
  return (
    <PendingPill
      text={
        chart &&
        `Loading ${storeLabel(chart.store)} · ${formatCountry(chart.country)}…`
      }
      className="delay-300"
    />
  );
}
