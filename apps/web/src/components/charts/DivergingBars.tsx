"use client";

import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import { formatDayMonth, formatNumber } from "@/lib/format";
import { ChartKey } from "./ChartKey";
import { ChartNotice, trendState } from "./ChartStates";
import { NOT_CHECKED } from "./pivot";
import {
  fallen,
  type DivergingRow,
  type DivergingTrend,
} from "./diverging-trend";
import { SeriesTooltip, type SeriesTooltipItem } from "./SeriesTooltip";
import {
  BAR_PROPS,
  CHART_HEIGHT,
  CHART_MARGIN,
  GRID_PROPS,
  TIME_AXIS_PROPS,
  VALUE_AXIS_PROPS,
  ZERO_LINE_PROPS,
} from "./theme";

export interface DivergingSubject {
  region: string;
  waiting: string;
  up: { label: string; color: string };
  down: { label: string; color: string };
}

export type DivergingDetails = (row: DivergingRow) => SeriesTooltipItem[];

export type DivergingNotes = (date: string) => ReactNode;

const NO_DETAILS: DivergingDetails = () => [];

const NO_NOTES: DivergingNotes = () => null;

function DivergingTooltip({
  active,
  label,
  trend,
  subject,
  details,
  notes,
}: {
  active?: boolean;
  label?: string | number;
  trend: DivergingTrend;
  subject: DivergingSubject;
  details: DivergingDetails;
  notes: DivergingNotes;
}) {
  if (!active || label === undefined) return null;
  const row = trend.rows.find((candidate) => candidate.date === label);
  if (!row) return null;
  return (
    <SeriesTooltip
      title={formatDayMonth(String(label))}
      items={
        row.checked
          ? [
              {
                key: "up",
                index: 0,
                color: subject.up.color,
                label: subject.up.label,
                value: formatNumber(row.up),
                sortBy: 0,
              },
              {
                key: "down",
                index: 0,
                color: subject.down.color,
                label: subject.down.label,
                value: formatNumber(fallen(row)),
                sortBy: 1,
              },
              ...details(row),
            ]
          : []
      }
      footer={<DivergingFooter row={row} notes={notes} />}
    />
  );
}

export function DivergingFooter({
  row,
  notes,
}: {
  row: DivergingRow;
  notes: DivergingNotes;
}) {
  return (
    <>
      {row.checked ? null : (
        <span className="text-muted-foreground">{NOT_CHECKED}</span>
      )}
      {notes(row.date)}
    </>
  );
}

export function DivergingKey({
  trend,
  subject,
}: {
  trend: DivergingTrend;
  subject: DivergingSubject;
}) {
  return (
    <ChartKey
      label="Chart bars"
      items={
        trend.checked === 0
          ? []
          : [
              { ...subject.up, mark: "square" },
              { ...subject.down, mark: "square" },
            ]
      }
    />
  );
}

export function DivergingBars({
  trend,
  subject,
  details = NO_DETAILS,
  notes = NO_NOTES,
}: {
  trend: DivergingTrend;
  subject: DivergingSubject;
  details?: DivergingDetails;
  notes?: DivergingNotes;
}) {
  const height = CHART_HEIGHT.tall;
  const state = trendState(trend.checked);
  if (state !== "ready") {
    return (
      <ChartNotice
        height={height}
        title={
          state === "empty" ? "Nothing recorded yet" : "Not enough history yet"
        }
        body={subject.waiting}
      />
    );
  }

  const config: ChartConfig = {
    up: { label: subject.up.label, color: subject.up.color },
    down: { label: subject.down.label, color: subject.down.color },
  };

  return (
    <ChartContainer
      config={config}
      className={`${height} w-full`}
      role="region"
      aria-label={`${subject.region} over the last ${trend.days} days`}
    >
      <BarChart
        accessibilityLayer
        data={trend.rows}
        margin={CHART_MARGIN}
        stackOffset="sign"
      >
        <CartesianGrid {...GRID_PROPS} />
        <XAxis {...TIME_AXIS_PROPS} ticks={trend.dayTicks} />
        <YAxis
          {...VALUE_AXIS_PROPS}
          domain={trend.domain}
          ticks={trend.valueTicks}
          allowDecimals={false}
          tickFormatter={(value: number) => formatNumber(Math.abs(value))}
        />
        <ReferenceLine y={0} {...ZERO_LINE_PROPS} />
        <ChartTooltip
          content={
            <DivergingTooltip
              trend={trend}
              subject={subject}
              details={details}
              notes={notes}
            />
          }
        />
        <Bar
          {...BAR_PROPS}
          dataKey="up"
          stackId="pair"
          fill={subject.up.color}
        />
        <Bar
          {...BAR_PROPS}
          dataKey="down"
          stackId="pair"
          fill={subject.down.color}
        />
      </BarChart>
    </ChartContainer>
  );
}
