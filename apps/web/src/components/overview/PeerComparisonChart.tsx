"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { PeerComparison } from "@asobeast/shared";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { useKeywordScope } from "@/components/app-detail/use-market";
import {
  ChartNotice,
  ChartStat,
  trendState,
} from "@/components/charts/ChartStates";
import { ChartKey, type ChartKeyItem } from "@/components/charts/ChartKey";
import { NoDailyRunNote } from "@/components/charts/daily-runs";
import { SeriesLegend } from "@/components/charts/SeriesLegend";
import { SeriesTooltip } from "@/components/charts/SeriesTooltip";
import {
  CHANGE_MARKER_PROPS,
  CHART_HEIGHT,
  CHART_MARGIN,
  GRID_PROPS,
  LINE_PROPS,
  seriesColor,
  seriesDash,
  TIME_AXIS_PROPS,
  VALUE_AXIS_PROPS,
} from "@/components/charts/theme";
import { useMissedDays } from "@/components/charts/use-missed-days";
import { Button } from "@/components/ui/button";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartTooltip,
} from "@/components/ui/chart";
import { formatDayMonth, formatMeasureFixed, formatNumber } from "@/lib/format";
import { peerComparisonOptions } from "@/lib/queries";
import { presetToRange, type VisibilityRange } from "@/lib/ranges";
import { PeerList } from "./PeerList";
import {
  peerAxis,
  peerRows,
  searchChangeStarts,
  type PeerRow,
} from "./peer-series";
import { peerSentence, placesMoved } from "./peer-sentence";

const HEIGHT = CHART_HEIGHT.tall;
const OWN_LABEL = "Your app";
const PEERS_LABEL = "Peers";
const SEARCH_CHANGED =
  "This day's step may compare two ways AsoBeast read this store's search";

const peerConfig = {
  own: { label: OWN_LABEL, color: seriesColor(0) },
  peers: { label: PEERS_LABEL, color: seriesColor(1) },
} satisfies ChartConfig;

type SeriesKey = keyof typeof peerConfig;

const formatShare = (value: number) => `${formatMeasureFixed(value)}%`;

function PeerTooltip({
  active,
  label,
  rows,
  missed,
}: {
  active?: boolean;
  label?: string | number;
  rows: PeerRow[];
  missed: ReadonlySet<string>;
}) {
  if (!active || label === undefined) return null;
  const row = rows.find((candidate) => candidate.date === label);
  if (!row) return null;
  const values: [SeriesKey, number | undefined][] = [
    ["own", row.own],
    ["peers", row.peers],
  ];
  const moved = placesMoved(row.gained, row.lost);
  const items = values.flatMap(([key, value], index) =>
    value === undefined
      ? []
      : [
          {
            key,
            index,
            color: `var(--color-${key})`,
            label: peerConfig[key].label,
            value: formatShare(value),
            sortBy: index,
          },
        ],
  );
  return (
    <SeriesTooltip
      title={formatDayMonth(row.date)}
      items={items}
      footer={
        <>
          {moved ? <p className="text-muted-foreground">{moved}</p> : null}
          {row.searchChanged ? (
            <p className="max-w-64 text-muted-foreground">{SEARCH_CHANGED}</p>
          ) : null}
          <NoDailyRunNote day={row.date} missed={missed} />
        </>
      }
    />
  );
}

const SEARCH_CHANGE_KEY: ChartKeyItem = {
  label: "Search reading changed",
  color: CHANGE_MARKER_PROPS.stroke,
  mark: "dash",
};

function PeerLines({
  data,
  missed,
}: {
  data: PeerComparison;
  missed: ReadonlySet<string>;
}) {
  const rows = peerRows(data);
  const axis = peerAxis(rows);
  const changeStarts = searchChangeStarts(rows);
  const series: SeriesKey[] = data.pool === null ? ["own"] : ["own", "peers"];
  const labels = {
    own: OWN_LABEL,
    peers: `${PEERS_LABEL} (${formatNumber(data.pool?.peers ?? 0)} apps)`,
  };
  return (
    <>
      <ChartContainer
        config={peerConfig}
        className={`${HEIGHT} w-full`}
        role="region"
        aria-label="Top 10 share against peers over time"
      >
        <LineChart accessibilityLayer data={rows} margin={CHART_MARGIN}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis {...TIME_AXIS_PROPS} />
          <YAxis
            {...VALUE_AXIS_PROPS}
            domain={axis.domain}
            ticks={axis.valueTicks}
            tickFormatter={(value: number) => `${value}%`}
          />
          {changeStarts.map((date) => (
            <ReferenceLine key={date} x={date} {...CHANGE_MARKER_PROPS} />
          ))}
          <ChartTooltip content={<PeerTooltip rows={rows} missed={missed} />} />
          <ChartLegend
            content={<SeriesLegend labels={labels} order={series} />}
          />
          <Line
            {...LINE_PROPS}
            dataKey="own"
            stroke="var(--color-own)"
            strokeDasharray={seriesDash(0)}
          />
          {data.pool === null ? null : (
            <Line
              {...LINE_PROPS}
              dataKey="peers"
              stroke="var(--color-peers)"
              strokeDasharray={seriesDash(1)}
              connectNulls={false}
            />
          )}
        </LineChart>
      </ChartContainer>
      <ChartKey
        label="Chart lines"
        items={changeStarts.length > 0 ? [SEARCH_CHANGE_KEY] : []}
      />
    </>
  );
}

function PeerReading({
  id,
  data,
  missed,
}: {
  id: string;
  data: PeerComparison;
  missed: ReadonlySet<string>;
}) {
  if (data.status === "noKeywords") {
    return (
      <ChartNotice
        height={HEIGHT}
        title="No keywords tracked in this market"
        body="Track keywords here to compare your top 10 share with the apps beside you."
        action={
          <Button asChild size="sm" variant="outline" className="print:hidden">
            <Link href={`/apps/${id}/keywords?country=${data.country}`}>
              Go to keywords
            </Link>
          </Button>
        }
      />
    );
  }
  const state = trendState(data.days.length);
  if (data.status === "thin" || state === "empty") {
    return (
      <ChartNotice
        height={HEIGHT}
        title="Not enough keywords to compare yet"
        body="Peer comparison needs at least 10 keywords with search results checked in this market."
      />
    );
  }
  if (state === "insufficient") {
    return (
      <ChartStat
        height={HEIGHT}
        label="Top 10 share"
        value={data.own.share === null ? "—" : formatShare(data.own.share)}
        note="A trend line needs a few more daily checks."
      />
    );
  }
  return (
    <>
      <PeerLines data={data} missed={missed} />
      <p data-slot="peer-sentence" className="text-dense text-muted-foreground">
        {peerSentence(data)}
      </p>
      <PeerList peers={data.peers} hasLine={data.pool !== null} />
    </>
  );
}

export function PeerComparisonChart({
  id,
  range,
}: {
  id: string;
  range: VisibilityRange;
}) {
  const { country, home } = useKeywordScope(id);
  const span = presetToRange(range);
  const { data } = useSuspenseQuery(
    peerComparisonOptions(id, span, country ?? home),
  );
  const missed = useMissedDays(span);
  return <PeerReading id={id} data={data} missed={missed} />;
}
