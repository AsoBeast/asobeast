"use client";

import { useDeferredValue, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { WorkspaceReviewItem } from "@asobeast/shared";
import { AppIcon } from "@/components/AppIcon";
import { FeedEnd, useLoadMore } from "@/components/layout/LoadMore";
import { PageHeader } from "@/components/layout/PageHeader";
import { PANEL_BLEED, PANEL_HEADER } from "@/components/layout/panel-classes";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useFocusAfterCommit } from "@/lib/focus-handoff";
import { formatNumber, storeLabel } from "@/lib/format";
import {
  anyStoredReviewOptions,
  appsOptions,
  storeConnectionsOptions,
} from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import { useViewerZone } from "@/lib/use-viewer-zone";
import { cn } from "@/lib/utils";
import { SORT_WORDS } from "../ReviewFilterControls";
import { ReviewRow } from "../ReviewRow";
import { reviewTwins } from "../review-subject";
import { ReviewsListSkeleton } from "../skeletons";
import {
  emptyQueue,
  inQueue,
  periodWords,
  queueCounts,
  type ReviewQueueView,
} from "./queue-view";
import { ReviewQueueEmpty, type LeaveEmptyQueue } from "./ReviewQueueStates";
import { ReviewQueueTabs } from "./ReviewQueueTabs";
import { ReviewQueueToolbar } from "./ReviewQueueToolbar";
import { UnseenRepliesNote } from "./UnseenRepliesNote";
import { listsAppStore, unseenReplies } from "./unseen-replies";
import { useOpenReply } from "./use-open-reply";
import { useQueueFeed, type QueueFeed } from "./use-queue-feed";
import { useQueueView } from "./use-queue-view";

function QueueHeader({
  waiting,
  since,
}: {
  waiting: number;
  since: ReviewQueueView["since"];
}) {
  const sentence = waiting === 1 ? "review needs" : "reviews need";
  return (
    <PageHeader
      title="Reviews"
      lede={
        <>
          {waiting > 0 ? (
            <span className="numeric font-medium text-foreground">
              {formatNumber(waiting)}
            </span>
          ) : null}
          <span>
            {waiting > 0
              ? ` ${sentence} an answer.`
              : "No review needs an answer."}
          </span>
          <span>{` ${periodWords(since)}.`}</span>
        </>
      }
    />
  );
}

function AppIdentity({ app }: { app: WorkspaceReviewItem["app"] }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-caption">
      <AppIcon src={app.iconUrl} size={16} />
      <Link
        href={`/apps/${app.id}/reviews`}
        className="min-w-0 truncate rounded-sm font-medium text-foreground link-underline"
      >
        <bdi>{app.name ?? "Untitled app"}</bdi>
      </Link>
      <span className="shrink-0 text-faint-foreground">
        {`${storeLabel(app.store)} · ${app.country.toUpperCase()}`}
      </span>
    </div>
  );
}

function EmptyOrWaiting({
  view,
  feed,
  onChange,
}: {
  view: ReviewQueueView;
  feed: QueueFeed;
  onChange: LeaveEmptyQueue;
}) {
  const hydrated = useHydrated();
  const apps = useQuery(appsOptions);
  const reasonIf = (anyStored: boolean) =>
    emptyQueue({
      apps: apps.data?.length ?? 1,
      view,
      counts: feed.counts,
      anyStored,
    });
  const undecided = reasonIf(true) !== reasonIf(false);
  const stored = useQuery({
    ...anyStoredReviewOptions,
    enabled: undecided && !apps.isPending,
  });

  if (!hydrated || apps.isPending || (undecided && stored.isPending)) {
    return <ReviewsListSkeleton />;
  }
  return (
    <ReviewQueueEmpty
      reason={reasonIf(stored.data ?? true)}
      since={view.since}
      onChange={onChange}
    />
  );
}

