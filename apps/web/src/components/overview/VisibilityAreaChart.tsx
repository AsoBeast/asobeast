"use client";

import Link from "next/link";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { AppAnnotationItem } from "@asobeast/shared";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import { ChartKey, type ChartKeyItem } from "@/components/charts/ChartKey";
import { ownMarks, type ChartMark } from "@/components/charts/change-marks";
import {
  markKeyItems,
  markLayer,
  markMargin,
} from "@/components/charts/mark-layer";
import { MarkNotes } from "@/components/charts/MarkNotes";
import { NoDailyRunNote } from "@/components/charts/daily-runs";
import { NOT_CHECKED } from "@/components/charts/pivot";
import {
  useMissedDays,
  usePartialDays,
} from "@/components/charts/use-missed-days";
import { CompetitorReleasesError } from "@/components/charts/CompetitorReleases";
import { useCompetitorReleases } from "@/components/charts/use-competitor-releases";
import { SeriesFade, useFadeId } from "@/components/charts/SeriesFade";
import { SeriesTooltip } from "@/components/charts/SeriesTooltip";
import { AnnotationTooltipNotes } from "@/components/annotations/AnnotationTooltipNotes";
import {
  annotationLines,
  annotationsInScope,
  annotationsOn,
} from "@/components/annotations/annotation-lines";
import {
  ChartNotice,
  ChartStat,
  trendState,
} from "@/components/charts/ChartStates";
import { useKeywordScope } from "@/components/app-detail/use-market";
import {
  ANNOTATION_LINE_PROPS,
  CHART_HEIGHT,
  GRID_PROPS,
  LINE_PROPS,
  PREVIOUS_LINE_PROPS,
  seriesColor,
  TIME_AXIS_PROPS,
  VALUE_AXIS_PROPS,
} from "@/components/charts/theme";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { FOOTER_LINK } from "@/components/layout/panel-classes";
import { formatDayMonth, formatNumber } from "@/lib/format";
import {
  annotationsOptions,
  appDetailOptions,
  chartChangesOptions,
  visibilityOptions,
} from "@/lib/queries";
import {
  presetDays,
  presetToRange,
  todayUtc,
  type VisibilityRange,
} from "@/lib/ranges";
import { dayBefore } from "@/lib/utc-day";
import {
  previousRange,
  withMissedDays,
  withPrevious,
  type VisibilityRow,
} from "./visibility-rows";

const chartConfig = {
  visibility: { label: "Visibility", color: seriesColor(0) },
} satisfies ChartConfig;

function VisibilityTooltip({
  active,
  label,
  rows,
  days,
  marks,
  annotations,
  missed,
  partial,
}: {
  active?: boolean;
  label?: string | number;
  rows: VisibilityRow[];
  days: number;
  marks: readonly ChartMark[];
  annotations: AppAnnotationItem[];
  missed: ReadonlySet<string>;
  partial: ReadonlySet<string>;
}) {
  if (!active || label === undefined) return null;

  const day = String(label);
  const row = rows.find((candidate) => candidate.date === day);
  if (!row) return null;

  return (
    <SeriesTooltip
      title={formatDayMonth(day)}
      items={[
        ...(row.visibility === null
          ? []
          : [
              {
                key: "visibility",
                index: 0,
                color: "var(--color-visibility)",
                label: "Visibility",
                value: formatNumber(row.visibility),
                sortBy: 0,
              },
            ]),
        ...(row.previous === null
          ? []
          : [
              {
                key: "previous",
                index: 0,
                color: PREVIOUS_LINE_PROPS.stroke,
                label: formatDayMonth(dayBefore(day, days)),
                value: formatNumber(row.previous),
                sortBy: 1,
              },
            ]),
      ]}
      footer={
        <>
          {row.visibility === null ? (
            <span className="text-muted-foreground">{NOT_CHECKED}</span>
          ) : null}
          <MarkNotes marks={marks} date={day} />
          <AnnotationTooltipNotes
            annotations={annotationsOn(annotations, day)}
          />
          <NoDailyRunNote day={day} missed={missed} partial={partial} />
        </>
      }
    />
  );
}

function chartKey(
  days: number,
  compared: boolean,
  marks: readonly ChartMark[],
): ChartKeyItem[] {
  return [
    ...(compared
      ? [
          {
            label: `Last ${days} days`,
            color: seriesColor(0),
            mark: "line",
          } as const,
          {
            label: `Previous ${days} days`,
            color: PREVIOUS_LINE_PROPS.stroke,
            mark: "line",
          } as const,
        ]
      : []),
    ...markKeyItems(marks),
  ];
}

