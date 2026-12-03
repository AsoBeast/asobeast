import type { ReactElement } from "react";
import { ReferenceLine } from "recharts";
import {
  CHART_MARK_KINDS,
  type ChartMark,
  type ChartMarkKind,
} from "./change-marks";
import type { ChartKeyItem } from "./ChartKey";
import { PlacedMark } from "./mark-shapes";
import { CHANGE_MARKER_PROPS } from "./theme";

const MARK_LABELS: Record<ChartMarkKind, string> = {
  release: "Release",
  visuals: "Screenshots or icon",
  change: "Listing change",
  competitorRelease: "Competitor release",
};

const FOOT_GAP = 1;

interface DayLine {
  x1: number;
  y1: number;
  y2: number;
}

export function markLayer(
  marks: readonly ChartMark[],
  { line = false }: { line?: boolean } = {},
): ReactElement[] {
  return marks.flatMap(({ date, kind }) => [
    ...(line
      ? [
          <ReferenceLine
            key={`${date}:line`}
            x={date}
            {...CHANGE_MARKER_PROPS}
          />,
        ]
      : []),
    <ReferenceLine
      key={`${date}:${kind}`}
      x={date}
      shape={({ x1, y1, y2 }: DayLine) => (
        <PlacedMark
          kind={kind}
          x={x1}
          y={Math.max(y1, y2) + FOOT_GAP}
          title={MARK_LABELS[kind]}
        />
      )}
    />,
  ]);
}

export const markKeyItems = (marks: readonly ChartMark[]): ChartKeyItem[] =>
  CHART_MARK_KINDS.filter((kind) =>
    marks.some((mark) => mark.kind === kind),
  ).map((kind) => ({
    label: MARK_LABELS[kind],
    color: CHANGE_MARKER_PROPS.stroke,
    mark: kind,
  }));
