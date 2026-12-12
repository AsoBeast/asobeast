"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { AlertEventItem } from "@asobeast/shared";
import { AppIcon } from "@/components/AppIcon";
import { alertEventHref } from "@/components/alerts/alert-event-href";
import { AlertSizePill } from "@/components/alerts/AlertSizePill";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { EVENT_LABELS } from "@/components/settings/alert-event-copy";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { alertRecentOptions } from "@/lib/queries";
import { useViewerZone } from "@/lib/use-viewer-zone";
import { cn } from "@/lib/utils";
import {
  FEED_LINK,
  FEED_ROW,
  FeedDay,
  momentDayLabel,
} from "@/components/layout/feed-row";
import { FeedRowsSkeleton } from "./skeletons";
import { PANEL_COUNT, PANEL_HEADER } from "@/components/layout/panel-classes";
import { EmptyState } from "@/components/ui/empty-state";
import { recentAlertsSince } from "./recent-alerts";

function AlertLine({
  item,
  now,
  zone,
}: {
  item: AlertEventItem;
  now: number;
  zone: string;
}) {
  const href = alertEventHref(item);
  const body = (
    <>
      <FeedDay>{momentDayLabel(item.occurredAt, now, zone)}</FeedDay>
      <span className="flex min-w-0 items-center gap-2">
        <AppIcon src={item.iconUrl} size={16} />
        <span className="line-clamp-2 min-w-0">
          <span className="sr-only">{`${EVENT_LABELS[item.event]}: `}</span>
          <span dir="auto" className="wrap-anywhere">
            {item.sentence}
          </span>
        </span>
      </span>
      <AlertSizePill payload={item.payload} />
    </>
  );
  return href === null ? (
    <div className={FEED_ROW}>{body}</div>
  ) : (
    <Link href={href} className={cn(FEED_ROW, FEED_LINK)}>
      {body}
    </Link>
  );
}

function AlertList({ now }: { now: number }) {
  const zone = useViewerZone();
  const read = useQuery(alertRecentOptions(recentAlertsSince(now, zone)));

  if (failedRead(read)) {
    return (
      <div className="px-2">
        <InlineQueryError message="Alerts could not be loaded." read={read} />
      </div>
    );
  }
  if (read.data === undefined) {
    return (
      <div role="status">
        <span className="sr-only">Loading alerts</span>
        <FeedRowsSkeleton />
      </div>
    );
  }
  if (read.data.events.length === 0) {
    return <EmptyState title="No alerts in the last 7 days." />;
  }
  return (
    <ul className="flex flex-col">
      {read.data.events.map((item) => (
        <li key={item.id}>
          <AlertLine item={item} now={read.dataUpdatedAt} zone={zone} />
        </li>
      ))}
    </ul>
  );
}

export function AlertsCard({ now }: { now: number }) {
  return (
    <Card className="h-full">
      <CardHeader className={PANEL_HEADER}>
        <CardTitle asChild>
          <h2>Alerts</h2>
        </CardTitle>
        <CardAction className={PANEL_COUNT}>Last 7 days</CardAction>
      </CardHeader>
      <CardContent className="px-2">
        <AlertList now={now} />
      </CardContent>
    </Card>
  );
}