export function VisibilityAreaChart({
  id,
  range,
}: {
  id: string;
  range: VisibilityRange;
}) {
  const fadeId = useFadeId();
  const { country } = useKeywordScope(id);
  const { data: app } = useSuspenseQuery(appDetailOptions(id));
  const bounds = presetToRange(range);
  const days = presetDays(range);
  const { data } = useSuspenseQuery(visibilityOptions(id, bounds, country));
  const earlierRead = useQuery(
    visibilityOptions(id, previousRange(bounds, days), country),
  );
  const changesRead = useQuery(
    chartChangesOptions(id, days, country, { owner: "yours" }),
  );
  const { data: annotations } = useQuery(annotationsOptions(id));
  const missed = useMissedDays(bounds);
  const partial = usePartialDays(bounds);

  const checked = withPrevious(
    data.points,
    earlierRead.data?.points ?? [],
    days,
  );
  const rows = withMissedDays(
    checked,
    new Set([...missed, ...partial]),
    bounds.to,
  );
  const plotted = new Set(checked.map((row) => row.date));
  const inScope = annotationsInScope(annotations?.annotations ?? [], country);
  const annotated = annotationLines(inScope, [...plotted], todayUtc());
  const releases = useCompetitorReleases(id, days, country);
  const ownPlotted = ownMarks(changesRead.data?.events ?? [], app.store).filter(
    (mark) => plotted.has(mark.date),
  );
  const marks = [
    ...ownPlotted,
    ...releases.marks.filter((mark) => plotted.has(mark.date)),
  ];
  const compared = rows.some((row) => row.previous !== null);

  const state = trendState(checked.length);
  if (state === "empty") {
    return (
      <ChartNotice
        height={CHART_HEIGHT.tall}
        title="No visibility recorded yet"
        body="The daily pipeline captures your first point within 24 hours."
      />
    );
  }
  if (state === "insufficient") {
    const latest = checked[checked.length - 1];
    return (
      <ChartStat
        height={CHART_HEIGHT.tall}
        label="Latest visibility"
        value={String(latest.visibility)}
        note="A trend line needs a few more daily checks."
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <ChartContainer
        config={chartConfig}
        className={`${CHART_HEIGHT.tall} w-full`}
        role="region"
        aria-label="Search visibility over time"
      >
        <ComposedChart
          accessibilityLayer
          data={rows}
          margin={markMargin(marks)}
        >
          <SeriesFade id={fadeId} color="var(--color-visibility)" />
          <CartesianGrid {...GRID_PROPS} />
          <XAxis {...TIME_AXIS_PROPS} />
          <YAxis {...VALUE_AXIS_PROPS} />
          {markLayer(marks, { line: true })}
          {annotated.map((annotation) => (
            <ReferenceLine
              key={annotation.id}
              x={annotation.date}
              {...ANNOTATION_LINE_PROPS}
            />
          ))}
          <ChartTooltip
            filterNull={false}
            content={
              <VisibilityTooltip
                rows={rows}
                days={days}
                marks={marks}
                annotations={inScope}
                missed={missed}
                partial={partial}
              />
            }
          />
          {compared ? (
            <Line {...PREVIOUS_LINE_PROPS} dataKey="previous" connectNulls />
          ) : null}
          <Area
            {...LINE_PROPS}
            dataKey="visibility"
            stroke="var(--color-visibility)"
            fill={`url(#${fadeId})`}
            connectNulls
          />
        </ComposedChart>
      </ChartContainer>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-label text-muted-foreground empty:hidden">
        <ChartKey label="Chart lines" items={chartKey(days, compared, marks)} />
        {ownPlotted.length > 0 ? (
          <Link
            href={`/apps/${id}/changes${country ? `?market=${country}` : ""}`}
            className={FOOTER_LINK}
          >
            See what each change did
          </Link>
        ) : null}
      </div>
      {failedRead(earlierRead) ? (
        <InlineQueryError
          message="The range before could not be loaded."
          read={earlierRead}
        />
      ) : null}
      {failedRead(changesRead) ? (
        <InlineQueryError
          message="The listing changes could not be loaded."
          read={changesRead}
        />
      ) : null}
      <CompetitorReleasesError releases={releases} />
    </div>
  );
}
