import type {
  RankingsComparison,
  RankingsComparisonSide,
} from "@asobeast/shared";
import type { DeltaPolarity } from "@/components/ui/delta-chip";
import { roundAsShown } from "@/lib/format";

export type CompareFigureKey =
  "ranked" | "top10" | "visibility" | "averagePosition";

export interface CompareFigure {
  key: CompareFigureKey;
  label: string;
  from: number | null;
  to: number | null;
  change: number | null;
  polarity: DeltaPolarity;
  digits: number;
}

const FIGURES: Array<{
  key: CompareFigureKey;
  label: string;
  polarity: DeltaPolarity;
  digits: number;
  read: (side: RankingsComparisonSide) => number | null;
}> = [
  {
    key: "ranked",
    label: "Ranked",
    polarity: "higher-is-better",
    digits: 0,
    read: (side) => side.ranked,
  },
  {
    key: "top10",
    label: "Top 10",
    polarity: "higher-is-better",
    digits: 0,
    read: (side) => side.distribution.top10,
  },
  {
    key: "visibility",
    label: "Visibility",
    polarity: "higher-is-better",
    digits: 1,
    read: (side) => side.visibility,
  },
  {
    key: "averagePosition",
    label: "Average position",
    polarity: "lower-is-better",
    digits: 1,
    read: (side) => side.averagePosition,
  },
];

export function compareFigures(
  comparison: RankingsComparison,
): CompareFigure[] {
  const hasFrom = comparison.from.day !== null;
  return FIGURES.map(({ read, ...figure }) => {
    const from = hasFrom ? read(comparison.from) : null;
    const to = read(comparison.to);
    return {
      ...figure,
      from,
      to,
      change:
        from === null || to === null
          ? null
          : roundAsShown(to - from, figure.digits),
    };
  });
}
