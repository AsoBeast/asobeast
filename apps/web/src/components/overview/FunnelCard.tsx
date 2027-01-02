"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { FunnelSpike, Store, StoreFunnelReport } from "@asobeast/shared";
import { useKeywordScope } from "@/components/app-detail/use-market";
import { useAuth } from "@/components/auth/use-auth";
import { MIN_TREND_POINTS } from "@/lib/trend-points";
import { TrendLine } from "@/components/charts/Sparkline";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TrendChip } from "@/components/ui/delta-chip";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricStrip, StatTile } from "@/components/ui/stat-tile";
import { formatDay, formatDayMonth, formatList } from "@/lib/format";
import {
  FUNNEL_COPY,
  FUNNEL_HEADLINE_DAYS,
  FUNNEL_SERIES_DAYS,
  formatConversion,
  formatCount,
  funnelState,
  funnelTiles,
  funnelTrend,
  type FunnelTile,
  refusalBody,
  sourceShare,
  trendPoints,
  trendValue,
  windowOf,
} from "@/lib/funnel";
import { spikePeaks, spikeSentence, spikesWithin } from "@/lib/funnel-spikes";
import {
  funnelOptions,
  funnelSpikesOptions,
  storeConnectionsOptions,
} from "@/lib/queries";
import {
  appStateLabel,
  STORE_CONNECTIONS_PATH,
} from "@/lib/store-connection-copy";
import { PANEL_ACTION, PANEL_HEADER } from "@/components/layout/panel-classes";
import { cn } from "@/lib/utils";
import { FunnelHelp } from "./FunnelHelp";
import { FunnelPagesTable } from "./FunnelPagesTable";
import { FunnelTilesSkeleton } from "./skeletons";

const SHOWN_SPIKES = 2;

const CONNECT_LINK = "text-body font-medium text-foreground link-underline";

function NotReporting({ store, reason }: { store: Store; reason: string }) {
  const copy = FUNNEL_COPY[store];
  return (
    <EmptyState
      title={`${copy.console} reports nothing for this app yet: ${reason}.`}
      body={copy.notReporting}
    />
  );
}

function ConnectionRefused({
  store,
  reason,
}: {
  store: Store;
  reason: string | null;
}) {
  const { isOwner } = useAuth();
  return (
    <EmptyState
      title={FUNNEL_COPY[store].refusedTitle}
      body={refusalBody(store, reason, isOwner)}
      action={
        isOwner ? (
          <Link href={STORE_CONNECTIONS_PATH} className={CONNECT_LINK}>
            Verify in Integrations
          </Link>
        ) : null
      }
    />
  );
}

function NotConnected({ id, store }: { id: string; store: Store }) {
  const { isOwner } = useAuth();
  const copy = FUNNEL_COPY[store];
  const { data: connections } = useSuspenseQuery(storeConnectionsOptions);
  const connection = connections.connections.find(
    (item) => item.store === store,
  );
  if (connection?.status === "rejected")
    return <ConnectionRefused store={store} reason={connection.lastError} />;
  if (connection) {
    const app = connection.apps.find((item) => item.appId === id);
    return (
      <NotReporting
        store={store}
        reason={appStateLabel(app?.state ?? null, store)}
      />
    );
  }
  return (
    <EmptyState
      title={copy.connectTitle}
      body={isOwner ? copy.connectBody : copy.askOwner}
      action={
        isOwner ? (
          <Link href={STORE_CONNECTIONS_PATH} className={CONNECT_LINK}>
            Connect in Integrations
          </Link>
        ) : null
      }
    />
  );
}

function FunnelTrend({
  report,
  tile,
  spikes,
}: {
  report: StoreFunnelReport;
  tile: FunnelTile;
  spikes: readonly FunnelSpike[];
}) {
  const values = funnelTrend(report, tile.metric, FUNNEL_HEADLINE_DAYS);
  const latest = values.at(-1) ?? null;
  const dates = trendPoints(report, FUNNEL_HEADLINE_DAYS).map(
    ({ date }) => date,
  );
  const peaks = spikePeaks(spikes, report.store, tile.metric).filter((date) =>
    dates.includes(date),
  );
  const spiked =
    peaks.length === 0
      ? ""
      : ` with a spike on ${formatList(peaks.map(formatDayMonth))}`;
  return values.length < MIN_TREND_POINTS ? null : (
    <TrendLine
      values={values}
      label={`${tile.label}, last ${values.length} complete days${spiked}`}
      now={
        tile.metric === "conversion"
          ? formatConversion(latest)
          : formatCount(latest)
      }
      marked={peaks.map((date) => dates.indexOf(date))}
      className="max-sm:hidden print:hidden"
    />
  );
}

