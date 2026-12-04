import type { KeywordMover } from "@asobeast/shared";
import { formatDate } from "@/lib/format";

const BAR_CAP = 20;

export type MoverRow = Omit<KeywordMover, "fromDepth"> & {
  fromDepth: number | null;
};

export type MoverChange =
  | { kind: "added"; share: number }
  | { kind: "new"; share: number }
  | { kind: "lost"; share: number }
  | { kind: "up" | "down"; size: number; share: number };

export function moverChange(mover: MoverRow): MoverChange {
  if (mover.fromDepth === null) return { kind: "added", share: 1 };
  if (mover.from === null) return { kind: "new", share: 1 };
  if (mover.to === null) return { kind: "lost", share: 1 };
  const delta = mover.from - mover.to;
  const size = Math.abs(delta);
  return {
    kind: delta >= 0 ? "up" : "down",
    size,
    share: Math.min(size, BAR_CAP) / BAR_CAP,
  };
}

const weight = (mover: MoverRow): number => {
  const change = moverChange(mover);
  return change.kind === "up" || change.kind === "down"
    ? change.size
    : BAR_CAP * BAR_CAP;
};

export function byMagnitude<T extends MoverRow>(movers: T[]): T[] {
  return [...movers].sort((a, b) => weight(b) - weight(a));
}

export interface MoverPeriod {
  within: string;
  span: string;
}

export const daysPeriod = (days: number): MoverPeriod => ({
  within: `in ${days} days`,
  span: `in the last ${days} days`,
});

export const LAST_RUN: MoverPeriod = {
  within: "in the last run",
  span: "in the last run",
};

export const betweenPeriod = (from: string, to: string): MoverPeriod => {
  const words = `between ${formatDate(from)} and ${formatDate(to)}`;
  return { within: words, span: words };
};
