import type {
  FunnelSignal,
  FunnelSpike,
  FunnelSpikeReport,
  Store,
  StoreFunnelChange,
  StoreFunnelWindow,
} from "@asobeast/shared";
import type { ChartMark } from "@/components/charts/change-marks";
import { formatDayMonth, formatNumber } from "./format";
import { FUNNEL_COPY, FUNNEL_GETS_LABEL, REACH_METRIC } from "./funnel";

const JUMP_LABELS: Record<
  Exclude<FunnelSignal, "newMarket">,
  Record<Store, string>
> = {
  browse: {
    APP_STORE: "Browse impressions",
    GOOGLE_PLAY: "Browse visitors",
  },
  install: FUNNEL_GETS_LABEL,
};

const usualLevel = (usual: number): string => {
  const rounded = Math.round(usual);
  return rounded === 0 ? "almost none" : `about ${formatNumber(rounded)}`;
};

export function spikeSentence(
  { signal, peak, usual }: FunnelSpike,
  store: Store,
): string {
  const value = formatNumber(peak.value);
  const day = formatDayMonth(peak.date);
  return signal === "newMarket"
    ? `First ${FUNNEL_COPY[store].base} here in 90 days, ${value} on ${day}.`
    : `${JUMP_LABELS[signal][store]} peaked at ${value} on ${day}, usually ${usualLevel(usual)}.`;
}

export const spikesWithin = (
  spikes: readonly FunnelSpike[],
  window: Pick<StoreFunnelWindow, "from" | "to">,
): FunnelSpike[] =>
  spikes.filter(({ from, to }) => from <= window.to && to >= window.from);

export function spikePeaks(
  spikes: readonly FunnelSpike[],
  store: Store,
  metric: keyof StoreFunnelChange,
): string[] {
  const peaks = spikes
    .filter(
      ({ signal }) =>
        (signal === "install" ? "gets" : REACH_METRIC[store]) === metric,
    )
    .map(({ peak }) => peak.date);
  return [...new Set(peaks)].toSorted();
}

export function spikeMarks({ spikes, store }: FunnelSpikeReport): ChartMark[] {
  const days = [...new Set(spikes.map(({ from }) => from))];
  return days.map((date) => ({
    date,
    kind: "spike",
    lines: spikes
      .filter(({ from }) => from === date)
      .map((spike) => spikeSentence(spike, store)),
  }));
}