function FunnelTiles({ report }: { report: StoreFunnelReport }) {
  const headline = windowOf(report, FUNNEL_HEADLINE_DAYS);
  const week = windowOf(report, 7);
  const search = sourceShare(report, headline, "search");
  const browse = sourceShare(report, headline, "browse");
  const settled = headline?.status === "measured";
  const copy = FUNNEL_COPY[report.store];
  const { data: judged } = useQuery(
    funnelSpikesOptions(
      report.appId,
      FUNNEL_SERIES_DAYS,
      report.country ?? undefined,
    ),
  );
  const spikes = headline ? spikesWithin(judged?.spikes ?? [], headline) : [];
  const tiles = funnelTiles(report);

  return (
    <>
      <MetricStrip columns={tiles.length} framed={false}>
        {tiles.map((tile) => (
          <StatTile
            key={tile.label}
            label={tile.label}
            value={
              tile.metric === "conversion"
                ? formatConversion(headline?.current?.conversion ?? null)
                : formatCount(headline?.current?.[tile.metric] ?? null)
            }
            delta={
              <TrendChip
                label="28d"
                unit="%"
                value={trendValue(headline, tile.metric)}
                form="pill"
              />
            }
            note={
              <span className="flex items-center justify-between gap-3">
                <TrendChip
                  label="7d"
                  unit="%"
                  value={trendValue(week, tile.metric)}
                />
                <FunnelTrend report={report} tile={tile} spikes={spikes} />
              </span>
            }
          />
        ))}
      </MetricStrip>
      {spikes.length === 0 ? null : (
        <p className="border-t border-border px-(--card-spacing) py-3 text-dense">
          {spikes
            .slice(0, SHOWN_SPIKES)
            .map((spike) => spikeSentence(spike, report.store))
            .join(" ")}
        </p>
      )}
      <FunnelPagesTable
        pages={report.pages}
        pagesRange={report.pagesRange}
        completeThrough={report.completeThrough}
        store={report.store}
        country={report.country}
      />
      <CardFooter>
        {[
          `${copy.console}.`,
          ...(search === null ? [] : [`Search: ${search}% of ${copy.base}.`]),
          ...(browse === null ? [] : [`Browse: ${browse}%.`]),
          headline && settled
            ? `Last 28 complete days through ${formatDay(headline.to)}, against the 28 before.`
            : copy.freshness,
        ].join(" ")}
      </CardFooter>
    </>
  );
}

function FunnelBody({ id }: { id: string }) {
  const { country } = useKeywordScope(id);
  const { data: report } = useSuspenseQuery(
    funnelOptions(id, FUNNEL_SERIES_DAYS, country),
  );
  return funnelState(report) === "off" ? (
    <CardContent>
      <NotConnected id={id} store={report.store} />
    </CardContent>
  ) : (
    <FunnelTiles report={report} />
  );
}

export function FunnelCard({ id, store }: { id: string; store: Store }) {
  const { country, switchable } = useKeywordScope(id);
  const { data: connections } = useSuspenseQuery(storeConnectionsOptions);
  if (!connections.available) return null;
  const market = switchable
    ? ` · ${country?.toUpperCase() ?? "All markets"}`
    : "";

  return (
    <Card id="store-funnel" className="gap-0 pb-0 scroll-mt-20">
      <CardHeader className={cn(PANEL_HEADER, "border-b border-border")}>
        <CardTitle asChild>
          <h2>{`Store funnel${market}`}</h2>
        </CardTitle>
        <CardAction className={PANEL_ACTION}>
          <FunnelHelp store={store} />
        </CardAction>
      </CardHeader>
      <Suspense fallback={<FunnelTilesSkeleton store={store} />}>
        <FunnelBody id={id} />
      </Suspense>
    </Card>
  );
}
