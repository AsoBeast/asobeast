"use client";

import { useEffect, useMemo, useState } from "react";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { workspaceReviewsOptions } from "@/lib/queries";
import { queuedReviews } from "@/lib/review-queue-cache";
import {
  departedReviews,
  nextInQueue,
  queueFilters,
  shownReviews,
  type ReviewQueueView,
} from "./queue-view";

type NextReview = { failed: true } | { failed: false; id: string | null };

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
  const departed = departedReviews(left, rows, view.queue, reply !== null);
  if (departed !== left) setLeft(departed);
  const shown = shownReviews(rows, view.queue, departed);
  const loadingOn =
    shown.length === 0 && feed.hasNextPage && !isFetchNextPageError;

  useEffect(() => {
    if (loadingOn && !isFetching) void fetchNextPage({ cancelRefetch: false });
  }, [loadingOn, isFetching, fetchNextPage]);

  const findNext = async (id: string): Promise<NextReview> => {
    const known = new Set(rows.map((row) => row.id));
    let found = nextInQueue(rows, id, view.queue);
    let more = feed.hasNextPage;
    while (found === null && more) {
      const page = await fetchNextPage({ cancelRefetch: false });
      if (page.isFetchNextPageError || !page.data) return { failed: true };
      const added = queuedReviews(page.data).filter(
        (row) => !known.has(row.id),
      );
      found = nextInQueue([...rows, ...added], id, view.queue);
      more = page.hasNextPage;
    }
    return { failed: false, id: found };
  };

  return {
    rows,
    shown,
    open,
    counts: data.pages[data.pages.length - 1].counts,
    loadingOn,
    hasMore: feed.hasNextPage,
    loading: feed.isFetchingNextPage,
    failed: isFetchNextPageError,
    findNext,
    loadMore: () => fetchNextPage({ cancelRefetch: false }),
  };
}

export type QueueFeed = ReturnType<typeof useQueueFeed>;
