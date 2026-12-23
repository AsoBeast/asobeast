"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useQueryClient,
  useSuspenseInfiniteQuery,
  type QueryKey,
} from "@tanstack/react-query";
import { workspaceReviewsOptions } from "@/lib/queries";
import { latestCounts, queuedReviews } from "@/lib/review-queue-cache";
import {
  departedReviews,
  moreInQueue,
  nextInQueue,
  queueFilters,
  shownReviews,
  type ReviewQueueView,
} from "./queue-view";

type NextReview = { failed: true } | { failed: false; id: string | null };

const NOBODY: ReadonlySet<string> = new Set();

function useReloadAfterReply(
  queryKey: QueryKey,
  replying: boolean,
  { isRefetching, refetch }: { isRefetching: boolean; refetch: () => unknown },
) {
  const client = useQueryClient();
  const heldBack = useRef(false);

  useEffect(() => {
    if (replying && isRefetching) {
      heldBack.current = true;
      void client.cancelQueries({ queryKey, exact: true });
    } else if (!replying && heldBack.current) {
      heldBack.current = false;
      void refetch();
    }
  }, [client, queryKey, replying, isRefetching, refetch]);
}

export function useQueueFeed(view: ReviewQueueView, reply: string | null) {
  const options = workspaceReviewsOptions(queueFilters(view));
  const feed = useSuspenseInfiniteQuery(options);
  const { data, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } =
    feed;
  const rows = useMemo(() => queuedReviews(data), [data]);
  const counts = latestCounts(data);
  const [left, setLeft] = useState(NOBODY);
  const open =
    shownReviews(rows, view.queue, left).find(({ id }) => id === reply)?.id ??
    null;
  const departed = departedReviews(left, rows, view.queue, reply !== null);
  if (departed !== left) setLeft(departed);
  const shown = shownReviews(rows, view.queue, departed);
  const loadingOn = shown.length === 0 && hasNextPage && !isFetchNextPageError;

  useReloadAfterReply(options.queryKey, open !== null, feed);

  useEffect(() => {
    if (loadingOn && !isFetching) void fetchNextPage({ cancelRefetch: false });
  }, [loadingOn, isFetching, fetchNextPage]);

  const findNext = async (id: string): Promise<NextReview> => {
    const known = new Set(rows.map((row) => row.id));
    let found = nextInQueue(rows, id, view.queue);
    let more = hasNextPage && moreInQueue(rows, counts, view.queue);
    while (found === null && more) {
      const page = await fetchNextPage({ cancelRefetch: false });
      if (page.isFetchNextPageError || !page.data) return { failed: true };
      const loaded = queuedReviews(page.data);
      const added = loaded.filter((row) => !known.has(row.id));
      found = nextInQueue([...rows, ...added], id, view.queue);
      more =
        page.hasNextPage &&
        moreInQueue(loaded, latestCounts(page.data), view.queue);
    }
    return { failed: false, id: found };
  };

  return {
    rows,
    shown,
    open,
    counts,
    loadingOn,
    hasMore: hasNextPage,
    loading: feed.isFetchingNextPage,
    failed: isFetchNextPageError,
    findNext,
    loadMore: () => fetchNextPage({ cancelRefetch: false }),
  };
}

export type QueueFeed = ReturnType<typeof useQueueFeed>;
