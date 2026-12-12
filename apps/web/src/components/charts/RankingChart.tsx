"use client";

import type { Ref } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { formatCheckedPosition, RANK_DEPTH } from "@asobeast/shared";
import type { AppAnnotationItem } from "@asobeast/shared";
import {
  ChartContainer,
  ChartLegend,
  ChartTooltip,
} from "@/components/ui/chart";
import type { ChartMark } from "./change-marks";
import { ChartKey } from "./ChartKey";
import { NoDailyRunNote } from "./daily-runs";
import { markKeyItems, markLayer, markMargin } from "./mark-layer";
import { MarkNotes } from "./MarkNotes";
import { SeriesLegend } from "./SeriesLegend";
import { SeriesTooltip } from "./SeriesTooltip";
import { AnnotationTooltipNotes } from "@/components/annotations/AnnotationTooltipNotes";
import {
  annotationLines,
  annotationsOn,
} from "@/components/annotations/annotation-lines";
import {
  ANNOTATION_LINE_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LINE_PROPS,
  RANK_AXIS_PROPS,
  seriesDash,
  TIME_AXIS_PROPS,
} from "./theme";
import { markerLineProps, RANK_TICKS, rankTierAreas } from "./rank-layers";
import { formatDayMonth } from "@/lib/format";
import { todayUtc } from "@/lib/ranges";
import {
  loneKey,
  NOT_CHECKED,
  notFoundKey,
  type RankingChartData,
} from "./pivot";

function RankingTooltip({
  active,
  label,
  data,
  marks,
  annotations,
  missedDays,
  partialDays,
}: {
  active?: boolean;
  label?: string | number;
  data: RankingChartData;
  marks: readonly ChartMark[];
  annotations: AppAnnotationItem[];
  missedDays?: ReadonlySet<string>;
  partialDays?: ReadonlySet<string>;
}) {
  if (!active || label === undefined) return null;

  const rowIndex = data.rows.findIndex((candidate) => candidate.date === label);
  const row = data.rows[rowIndex];
  const depths = data.depths[rowIndex];
  const counts = data.resultCounts[rowIndex];
  if (!row || !depths) return null;

  const items = data.keywordIds.map((keywordId, index) => {
    const value = row[keywordId];
    const position = typeof value === "number" ? value : null;
    return {
      key: keywordId,
      index,
      color: data.config[keywordId]?.color,
      label: data.config[keywordId]?.label ?? keywordId,
      value:
        formatCheckedPosition(
          position,
          depths[keywordId] ?? null,
          counts?.[keywordId] ?? null,
        ) ?? NOT_CHECKED,
      sortBy: position ?? Infinity,
    };
  });

  return (
    <SeriesTooltip
      title={formatDayMonth(String(label))}
      items={items}
      footer={
        <>
          <MarkNotes marks={marks} date={String(label)} />
          <AnnotationTooltipNotes
            annotations={annotationsOn(annotations, String(label))}
          />
          <NoDailyRunNote
            day={String(label)}
            missed={missedDays}
            partial={partialDays}
          />
        </>
      }
    />
  );
}

export function chartMarks(
  data: RankingChartData,
  marks: readonly ChartMark[],
  annotations: AppAnnotationItem[],
) {
  const today = todayUtc();
  const plotted = new Set(data.rows.map((row) => String(row.date)));
  return {
    today,
    plotted,
    marks: marks.filter(({ date }) => plotted.has(date)),
    annotations: annotationLines(annotations, [...plotted], today),
  };
}

export function RankingChart({
  data,
  marks = [],
  annotations = [],
  chartRef,
  ownKey = false,
  missedDays,
  partialDays,
}: {
  data: RankingChartData;
  marks?: ChartMark[];
  annotations?: AppAnnotationItem[];
  chartRef?: Ref<HTMLDivElement>;
  ownKey?: boolean;
  missedDays?: ReadonlySet<string>;
  partialDays?: ReadonlySet<string>;
}) {
  const {
    today,
    plotted,
    marks: drawn,
    annotations: annotated,
  } = chartMarks(data, marks, annotations);

  return (
    <div className="flex flex-col gap-2">
      <ChartContainer
        ref={chartRef}
        config={data.config}
        className={`${CHART_HEIGHT.hero} w-full`}
        role="region"
        aria-label="Keyword rank positions"
      >
        <LineChart
          accessibilityLayer
          data={data.rows}
          margin={markMargin(drawn)}
        >
          {rankTierAreas()}
          <CartesianGrid {...GRID_PROPS} />
          <XAxis {...TIME_AXIS_PROPS} />
          <YAxis
            {...RANK_AXIS_PROPS}
            domain={[1, RANK_DEPTH]}
            ticks={RANK_TICKS}
          />
          {markLayer(drawn)}
          {annotated.map((annotation) => (
            <ReferenceLine
              key={annotation.id}
              x={annotation.date}
              {...ANNOTATION_LINE_PROPS}
            />
          ))}
          {plotted.has(today) ? (
            <ReferenceLine
              x={today}
              stroke="var(--muted-foreground)"
              strokeDasharray="2 4"
              label={{
                value: "Today",
                position: "insideBottomRight",
                fill: "var(--muted-foreground)",
                fontSize: 10,
              }}
            />
          ) : null}
          <ChartTooltip
            filterNull={false}
            content={
              <RankingTooltip
                data={data}
                marks={marks}
                annotations={annotations}
                missedDays={missedDays}
                partialDays={partialDays}
              />
            }
          />
          {ownKey ? null : (
            <ChartLegend
              content={
                <SeriesLegend
                  labels={data.seriesLabels}
                  order={data.keywordIds}
                />
              }
            />
          )}
          {data.keywordIds.map((keywordId, index) => (
            <Line
              {...LINE_PROPS}
              key={keywordId}
              dataKey={keywordId}
              stroke={`var(--color-${keywordId})`}
              strokeDasharray={seriesDash(index)}
              connectNulls={false}
            />
          ))}
          {data.keywordIds.map((keywordId) => (
            <Line
              key={notFoundKey(keywordId)}
              {...markerLineProps(
                notFoundKey(keywordId),
                keywordId,
                "var(--background)",
              )}
            />
          ))}
          {data.keywordIds.map((keywordId) => (
            <Line
              key={loneKey(keywordId)}
              {...markerLineProps(
                loneKey(keywordId),
                keywordId,
                `var(--color-${keywordId})`,
              )}
            />
          ))}
        </LineChart>
      </ChartContainer>
      {ownKey ? null : (
        <ChartKey label="Chart marks" items={markKeyItems(drawn)} />
      )}
    </div>
  );
}
