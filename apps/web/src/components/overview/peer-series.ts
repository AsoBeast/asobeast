import type { PeerComparison } from "@asobeast/shared";
import type { ValueAxis } from "@/components/charts/trend-axis";

export interface PeerRow {
  date: string;
  own: number;
  peers?: number;
  gained: number;
  lost: number;
  searchChanged: boolean;
}

const PADDING = 5;
const FULL_SHARE = 100;
const FINE_STEP = 10;
const COARSE_STEP = 20;
const MAX_FINE_SPAN = 60;

export function peerRows(data: PeerComparison): PeerRow[] {
  const changed = new Set(data.searchChanges);
  return data.days.map((day) => ({
    date: day.date,
    own: day.own,
    ...(day.peers === null ? {} : { peers: day.peers }),
    gained: day.gained,
    lost: day.lost,
    searchChanged: changed.has(day.date),
  }));
}

export function searchChangeStarts(rows: readonly PeerRow[]): string[] {
  return rows
    .filter(
      (row, index) => row.searchChanged && !rows[index - 1]?.searchChanged,
    )
    .map((row) => row.date);
}

const floorTo = (value: number, step: number) =>
  Math.floor(value / step) * step;
const ceilTo = (value: number, step: number) => Math.ceil(value / step) * step;

export function peerAxis(rows: readonly PeerRow[]): ValueAxis {
  const values = rows.flatMap((row) =>
    row.peers === undefined ? [row.own] : [row.own, row.peers],
  );
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const least = Math.max(Math.min(0, lowest), lowest - PADDING);
  const most = Math.min(Math.max(FULL_SHARE, highest), highest + PADDING);
  const fineHigh = ceilTo(most, FINE_STEP);
  const fineLow = Math.min(floorTo(least, FINE_STEP), fineHigh - FINE_STEP);
  const step = fineHigh - fineLow > MAX_FINE_SPAN ? COARSE_STEP : FINE_STEP;
  const low = floorTo(fineLow, step);
  const high = ceilTo(fineHigh, step);
  const valueTicks: number[] = [];
  for (let tick = low; tick <= high; tick += step) valueTicks.push(tick);
  return { domain: [low, high], valueTicks };
}
