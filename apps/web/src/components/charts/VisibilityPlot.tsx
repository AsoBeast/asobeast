"use client";

import type { VisibilityPoint } from "@asobeast/shared";
import { Area, CartesianGrid, ComposedChart, XAxis, YAxis } from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { ChartNotice, ChartStat, trendState } from "./ChartStates";
import { SeriesFade, useFadeId } from "./SeriesFade";
import {
  CHART_HEIGHT,
  CHART_MARGIN,
  GRID_PROPS,
  LINE_PROPS,
  seriesColor,
  TIME_AXIS_PROPS,
  TIME_TOOLTIP_PROPS,
  VALUE_AXIS_PROPS,
} from "./theme";

const chartConfig = {
  visibility: { label: "Visibility", color: seriesColor(0) },
} satisfies ChartConfig;

const NOTE_HEIGHT = `${CHART_HEIGHT.compact} print:h-auto print:py-4`;

export function VisibilityPlot({
  points,
  label,
}: {
  points: VisibilityPoint[];
  label: string;
}) {
  const fadeId = useFadeId();
  const state = trendState(points.length);

  if (state === "empty") {
    return (
      <ChartNotice
        height={NOTE_HEIGHT}
        title="No visibility recorded yet"
        body="The daily pipeline captures the first point within 24 hours."
      />
    );
  }
  if (state === "insufficient") {
    return (
      <ChartStat
        height={NOTE_HEIGHT}
        label="Latest visibility"
        value={String(points[points.length - 1].visibility)}
        note="A trend line needs a few more daily checks."
      />
    );
  }

  return (
    <ChartContainer
      config={chartConfig}
      className={`${CHART_HEIGHT.compact} w-full`}
      role="region"
      aria-label={label}
    >
      <ComposedChart accessibilityLayer data={points} margin={CHART_MARGIN}>
        <SeriesFade id={fadeId} color="var(--color-visibility)" />
        <CartesianGrid {...GRID_PROPS} />
        <XAxis {...TIME_AXIS_PROPS} />
        <YAxis {...VALUE_AXIS_PROPS} />
        <ChartTooltip
          content={<ChartTooltipContent {...TIME_TOOLTIP_PROPS} />}
        />
        <Area
          {...LINE_PROPS}
          dataKey="visibility"
          stroke="var(--color-visibility)"
          fill={`url(#${fadeId})`}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
