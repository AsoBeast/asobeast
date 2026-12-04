import type { ReactElement } from "react";
import { ReferenceLine } from "recharts";
import {
  CHART_MARK_KINDS,
  type ChartMark,
  type ChartMarkKind,
} from "./change-marks";
import type { ChartKeyItem } from "./ChartKey";
import { MARK_SIZE, PlacedMark } from "./mark-shapes";
import {
  CHANGE_MARKER_PROPS,
  CHART_MARGIN,
  CHART_MARGIN_WITH_LANE,
  MARK_LANE_CENTRE,
} from "./theme";

const MARK_LABELS: Record<ChartMarkKind, string> = {
  release: "Release",
  visuals: "Screenshots or icon",
  change: "Listing change",
  competitorRelease: "Competitor release",
  spike: "Store funnel spike",
};

const FOOT_GAP = 1;

interface DayLine {
  x1: number;
  y1: number;
  y2: number;
}

const inLane = (kind: ChartMarkKind) =>
  kind === "competitorRelease" || kind === "spike";

const markTop = (kind: ChartMarkKind, { y1, y2 }: DayLine) =>
  inLane(kind)
    ? Math.min(y1, y2) - MARK_LANE_CENTRE - MARK_SIZE / 2
    : Math.max(y1, y2) + FOOT_GAP;

export const markMargin = (marks: readonly ChartMark[]) =>
  marks.some(({ kind }) => inLane(kind))
    ? CHART_MARGIN_WITH_LANE
    : CHART_MARGIN;

export function markLayer(
  marks: readonly ChartMark[],
  { line = false }: { line?: boolean } = {},
): ReactElement[] {
  return marks.flatMap(({ date, kind }) => [
    ...(line && !inLane(kind)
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
      shape={(day: DayLine) => (
        <PlacedMark
          kind={kind}
          x={day.x1}
          y={markTop(kind, day)}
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
