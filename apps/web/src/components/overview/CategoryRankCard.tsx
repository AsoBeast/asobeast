"use client";

import { Suspense, useDeferredValue } from "react";
import Link from "next/link";
import type { AppDetail, CategoryRankSeriesItem } from "@asobeast/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartTooltip,
} from "@/components/ui/chart";
import { SeriesLegend } from "@/components/charts/SeriesLegend";
import { SeriesTooltip } from "@/components/charts/SeriesTooltip";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PANEL_ACTION, PANEL_HEADER } from "@/components/layout/panel-classes";
import { SectionBoundary } from "@/components/layout/SectionBoundary";
import { RangePicker } from "@/components/rankings/RangePicker";
import { formatCategoryPosition, formatDayMonth } from "@/lib/format";
import { appDetailOptions, categoryRanksOptions } from "@/lib/queries";
import { presetToRange, RANGE_PRESETS, type RangePreset } from "@/lib/ranges";
import { rangeParser } from "@/lib/search-params";
import { MAX_SERIES } from "@/components/charts/pivot";
import {
  chartDepthOf,
  headlineChartHref,
  headlineSeries,
  notInChartLabel,
} from "./category-headline";
import { ChartNotice, ChartSkeleton } from "@/components/charts/ChartStates";
import {
  CHART_ERROR_HEIGHT,
  CHART_HEIGHT,
  CHART_MARGIN,
  GRID_PROPS,
  LINE_PROPS,
  seriesColor,
  seriesDash,
  RANK_AXIS_PROPS,
  TIME_AXIS_PROPS,
} from "@/components/charts/theme";

const Y_TICKS = [1, 25, 50, 100, 150, 200];

const ticksTo = (depth: number) => Y_TICKS.filter((tick) => tick <= depth);

interface CategoryChartData {
  rows: Array<Record<string, string | number | null>>;
  config: ChartConfig;
  seriesLabels: Record<string, string>;
  keys: string[];
  totalSeries: number;
  depth: number;
}

function seriesKey(item: CategoryRankSeriesItem): string {
  return `${item.collection}_${item.genre}`;
}

function buildCategoryChart(all: CategoryRankSeriesItem[]): CategoryChartData {
  const series = all.slice(0, MAX_SERIES);
  const dates = new Set<string>();
  for (const item of series) {
    for (const point of item.points) dates.add(point.date);
  }
  const sortedDates = [...dates].sort();

  const config: ChartConfig = {};
  const seriesLabels: Record<string, string> = {};
  series.forEach((item, index) => {
    const label = `${item.genreName} · ${item.collection}`;
    config[seriesKey(item)] = { label, color: seriesColor(index) };
    seriesLabels[seriesKey(item)] = label;
  });

  const rows = sortedDates.map((date) => {
    const row: Record<string, string | number | null> = { date };
    for (const item of series) {
      const point = item.points.find((candidate) => candidate.date === date);
      row[seriesKey(item)] = point ? point.position : null;
    }
    return row;
  });

  return {
    rows,
    config,
    seriesLabels,
    keys: series.map(seriesKey),
    totalSeries: all.length,
    depth: chartDepthOf(series),
  };
}

function CategoryTooltip({
  active,
  label,
  data,
}: {
  active?: boolean;
  label?: string | number;
  data: CategoryChartData;
}) {
  if (!active || label === undefined) return null;
  const row = data.rows.find((candidate) => candidate.date === label);
  if (!row) return null;

  const items = data.keys.map((key, index) => {
    const value = row[key];
    const position = typeof value === "number" ? value : null;
    return {
      key,
      index,
      color: data.config[key]?.color,
      label: data.config[key]?.label ?? key,
      value: formatCategoryPosition(position),
      sortBy: position ?? Infinity,
    };
  });

  return <SeriesTooltip title={formatDayMonth(String(label))} items={items} />;
}

function HeaderStat({
  series,
  detail,
}: {
  series: CategoryRankSeriesItem[];
  detail: AppDetail;
}) {
  const headline = headlineSeries(series, detail.latestSnapshot?.price ?? null);
  if (!headline) return null;
  const href = headlineChartHref(headline, detail);

  return (
    <p className="text-body">
      <Link href={href} className="link-underline">
        {headline.current === null ? (
          <span className="text-muted-foreground">
            {notInChartLabel(headline)}
          </span>
        ) : (
          <>
            <span className="numeric text-heading font-semibold">
              {`#${headline.current}`}
            </span>{" "}
            <span className="text-muted-foreground">
              {`in ${headline.genreName}`}
            </span>
          </>
        )}{" "}
        <span className="text-muted-foreground">
          {`· ${headline.collection} chart`}
        </span>
      </Link>
    </p>
  );
}

function CategoryRankBody({ id, range }: { id: string; range: RangePreset }) {
  const { data } = useSuspenseQuery(
    categoryRanksOptions(id, presetToRange(range)),
  );
  const { data: detail } = useSuspenseQuery(appDetailOptions(id));

  if (data.series.length === 0) {
    return (
      <ChartNotice
        height={CHART_HEIGHT.tall}
        title="No category captures yet"
        body="Chart positions are captured by the daily pipeline."
      />
    );
  }

  const chart = buildCategoryChart(data.series);

  return (
    <div className="flex flex-col gap-4">
      <HeaderStat series={data.series} detail={detail} />
      <ChartContainer
        config={chart.config}
        className={`${CHART_HEIGHT.tall} w-full`}
        role="region"
        aria-label="Category chart position over time"
      >
        <LineChart accessibilityLayer data={chart.rows} margin={CHART_MARGIN}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis {...TIME_AXIS_PROPS} />
          <YAxis
            {...RANK_AXIS_PROPS}
            domain={[1, chart.depth]}
            ticks={ticksTo(chart.depth)}
          />
          <ChartTooltip content={<CategoryTooltip data={chart} />} />
          <ChartLegend
            content={
              <SeriesLegend labels={chart.seriesLabels} order={chart.keys} />
            }
          />
          {chart.keys.map((key, index) => (
            <Line
              {...LINE_PROPS}
              key={key}
              dataKey={key}
              stroke={`var(--color-${key})`}
              strokeDasharray={seriesDash(index)}
              connectNulls={false}
            />
          ))}
        </LineChart>
      </ChartContainer>
    </div>
  );
}

export function CategoryRankCard({ id }: { id: string }) {
  const [range, setRange] = useQueryState("categoryRange", rangeParser);
  const shownRange = useDeferredValue(range);

  return (
    <Card className="h-full">
      <CardHeader className={PANEL_HEADER}>
        <CardTitle asChild>
          <h2>Category ranks · Home market</h2>
        </CardTitle>
        <CardAction className={PANEL_ACTION}>
          <RangePicker
            presets={RANGE_PRESETS}
            value={range}
            onChange={setRange}
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        <SectionBoundary
          title="The category ranks could not be loaded"
          subject={shownRange}
          layout="embedded"
          className={CHART_ERROR_HEIGHT}
        >
          <Suspense fallback={<ChartSkeleton height={CHART_HEIGHT.tall} />}>
            <CategoryRankBody id={id} range={shownRange} />
          </Suspense>
        </SectionBoundary>
      </CardContent>
    </Card>
  );
}
