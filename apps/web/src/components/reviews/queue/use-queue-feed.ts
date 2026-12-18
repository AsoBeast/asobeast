"use client";

import { useEffect, useMemo, useState } from "react";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { workspaceReviewsOptions } from "@/lib/queries";
import { queuedReviews } from "@/lib/review-queue-cache";
import {
  departedReviews,
  queueFilters,
  shownReviews,
  type ReviewQueueView,
} from "./queue-view";

const NOBODY: ReadonlySet<string> = new Set();

export function useQueueFeed(view: ReviewQueueView, reply: string | null) {
  const feed = useSuspenseInfiniteQuery(
    workspaceReviewsOptions(queueFilters(view)),
  );
  const { data, isFetching, isFetchNextPageError, fetchNextPage } = feed;
  const rows = useMemo(() => queuedReviews(data), [data]);
  const [left, setLeft] = useState(NOBODY);
  const open =
    shownReviews(rows, view.queue, left).find(({ id }) => id === reply)?.id ??
    null;
  const departed = departedReviews(left, rows, view.queue, open !== null);
  if (departed !== left) setLeft(departed);
  const shown = shownReviews(rows, view.queue, departed);
  const loadingOn =
    shown.length === 0 && feed.hasNextPage && !isFetchNextPageError;

  useEffect(() => {
    if (loadingOn && !isFetching) void fetchNextPage({ cancelRefetch: false });
  }, [loadingOn, isFetching, fetchNextPage]);

  return {
    rows,
    shown,
    open,
    counts: data.pages[data.pages.length - 1].counts,
    loadingOn,
    hasMore: feed.hasNextPage,
    loading: feed.isFetchingNextPage,
    failed: isFetchNextPageError,
    loadMore: () => fetchNextPage({ cancelRefetch: false }),
  };
}

export type QueueFeed = ReturnType<typeof useQueueFeed>;