function QueueFooter({
  feed,
  view,
  end,
  ended,
  action,
}: {
  feed: QueueFeed;
  view: ReviewQueueView;
  end: ReturnType<typeof useLoadMore>["end"];
  ended: boolean;
  action: ReactNode;
}) {
  const listed = feed.shown.filter((row) => inQueue(row, view.queue)).length;
  const total = queueCounts(feed.counts)[view.queue];
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-2.5 text-caption text-faint-foreground">
      <FeedEnd
        end={end}
        error={
          feed.failed && !feed.loading
            ? "More reviews could not be loaded. Try again."
            : null
        }
      >
        <p role="status">
          {ended ? (
            <span>{`That was the last review in this list.${listed > 0 ? " " : ""}`}</span>
          ) : null}
          {listed > 0 || !ended ? (
            <span>
              {`Showing ${formatNumber(listed)} of ${formatNumber(total)} · ${SORT_WORDS[view.sort]}`}
            </span>
          ) : null}
        </p>
      </FeedEnd>
      {action}
    </div>
  );
}

export function ReviewQueue() {
  const { view, reply, setView, setReply } = useQueueView();
  const listedView = useDeferredValue(view);
  const feed = useQueueFeed(listedView, reply);
  const zone = useViewerZone();
  const tabs = useRef<HTMLDivElement>(null);
  const handOffFocus = useFocusAfterCommit();
  const { end, button } = useLoadMore({
    hasMore: feed.hasMore,
    loading: feed.loading,
    onLoadMore: feed.loadMore,
  });
  const tabOf = (queue: ReviewQueueView["queue"]) =>
    tabs.current?.querySelector<HTMLElement>(`[data-queue="${queue}"]`) ?? null;
  const { list, ended, open, close, goOn } = useOpenReply({
    feed,
    view: listedView,
    reply,
    setReply,
    end,
    fallback: () => tabOf(view.queue),
  });

  const leaveEmpty: LeaveEmptyQueue = (change, pressed) => {
    const queue = change.queue === undefined ? view.queue : change.queue;
    handOffFocus(tabOf(queue ?? "waiting"), pressed);
    setView(change);
  };

  const { shown } = feed;
  const twins = reviewTwins(shown, zone);
  const listedApps = shown.map(({ app }) => app);
  const { data: connections } = useQuery({
    ...storeConnectionsOptions,
    enabled: listsAppStore(listedApps),
  });

  return (
    <>
      <QueueHeader
        waiting={queueCounts(feed.counts).waiting}
        since={listedView.since}
      />
      <Card>
        <CardHeader className={cn(PANEL_HEADER, "flex items-center")}>
          <ReviewQueueTabs
            ref={tabs}
            queue={view.queue}
            counts={feed.counts}
            onSelect={(queue) => setView({ queue })}
          />
        </CardHeader>
        <CardContent className={cn(PANEL_BLEED, "flex flex-col")}>
          <ReviewQueueToolbar view={view} setView={setView} />
          {unseenReplies(listedApps, connections) ? (
            <UnseenRepliesNote canConnect={connections?.available ?? false} />
          ) : null}
          {shown.length > 0 ? (
            <div ref={list} className="divide-y divide-border-subtle">
              {shown.map((review) => (
                <ReviewRow
                  key={review.id}
                  app={review.app}
                  review={review}
                  twin={twins.get(review.id)}
                  identity={<AppIdentity app={review.app} />}
                  open={feed.open === review.id}
                  onOpen={() => open(review.id)}
                  onClose={() => close(review.id)}
                  onNext={() => goOn(review.id)}
                />
              ))}
            </div>
          ) : feed.loadingOn ? (
            <ReviewsListSkeleton />
          ) : feed.hasMore ? null : (
            <EmptyOrWaiting
              view={listedView}
              feed={feed}
              onChange={leaveEmpty}
            />
          )}
          {shown.length > 0 || feed.hasMore || ended ? (
            <QueueFooter
              feed={feed}
              view={listedView}
              end={end}
              ended={ended}
              action={button}
            />
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
